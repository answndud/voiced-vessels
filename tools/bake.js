// 방 안에서 여러 번 튕기는 빛을 미리 계산해 light/studio.bin에 담는다. 작업실의 물건을 바꾸면 다시 돌린다: npm run bake
// 점마다 [튕긴 빛 r, g, b, 창에서 바로 온 하늘빛]을 적는다. 파일의 모양은 src/light-file.js.
import { registerHooks } from 'node:module';
import { availableParallelism, getPriority, setPriority } from 'node:os';
import { writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';

const three = new URL('../vendor/three.js', import.meta.url).href;
registerHooks({ resolve: (name, context, next) => (name === 'three' ? { url: three, shortCircuit: true } : next(name, context)) });
const { buildStudio, MAT } = await import('../src/studio.js');
const { pane, SKY, skylight, SUN, SUNLIGHT, WINDOW } = await import('../src/light.js');
const { packLight } = await import('../src/light-file.js');
const S = buildStudio(),
  count = S.mat.length;

if (getPriority() < 12) setPriority(12);
if (isMainThread) {
  const from = Date.now(),
    rays = Number(process.argv[2]) || 160,
    n = Math.max(1, Math.floor(availableParallelism() / 4)), // 다른 일을 하는 데 지장이 없게 코어를 조금만 쓴다
    out = new Float32Array(count * 4);
  let next = 0;
  const CHUNK = 400;
  await Promise.all(
    Array.from(
      { length: n },
      () =>
        new Promise((done, fail) => {
          const w = new Worker(new URL(import.meta.url), { workerData: { rays } });
          const give = () => {
            if (next >= count) return w.postMessage(null);
            w.postMessage([next, Math.min(count, next + CHUNK)]);
            next += CHUNK;
          };
          w.on('message', m => {
            if (m.data) out.set(m.data, m.at * 4);
            give();
          });
          w.on('error', fail);
          w.on('exit', done);
        }),
    ),
  );
  // 같은 자리, 같은 방향의 점은 값을 나눠 이음매를 없앤다
  const same = new Map();
  for (let i = 0; i < count; i++) {
    const k = [0, 1, 2].map(a => Math.round(S.position[i * 3 + a] * 20) + '/' + Math.round(S.normal[i * 3 + a] * 3.7)).join();
    same.has(k) ? same.get(k).push(i) : same.set(k, [i]);
  }
  const join = () => {
    for (const list of same.values())
      for (let a = 0; a < 4 && list.length > 1; a++) {
        const m = list.reduce((s, i) => s + out[i * 4 + a], 0) / list.length;
        for (const i of list) out[i * 4 + a] = m;
      }
  };
  join();
  // 이웃끼리 두 번 고르게 해서 얼룩을 지운다
  for (let pass = 0; pass < 2; pass++) {
    const sum = Float32Array.from(out),
      n = new Float32Array(count).fill(1);
    for (let t = 0; t < S.index.length; t += 3)
      for (let a = 0; a < 3; a++) {
        const i = S.index[t + a],
          j = S.index[t + ((a + 1) % 3)];
        const d = Math.hypot(
          S.position[i * 3] - S.position[j * 3],
          S.position[i * 3 + 1] - S.position[j * 3 + 1],
          S.position[i * 3 + 2] - S.position[j * 3 + 2],
        );
        const w = d > 14 ? 0 : 0.25;
        for (let k = 0; k < 4; k++) {
          sum[i * 4 + k] += out[j * 4 + k] * w;
          sum[j * 4 + k] += out[i * 4 + k] * w;
        }
        n[i] += w;
        n[j] += w;
      }
    for (let i = 0; i < count * 4; i++) out[i] = sum[i] / n[i >> 2];
    join();
  }
  mkdirSync(new URL('../light/', import.meta.url), { recursive: true });
  const file = gzipSync(packLight(new Uint16Array(new Float16Array(out).buffer)), { level: 9 });
  writeFileSync(new URL('../light/studio.bin', import.meta.url), file);
  console.log(`점 ${count}개, 삼각형 ${S.index.length / 3}개, ${(file.length / 1024) | 0}KB, ${((Date.now() - from) / 1000).toFixed(1)}초`);
} else {
  const { rays } = workerData,
    P = S.position,
    I = S.index;
  // 삼각형 고르기: 창밖과 창살은 빛을 막지 않는 것으로 둔다(창살은 pane()이 계산한다)
  const tris = [];
  for (let t = 0; t < I.length; t += 3) {
    const m = S.mat[I[t]],
      x = P[I[t] * 3];
    if (m === MAT.outside || m === MAT.leaf || (m === MAT.paint && x < WINDOW.x + 2 && x > WINDOW.x - 2)) continue;
    tris.push(t);
  }
  const T = new Float64Array(tris.length * 9),
    box = new Float64Array(tris.length * 6),
    order = tris.map((_, i) => i);
  tris.forEach((t, i) => {
    const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3];
    for (let k = 0; k < 3; k++) {
      T[i * 9 + k] = P[a + k];
      T[i * 9 + 3 + k] = P[b + k] - P[a + k];
      T[i * 9 + 6 + k] = P[c + k] - P[a + k];
      box[i * 6 + k] = Math.min(P[a + k], P[b + k], P[c + k]);
      box[i * 6 + 3 + k] = Math.max(P[a + k], P[b + k], P[c + k]);
    }
  });
  const nodes = [];
  (function build(from, to) {
    const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9],
      me = nodes.length;
    for (let i = from; i < to; i++)
      for (let k = 0; k < 3; k++) {
        b[k] = Math.min(b[k], box[order[i] * 6 + k]);
        b[k + 3] = Math.max(b[k + 3], box[order[i] * 6 + 3 + k]);
      }
    nodes.push([b, 0, from, to]);
    if (to - from > 6) {
      const size = [b[3] - b[0], b[4] - b[1], b[5] - b[2]],
        k = size.indexOf(Math.max(...size)),
        part = order.slice(from, to).sort((p, q) => box[p * 6 + k] + box[p * 6 + 3 + k] - box[q * 6 + k] - box[q * 6 + 3 + k]),
        mid = (from + to) >> 1;
      for (let i = from; i < to; i++) order[i] = part[i - from];
      build(from, mid);
      const right = nodes.length;
      build(mid, to);
      nodes[me][1] = right;
    }
  })(0, order.length);
  const nb = new Float64Array(nodes.length * 6),
    ni = new Int32Array(nodes.length * 3);
  nodes.forEach(([b, r, f, t], i) => (nb.set(b, i * 6), ni.set([r, f, t], i * 3)));
  const stack = new Int32Array(64);
  let hitT = 0;
  function trace(ox, oy, oz, dx, dy, dz, far, any) {
    let best = far,
      hit = -1,
      top = 0;
    const ix = 1 / dx,
      iy = 1 / dy,
      iz = 1 / dz;
    stack[top++] = 0;
    while (top) {
      const n = stack[--top],
        o = n * 6;
      let a = (nb[o] - ox) * ix,
        b = (nb[o + 3] - ox) * ix,
        lo = Math.min(a, b),
        hi = Math.max(a, b);
      a = (nb[o + 1] - oy) * iy;
      b = (nb[o + 4] - oy) * iy;
      lo = Math.max(lo, Math.min(a, b));
      hi = Math.min(hi, Math.max(a, b));
      a = (nb[o + 2] - oz) * iz;
      b = (nb[o + 5] - oz) * iz;
      lo = Math.max(lo, Math.min(a, b));
      hi = Math.min(hi, Math.max(a, b));
      if (hi < 0 || lo > hi || lo > best) continue;
      const right = ni[n * 3];
      if (right) {
        stack[top++] = right;
        stack[top++] = n + 1;
        continue;
      }
      for (let i = ni[n * 3 + 1]; i < ni[n * 3 + 2]; i++) {
        const t = order[i] * 9;
        const e1x = T[t + 3],
          e1y = T[t + 4],
          e1z = T[t + 5],
          e2x = T[t + 6],
          e2y = T[t + 7],
          e2z = T[t + 8];
        const px = dy * e2z - dz * e2y,
          py = dz * e2x - dx * e2z,
          pz = dx * e2y - dy * e2x,
          det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-9) continue;
        const inv = 1 / det,
          sx = ox - T[t],
          sy = oy - T[t + 1],
          sz = oz - T[t + 2],
          u = (sx * px + sy * py + sz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const qx = sy * e1z - sz * e1y,
          qy = sz * e1x - sx * e1z,
          qz = sx * e1y - sy * e1x,
          w = (dx * qx + dy * qy + dz * qz) * inv;
        if (w < 0 || u + w > 1) continue;
        const d = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (d > 0.02 && d < best) {
          if (any) return 1;
          best = d;
          hit = order[i];
        }
      }
    }
    hitT = best;
    return any ? 0 : hit;
  }
  let seed = 1;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const W = WINDOW,
    area = (W.y1 - W.y0) * (W.z1 - W.z0);
  // 창을 nu x nv 칸으로 나눠 하늘빛을 모은다. 값은 조도 / π
  function sky(x, y, z, nx, ny, nz, nu, nv) {
    let sum = 0;
    for (let a = 0; a < nu; a++)
      for (let b = 0; b < nv; b++) {
        const wy = W.y0 + ((b + rnd()) / nv) * (W.y1 - W.y0),
          wz = W.z0 + ((a + rnd()) / nu) * (W.z1 - W.z0);
        if (!pane(wy, wz)) continue;
        let dx = W.x - x,
          dy = wy - y,
          dz = wz - z;
        const d2 = dx * dx + dy * dy + dz * dz,
          d = Math.sqrt(d2);
        dx /= d;
        dy /= d;
        dz /= d;
        const cos = nx * dx + ny * dy + nz * dz;
        if (cos <= 0 || dx > 0 || trace(x, y, z, dx, dy, dz, d - 0.1, true)) continue;
        sum += (skylight(dy) * cos * -dx) / d2;
      }
    return (sum * area) / (nu * nv) / Math.PI;
  }
  function sun(x, y, z, nx, ny, nz) {
    const cos = nx * SUN[0] + ny * SUN[1] + nz * SUN[2];
    if (cos <= 0) return 0;
    const t = (W.x - x) / SUN[0];
    if (t < 0 || !pane(y + SUN[1] * t, z + SUN[2] * t)) return 0;
    return trace(x, y, z, ...SUN, t - 0.1, true) ? 0 : cos * 0.78; // 나뭇잎이 가리는 몫을 뺀다
  }
  function bounce(x, y, z, nx, ny, nz, u1, u2, depth) {
    const r = Math.sqrt(u1),
      phi = 6.2831853 * u2,
      s = nz < 0 ? -1 : 1,
      a = -1 / (s + nz),
      b = nx * ny * a;
    const lx = r * Math.cos(phi),
      ly = r * Math.sin(phi),
      lz = Math.sqrt(1 - u1);
    const dx = (1 + s * nx * nx * a) * lx + b * ly + nx * lz,
      dy = s * b * lx + (s + ny * ny * a) * ly + ny * lz,
      dz = -s * nx * lx - ny * ly + nz * lz;
    const h = trace(x, y, z, dx, dy, dz, 1e9, false);
    if (h < 0) return [0, 0, 0];
    const d = hitT,
      t = h * 9;
    let hx = T[t + 4] * T[t + 8] - T[t + 5] * T[t + 7],
      hy = T[t + 5] * T[t + 6] - T[t + 3] * T[t + 8],
      hz = T[t + 3] * T[t + 7] - T[t + 4] * T[t + 6];
    const l = Math.hypot(hx, hy, hz) * (hx * dx + hy * dy + hz * dz > 0 ? -1 : 1);
    hx /= l;
    hy /= l;
    hz /= l;
    const px = x + dx * d + hx * 0.05,
      py = y + dy * d + hy * 0.05,
      pz = z + dz * d + hz * 0.05,
      v = I[tris[h]] * 3;
    if (px < W.wall - 0.5 && px < W.x) return [0, 0, 0];
    const k = sky(px, py, pz, hx, hy, hz, 1, 1),
      q = sun(px, py, pz, hx, hy, hz),
      more = depth ? bounce(px, py, pz, hx, hy, hz, rnd(), rnd(), depth - 1) : [0.12, 0.1, 0.08];
    return [0, 1, 2].map(i => S.tint[v + i] * 0.92 * (SKY[i] * k + SUNLIGHT[i] * q + more[i]));
  }
  parentPort.on('message', job => {
    if (!job) return process.exit(0);
    const [from, to] = job,
      data = new Float32Array((to - from) * 4),
      g = Math.round(Math.sqrt(rays));
    for (let i = from; i < to; i++) {
      seed = i * 7919;
      const [nx, ny, nz] = S.normal.subarray(i * 3, i * 3 + 3),
        [x, y, z] = [0, 1, 2].map(k => P[i * 3 + k] + S.normal[i * 3 + k] * 0.15);
      const e = [0, 0, 0];
      for (let a = 0; a < g; a++)
        for (let b = 0; b < g; b++) {
          const c = bounce(x, y, z, nx, ny, nz, (a + rnd()) / g, (b + rnd()) / g, 3);
          for (let k = 0; k < 3; k++) e[k] += Math.min(c[k], 30) / (g * g);
        }
      data.set([...e, sky(x, y, z, nx, ny, nz, 9, 7)], (i - from) * 4);
    }
    parentPort.postMessage({ at: from, data });
  });
  parentPort.postMessage({});
}
