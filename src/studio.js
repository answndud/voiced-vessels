// 아침 햇빛이 드는 작은 도예 작업실. 물건은 모두 코드로 빚고, 방 안에서 여러 번 튕긴 빛은 미리 계산한 파일(light/studio.bin)에서 읽는다.
import * as THREE from 'three';
import { random, SAMPLES, section, vessel } from './shape.js';
import { LIGHT, ROOM, WINDOW } from './light.js';

export const MAT = {
  plaster: 0,
  wood: 1,
  paint: 2,
  bisque: 3,
  metal: 4,
  cloth: 5,
  sponge: 6,
  bat: 7,
  outside: 8,
  glaze: 9,
  water: 10,
  leaf: 11,
  clay: 12,
};
export const TABLE = -5.5;

/* ---------- 모양 모으기 ---------- */
// 방 전체를 한 덩어리로 합친다. 재질 번호와 색은 점마다 적어 둔다
export function buildStudio() {
  const P = [],
    N = [],
    U = [],
    C = [],
    M = [],
    I = [];
  const m4 = new THREE.Matrix4(),
    n3 = new THREE.Matrix3(),
    v = new THREE.Vector3(),
    e = new THREE.Euler(),
    q = new THREE.Quaternion(),
    one = new THREE.Vector3(1, 1, 1);
  // uv는 cm 단위. grain: 나뭇결이 흐르는 축
  function add(geometry, mat, tint, at = [0, 0, 0], turn = [0, 0, 0], { grain, scale } = {}) {
    const g = geometry,
      base = P.length / 3,
      pos = g.attributes.position,
      nor = g.attributes.normal,
      uv = g.attributes.uv;
    m4.compose(v.set(...at).clone(), q.setFromEuler(e.set(...turn)), scale ? new THREE.Vector3(...scale) : one);
    n3.getNormalMatrix(m4);
    const c = new THREE.Color(tint),
      shift = (at[0] * 7.13 + at[2] * 3.7 + at[1] * 1.9) % 97;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i),
        z = pos.getZ(i),
        a = [x, y, z];
      if (grain !== undefined) {
        const n = [Math.abs(nor.getX(i)), Math.abs(nor.getY(i)), Math.abs(nor.getZ(i))];
        n[grain] = -1;
        const across = n[(grain + 1) % 3] > n[(grain + 2) % 3] ? (grain + 2) % 3 : (grain + 1) % 3;
        U.push(a[grain] + shift, a[across] + shift * 1.7);
      } else U.push(uv ? uv.getX(i) : x, uv ? uv.getY(i) : y);
      v.set(x, y, z).applyMatrix4(m4);
      P.push(v.x, v.y, v.z);
      v.set(nor.getX(i), nor.getY(i), nor.getZ(i)).applyMatrix3(n3).normalize();
      N.push(v.x, v.y, v.z);
      C.push(c.r, c.g, c.b);
      M.push(mat);
    }
    const index = g.index;
    for (let i = 0; i < (index ? index.count : pos.count); i++) I.push(base + (index ? index.getX(i) : i));
  }
  // 네모 판. o에서 시작해 a, b 방향으로 펼친다. 칸은 step cm
  function sheet(o, a, b, mat, tint, step = 8, warp) {
    const la = Math.hypot(...a),
      lb = Math.hypot(...b),
      na = Math.max(1, Math.round(la / step)),
      nb = Math.max(1, Math.round(lb / step));
    const g = new THREE.BufferGeometry(),
      p = [],
      n = [],
      u = [],
      x = [];
    const cross = new THREE.Vector3(...a).cross(new THREE.Vector3(...b)).normalize();
    for (let j = 0; j <= nb; j++)
      for (let i = 0; i <= na; i++) {
        const s = warp ? warp(i / na, 0) : i / na,
          t = warp ? warp(j / nb, 1) : j / nb;
        p.push(o[0] + a[0] * s + b[0] * t, o[1] + a[1] * s + b[1] * t, o[2] + a[2] * s + b[2] * t);
        n.push(cross.x, cross.y, cross.z);
        u.push(s * la, t * lb);
        if (i < na && j < nb) {
          const k = j * (na + 1) + i;
          x.push(k, k + 1, k + na + 2, k, k + na + 2, k + na + 1);
        }
      }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
    g.setIndex(x);
    add(g, mat, tint);
  }
  // 모서리를 조금 깎은 나무토막. 빛이 고르게 이어지도록 긴 쪽을 여러 칸으로 나눈다
  function block(w, h, d, mat, tint, at, turn = [0, 0, 0], bevel = 0.25, grain) {
    const long = [w, h, d],
      axis = grain ?? long.indexOf(Math.max(...long)),
      b = (axis + 1) % 3,
      c = (axis + 2) % 3,
      L = long[axis] / 2,
      B = long[b] / 2,
      D = long[c] / 2,
      count = Math.max(2, Math.round(long[axis] / 9));
    const ringPts = [
      [B, D - bevel, 1, 0],
      [B, -D + bevel, 1, 0],
      [B - bevel, -D, 0, -1],
      [-B + bevel, -D, 0, -1],
      [-B, -D + bevel, -1, 0],
      [-B, D - bevel, -1, 0],
      [-B + bevel, D, 0, 1],
      [B - bevel, D, 0, 1],
    ];
    const p = [],
      n = [],
      x = [];
    const put = (t, r, s) => {
      const o = [0, 0, 0],
        m = [0, 0, 0];
      o[axis] = t;
      o[b] = r[0] * s;
      o[c] = r[1] * s;
      m[b] = r[2];
      m[c] = r[3];
      p.push(...o);
      n.push(...m);
    };
    for (let i = 0; i <= count; i++) for (const r of ringPts) put((i / count) * 2 * L - L, r, 1);
    for (let i = 0; i < count; i++)
      for (let j = 0; j < 8; j++) {
        const k = i * 8 + j,
          l = i * 8 + ((j + 1) % 8);
        x.push(k, k + 8, l, l, k + 8, l + 8);
      }
    for (const side of [-1, 1]) {
      const base = p.length / 3;
      for (const r of ringPts) {
        const o = [0, 0, 0],
          m = [0, 0, 0];
        o[axis] = side * L;
        o[b] = r[0];
        o[c] = r[1];
        m[axis] = side;
        p.push(...o);
        n.push(...m);
      }
      for (let j = 1; j < 7; j++) side > 0 ? x.push(base, base + j + 1, base + j) : x.push(base, base + j, base + j + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    g.setIndex(x);
    add(g, mat, tint, at, turn, { grain: axis });
  }
  const lathe = (points, mat, tint, at, turn, segments = 36) => {
    const g = new THREE.LatheGeometry(
      points.map(([r, y]) => new THREE.Vector2(r, y)),
      segments,
    );
    const uv = g.attributes.uv,
      pos = g.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 40, pos.getY(i));
    add(g, mat, tint, at, turn);
  };
  // 선반에 놓을 초벌 그릇도 같은 모양 계산으로 만든다
  function pot(index, at, size, tint, mat = MAT.bisque, turn) {
    const s = section(vessel(SAMPLES[index]), 1),
      list = [];
    for (let i = 0; i < s.r.length; i += i > 168 ? 9 : 6) list.push([s.r[i] * size, s.y[i] * size]);
    list.push([0.01, s.y.at(-1) * size]);
    lathe(list, mat, tint, at, turn);
  }

  /* 방 */
  const W = WINDOW,
    R = ROOM,
    wall = '#ddd5c6',
    white = '#cfc7b6';
  const left = (z0, z1, y0, y1) => sheet([W.wall, y0, z1], [0, 0, z0 - z1], [0, y1 - y0, 0], MAT.plaster, wall, 9);
  left(R.z0, R.z1, R.y0, W.y0);
  left(R.z0, R.z1, W.y1, R.y1);
  left(R.z0, W.z0, W.y0, W.y1);
  left(W.z1, R.z1, W.y0, W.y1);
  sheet([R.x0, R.y0, R.z0], [R.x1 - R.x0, 0, 0], [0, R.y1 - R.y0, 0], MAT.plaster, wall, 6);
  sheet([R.x1, R.y0, R.z0], [0, 0, R.z1 - R.z0], [0, R.y1 - R.y0, 0], MAT.plaster, '#b9a88f', 24);
  sheet([R.x1, R.y0, R.z1], [R.x0 - R.x1, 0, 0], [0, R.y1 - R.y0, 0], MAT.plaster, '#a3927b', 24);
  sheet([R.x0, R.y1, R.z0], [R.x1 - R.x0, 0, 0], [0, 0, R.z1 - R.z0], MAT.plaster, '#cfc3ae', 24);
  // 창틀 안쪽 면: 두꺼운 벽이라 턱이 깊다
  const deep = W.x - 4 - W.wall;
  sheet([W.wall, W.y0, W.z1], [0, 0, W.z0 - W.z1], [deep, 0, 0], MAT.paint, white, 5);
  sheet([W.wall, W.y1, W.z0], [0, 0, W.z1 - W.z0], [deep, 0, 0], MAT.plaster, wall, 7);
  sheet([W.wall, W.y0, W.z0], [deep, 0, 0], [0, W.y1 - W.y0, 0], MAT.plaster, wall, 7);
  sheet([W.wall, W.y1, W.z1], [deep, 0, 0], [0, W.y0 - W.y1, 0], MAT.plaster, wall, 7);
  // 창밖
  sheet([-190, -90, 260], [0, 0, -640], [0, 330, 0], MAT.outside, '#ffffff', 60);
  // 두 창 사이의 벽기둥
  const p0 = W.z0 + (W.pier * (W.z1 - W.z0)) / W.cols,
    p1 = W.z0 + ((W.pier + 1) * (W.z1 - W.z0)) / W.cols;
  sheet([W.wall, W.y0, p1], [0, 0, p0 - p1], [0, W.y1 - W.y0, 0], MAT.plaster, wall, 7);
  sheet([W.wall, W.y1, p0], [deep, 0, 0], [0, W.y0 - W.y1, 0], MAT.plaster, wall, 7);
  sheet([W.wall, W.y0, p1], [deep, 0, 0], [0, W.y1 - W.y0, 0], MAT.plaster, wall, 7);
  // 창살과 창턱
  const cz = (W.z1 - W.z0) / W.cols,
    cy = (W.y1 - W.y0) / W.rows,
    midY = (W.y0 + W.y1) / 2,
    midZ = (W.z0 + W.z1) / 2;
  for (let i = 0; i <= W.cols; i++)
    block(3.4, W.y1 - W.y0, W.bar * (i % 2 ? 1.7 : 2.4), MAT.paint, white, [W.x, midY, W.z0 + i * cz], undefined, 0.5, 1);
  for (let i = 0; i <= W.rows; i++)
    block(3.1, W.bar * (i % W.rows ? 1.8 : 2.6), W.z1 - W.z0, MAT.paint, white, [W.x, W.y0 + i * cy, midZ], undefined, 0.5, 2);
  block(5, 2.6, W.z1 - W.z0 + 10, MAT.wood, '#7d6752', [W.wall + 1.2, W.y0 - 1.2, midZ], undefined, 0.5, 2);

  /* 작업대: 그릇 둘레는 촘촘하게 */
  const X = R.x1 - R.x0,
    Z = 60 - R.z0;
  const focus = (t, axis) => {
    const c = axis ? (0 - R.z0) / Z : (0 - R.x0) / X; // 가운데(물레)
    const s = t < c ? -1 : 1,
      k = t < c ? (c - t) / c : (t - c) / (1 - c);
    return c + s * (s < 0 ? c : 1 - c) * (0.38 * k + 0.62 * k ** 2.4);
  };
  sheet([R.x0, TABLE, 60], [X, 0, 0], [0, 0, -Z], MAT.wood, '#66503e', 2.3, focus);
  block(X, 5, 3, MAT.wood, '#7a5a3c', [(R.x0 + R.x1) / 2, TABLE - 2.6, 61.4], undefined, 0.6, 0);
  sheet([R.x0, -75, R.z1], [X, 0, 0], [0, 0, -(R.z1 - R.z0)], MAT.wood, '#5c4633', 20);

  /* 물레: 쇠 원판 위에 나무판 */
  lathe([[6, TABLE], [6, -3.6], [5, -3.4], [5, -2.6]], MAT.metal, '#8c8a86', [0, 0, 0], undefined, 40); // prettier-ignore
  lathe([[4, -2.9], [16.6, -2.9], [17.0, -2.7], [17.1, -2.2], [17.0, -1.75], [16.7, -1.6], [14, -1.6]], MAT.metal, '#9a9791', [0, 0, 0], undefined, 96); // prettier-ignore
  lathe([[14.6, -1.6], [15.05, -1.45], [15.1, -0.9], [15.05, -0.25], [14.85, -0.04], [14.4, 0], [11, 0], [7, 0], [3, 0], [0.01, 0]], MAT.bat, '#8f7a62', [0, 0, 0], undefined, 96); // prettier-ignore

  /* 뒷벽 선반 */
  const dark = '#5f4c3c';
  block(92, 2.4, 15, MAT.wood, dark, [34, 27.5, R.z0 + 7.8], undefined, 0.35, 0);
  for (const x of [2, 66]) block(2.2, 9, 2.2, MAT.wood, dark, [x, 22, R.z0 + 2], undefined, 0.3, 1);
  const shelf = 28.7,
    back = R.z0 + 8;
  pot(1, [-3, shelf, back], 0.86, '#c99a78');
  pot(4, [16, shelf, back + 1], 0.92, '#d9c4a8');
  pot(2, [37, shelf, back], 0.9, '#c48e6c');
  pot(2, [37.3, shelf + 3.4, back + 0.2], 0.86, '#cda07f');
  pot(0, [57, shelf, back - 0.5], 0.82, '#dccbb2');
  pot(3, [74, shelf, back + 0.6], 0.78, '#c79674');

  /* 작업대 위 */
  pot(0, [40, TABLE, -72], 1.1, '#cb9f7f');
  pot(4, [96, TABLE, -58], 1.0, '#dccab0');
  // 연장통
  const can = [-37, TABLE, -58];
  lathe([[4.6, 0], [5, 0.3], [5.2, 7], [5.3, 13], [5, 13.4], [4.7, 13], [4.6, 2], [0.01, 1.6]], MAT.glaze, '#6f5f50', can); // prettier-ignore
  const rnd = random(5);
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4,
      lean = 0.1 + rnd() * 0.14,
      h = 20 + rnd() * 9,
      dir = new THREE.Vector3(Math.cos(a) * lean, 1, Math.sin(a) * lean).normalize(),
      turn = new THREE.Euler()
        .setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir))
        .toArray()
        .slice(0, 3),
      foot = new THREE.Vector3(can[0] + Math.cos(a) * 1.6, can[1] + 2, can[2] + Math.sin(a) * 1.6),
      on = t => foot.clone().addScaledVector(dir, t).toArray();
    block(0.8 + rnd() * 0.4, h, 0.8, MAT.wood, i % 3 ? '#a98359' : '#6b4d36', on(h / 2), turn, 0.25, 1);
    if (i % 2) lathe([[0.5, -0.4], [0.75, 0], [0.75, 1.4], [1, 2.6], [0.9, 4], [0.05, 6.4]], MAT.cloth, '#4a3a2e', on(h), turn, 12); // prettier-ignore
  }
  // 물그릇과 물
  lathe([[4.6, 0], [4.8, 0.5], [7.6, 2.2], [9.8, 5], [10.6, 7.6], [10.7, 8], [10.4, 8.2], [10.1, 7.9], [9.2, 5.2], [7, 2.8], [0.01, 1.4]], MAT.glaze, '#6e5a49', [-33, TABLE, -14], undefined, 56); // prettier-ignore
  lathe(
    [
      [10, 0],
      [6, 0],
      [3, 0],
      [0.01, 0],
    ],
    MAT.water,
    '#6f6257',
    [-33, TABLE + 6.6, -14],
    undefined,
    48,
  );
  // 스펀지
  {
    const g = new THREE.SphereGeometry(1, 28, 20),
      p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i),
        k = 1 + 0.06 * Math.sin(x * 5 + z * 3) + 0.04 * Math.sin(z * 9 + y * 4);
      p.setXYZ(
        i,
        Math.sign(x) * Math.abs(x) ** 0.8 * 5.2 * k,
        Math.sign(y) * Math.abs(y) ** 0.7 * 2.1 * k,
        Math.sign(z) * Math.abs(z) ** 0.8 * 3.8 * k,
      );
    }
    g.computeVertexNormals();
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) + p.getY(i) * 0.6, p.getZ(i) + p.getY(i) * 0.7);
    add(g, MAT.sponge, '#cdb382', [-20.5, TABLE + 2, 9], [0.05, 0.5, 0.03]);
  }
  // 자름줄: 나무 손잡이 둘과 늘어진 철사
  const A = new THREE.Vector3(23, TABLE + 0.75, 2),
    Bv = new THREE.Vector3(38, TABLE + 0.75, -9);
  for (const [p, r] of [[A, 0.7], [Bv, -0.5]]) lathe([[0.01, -3.2], [0.5, -3.1], [0.75, -2.4], [0.7, 0], [0.75, 2.4], [0.5, 3.1], [0.01, 3.2]], MAT.wood, '#b58a5c', p.toArray(), [Math.PI / 2, 0, r], 16); // prettier-ignore
  const wire = new THREE.CatmullRomCurve3([
    A,
    new THREE.Vector3(26, TABLE + 0.2, -5),
    new THREE.Vector3(24, TABLE + 0.15, -12),
    new THREE.Vector3(31, TABLE + 0.15, -15),
    new THREE.Vector3(34, TABLE + 0.2, -7),
    Bv,
  ]);
  add(new THREE.TubeGeometry(wire, 60, 0.12, 6), MAT.cloth, '#8f8a82');
  // 나무 굽칼과 흙덩이
  block(11, 0.5, 3.4, MAT.wood, '#b98f61', [29, TABLE + 0.3, 17], [0, 0.5, 0], 0.2, 0);
  {
    const g = new THREE.SphereGeometry(1, 30, 22),
      p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i),
        k = 1 + 0.05 * Math.sin(x * 3.1 + 1) + 0.05 * Math.sin(z * 4.3 + y * 2);
      p.setXYZ(i, x * 9 * k, Math.max(-0.75, y) * 6.2 * k, z * 7.6 * k);
    }
    g.computeVertexNormals();
    add(g, MAT.clay, '#6f6157', [70, TABLE + 4.4, -44], [0, 0.4, 0]);
  }
  // 창턱: 작은 병과 푸른 가지
  const sill = W.y0;
  pot(3, [-65, sill, -52], 0.5, '#7f9a8b', MAT.glaze);
  pot(4, [-64.5, sill, -30], 0.52, '#d8c7ab');
  pot(2, [-64.8, sill, 10], 0.6, '#caa07e');
  for (let i = 0; i < 26; i++) {
    const t = i / 25,
      a = i * 2.4,
      g = new THREE.PlaneGeometry(1, 1, 2, 4),
      p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k),
        y = p.getY(k) + 0.5;
      p.setXYZ(k, x * Math.sin(Math.min(1, y * 1.02) * Math.PI) * 2.6, y * 5.6, -y * y * 1.8 + Math.abs(x) * 0.8);
    }
    g.computeVertexNormals();
    add(
      g,
      MAT.leaf,
      i % 3 ? '#5f7d3a' : '#7f9a49',
      [-65 + t * 5 + Math.sin(t * 5) * 1.5, sill + 12 + t * 21, -52 + t * 8],
      [0.5 + rnd() * 0.6, a, 0.2],
    );
  }

  return {
    position: new Float32Array(P),
    normal: new Float32Array(N),
    uv: new Float32Array(U),
    tint: new Float32Array(C),
    mat: new Float32Array(M),
    index: new Uint32Array(I),
  };
}

/* ---------- 햇살에 뜬 흙먼지 ---------- */
export function createDust(U, count) {
  const rnd = random(77),
    p = [];
  for (let i = 0; i < count; i++) p.push(rnd() * 130 - 52, rnd() * 50 - 3, rnd() * 110 - 75);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  const dust = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { ...U, dot_: { value: 1 } },
      vertexShader: `${LIGHT} uniform float dot_; out float vA; void main(){ float k=position.x*3.1+position.z*7.7; vec3 p=position+vec3(sin(time*.11+k)*4.+sin(time*.43+k*2.)*.7,sin(time*.17+k*1.7)*3.,cos(time*.13+k*.7)*4.);
        vec4 q=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*q; float s=(.10+.13*fract(k*13.7))*dot_/-q.z, m=max(s,2.8); vA=sunbeam(p)*min(1.,s*s/(m*m))*(.55+.45*sin(time*.9+k*5.)); gl_PointSize=m; }`,
      fragmentShader: `precision mediump float; in float vA; layout(location=0) out vec4 o; void main(){ float d=length(gl_PointCoord-.5)*2.; o=vec4(vec3(1.,.9,.75)*vA*3.2*smoothstep(1.,.1,d),1.); }`,
    }),
  );
  dust.frustumCulled = false;
  dust.renderOrder = 3;
  return dust;
}

/* ---------- 재질 ---------- */
export function createStudio(U, light) {
  const s = buildStudio(),
    count = s.mat.length;
  if (light.length !== count * 4) throw new Error(`빛 계산이 오래됨: npm run bake (${light.length / 4} / ${count})`);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(s.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(s.normal, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(s.uv, 2));
  g.setAttribute('tint', new THREE.BufferAttribute(s.tint, 3));
  g.setAttribute('mat', new THREE.BufferAttribute(s.mat, 1));
  g.setAttribute('light', new THREE.BufferAttribute(Float32Array.from(light, THREE.DataUtils.fromHalfFloat), 4));
  g.setIndex(new THREE.BufferAttribute(s.index, 1));
  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.DoubleSide,
    uniforms: U,
    vertexShader: `invariant gl_Position; in vec3 tint; in float mat; in vec4 light;
      centroid out vec3 vP,vN,vT; centroid out vec4 vL; centroid out vec2 vU; flat out int vM;
      void main(){ vP=position; vN=normal; vT=tint; vL=light; vU=uv; vM=int(mat+.5); gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
    fragmentShader: `precision highp float; centroid in vec3 vP,vN,vT; centroid in vec4 vL; centroid in vec2 vU; flat in int vM; layout(location=0) out vec4 outColor;
      uniform sampler2D tPot,tSun; uniform samplerCube tEnv; uniform float spin,wet,gloss; uniform mat4 sunVP;
      ${LIGHT}
      vec4 N(vec2 p){ return texture(tNoise,p); }
      // 붙박이 물건이 만드는 햇빛 그림자. 멀수록 넓게 번진다
      float still(vec3 p){ vec4 q=sunVP*vec4(p,1.); vec3 c=q.xyz*.5+.5; if(any(lessThan(c.xy,vec2(0.)))||any(greaterThan(c.xy,vec2(1.)))) return 1.; float s=0.,a=6.283*fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.0058))));
        for(int i=0;i<9;i++){ float r=sqrt((float(i)+.5)/9.)*.0016,t=float(i)*2.4+a; s+=step(c.z-.0022,textureLod(tSun,c.xy+r*vec2(cos(t),sin(t)),0.).r); } return s/9.; }
      // 나뭇결: 길게 늘인 잡음과 나이테, 가는 물관
      vec4 grain(vec2 p){ float w=N(p*vec2(.0021,.013)).r; float ring=N(vec2(p.x*.0016,p.y*.045+w*.35)).g; float line=N(vec2(p.x*.006,p.y*.21)).b; float pore=N(vec2(p.x*.012+.3,p.y*.55)).b;
        float t=.6*smoothstep(.2,.8,ring)+.4*line; return vec4(t, smoothstep(.58,.74,pore)*.7, w, line); }
      void main(){
        vec3 V=normalize(cameraPosition-vP), n=normalize(vN); float away=dot(n,V); if(away<0.) n=vM==11?-n:normalize(n-V*away*1.02);
        vec3 c=vT; float rough=.8, spec=.04, wetness=0.; vec3 bump=vec3(0.);
        vec3 T=normalize(abs(n.y)>.9?vec3(1,0,0):cross(vec3(0,1,0),n)), B=cross(n,T);
        if(vM==0){ // 회벽: 흙손 자국과 물 얼룩
          vec2 p=abs(n.x)>.5?vP.zy:abs(n.y)>.5?vP.xz:vP.xy; vec4 a=N(p*.0062),b=N(p*.027+.3); float h=a.r*.6+b.g*.4;
          c*=.86+.26*a.r; c=mix(c,vec3(.50,.40,.29),.34*smoothstep(.56,.78,N(p*.0037+.6).r)); c=mix(c,vec3(.42,.35,.28),.5*smoothstep(26.,-6.,vP.y+22.*(a.g-.5))*(.4+.6*b.r)); c*=.95+.1*b.b;
          float e=.012; bump=T*(N((p+vec2(.5,0))*.027+.3).g-b.g)+B*(N((p+vec2(0,.5))*.027+.3).g-b.g); bump*=1.1; rough=.95; }
        else if(vM==1){ vec2 p=vU; bool top=vP.y<${(TABLE + 0.05).toFixed(2)}&&n.y>.9&&vP.y>-20.; float gap=0.;
          if(top){ float w=17.5, k=floor((vP.z+4.)/w), f=(vP.z+4.)/w-k; p=vec2(vP.x+k*53.7,vP.z+k*31.); gap=smoothstep(.22,.05,min(f,1.-f)*w); c*=.86+.3*fract(k*.37+.2); }
          vec4 a=grain(p); float hair=N(vec2(p.x*.021,p.y*.9+.2)).b; c*=.72+.56*hair; c=mix(c*1.15,c*.52,a.x*.8); c*=1.-.45*a.y; c*=.8+.4*a.z; rough=.55+.25*a.x; spec=.045;
          bump=(top?vec3(0,0,1):B)*((a.w-.5)*.22+a.y*.12);
          if(top){ // 흙물이 말라붙은 자국과 물레 둘레에 튄 흙
            float r=length(vP.xz); vec4 q=N(vP.xz*.0085),z=N(vP.xz*.034+.4); float slip=smoothstep(.44,.78,q.r*.55+z.g*.30+N(vec2(vP.x*.02,vP.z*.05)).g*.15+.13*smoothstep(46.,16.,r)); c=mix(c,vec3(.40,.35,.30)*(.8+.4*z.r),slip*.34); rough=mix(rough,.9,slip);
            c*=1.-.8*gap; bump.z+=0.; } }
        else if(vM==2){ vec4 a=N(vP.yz*.012+vP.x*.01); c*=.82+.3*a.r; c=mix(c,vec3(.36,.27,.18),.55*smoothstep(.60,.72,N(vP.zy*.03).g+.12*a.r)); rough=.5; }
        else if(vM==3){ vec4 a=N(vU*vec2(.025,.03)),b=N(vU*vec2(.05,.4)); c*=.84+.32*a.r; c*=.94+.12*b.b; rough=.92; bump=B*(b.b-.5)*.18; }
        else if(vM==4){ float r=length(vP.xz); vec4 a=N(vP.xz*.03); float line=N(vec2(r*.35,atan(vP.z,vP.x)*.01)).b; rough=.34+.25*a.r; spec=.5; c*=.35; float slip=smoothstep(.50,.62,a.r*.5+a.g*.5); c=mix(c,vec3(.36,.30,.25),slip*.75); spec=mix(spec,.04,slip); bump=vec3(vP.xz/max(r,.1),0.).xzy*(line-.5)*.12; }
        else if(vM==5){ c*=.7+.6*N(vU*.08).b; rough=1.; }
        else if(vM==6){ vec3 q=abs(vN); vec2 p=(q.y>.55?vP.xz:q.x>q.z?vP.zy:vP.xy); float a=N(p*.16).a,b=N(p.yx*.075+.3).a,g=N(p*.05).b; float hole=max(smoothstep(.27,.40,a)*.75,smoothstep(.36,.44,b)); c*=(1.-.68*hole)*(.8+.4*g); bump=T*(N(p*.16+vec2(.008,0.)).a-a)*1.6+B*(N(p*.16+vec2(0.,.008)).a-a)*1.6; rough=1.; }
        else if(vM==7){ // 물레판: 돌면서 문질러진 흙물. 젖으면 번들거리고 마르면 하얗게 뜬다
          float r=length(vP.xz), a0=atan(vP.z,vP.x)-spin; vec2 d=vec2(cos(a0),sin(a0))*r; vec4 a=N(d*.019), b=N(d*.047+.21); float arc=N(vec2(r*.115,.31)).g*.6+N(vec2(r*.17+a.r*.10,a0/6.2832)).b*.18+N(vec2(r*.09+a.r*.15,a0/6.2832+.4)).r*.22;
          vec4 wd=grain(d*1.3+vec2(40.,0.)); vec3 board=mix(c*1.1,c*.5,wd.x*.7);
          float slip=smoothstep(.36,.62,arc*.7+a.r*.42-.012*max(0.,r-9.)); slip=mix(slip,1.,smoothstep(11.,5.,r)*.8);
          vec3 wetC=vec3(.150,.122,.102)*(.75+.5*arc), dryC=vec3(.50,.43,.36)*(.72+.45*arc);
          c=mix(board*mix(1.,.55,wet),mix(dryC,wetC,wet),slip*.94); wetness=wet*(.35+.65*slip); rough=mix(.85,mix(.36,.15,smoothstep(.45,.7,b.r*.5+arc*.5)),wetness); spec=mix(.04,.045,wet);
          vec3 out_=vec3(vP.x,0.,vP.z)/max(r,.3); float e=N(vec2((r+.10)*.41+a.r*.10,a0/6.2832)).b-N(vec2(r*.41+a.r*.10,a0/6.2832)).b; bump=out_*(e*.35+(N(vec2((r+.3)*.115,.31)).g-N(vec2(r*.115,.31)).g)*.8)*slip; bump+=vec3(b.r-.5,0.,b.g-.5)*.10*slip; }
        else if(vM==8){ // 창밖: 초점이 나간 나무와 하늘
          vec2 p=vec2(vP.z,vP.y); float sway=sin(time*.31)+.5*sin(time*.73+1.); vec2 q=p*.0021+vec2(sway*.0009,0.); float a=textureLod(tNoise,q,1.).r,b=textureLod(tNoise,q*2.3+.4+vec2(sway*.0012,0.),1.).g;
          float tree=smoothstep(.44,.56,a*.62+b*.4+.10-(p.y-10.)*.0011); vec3 leaf=mix(vec3(.75,1.1,.32),vec3(4.2,5.0,1.9),smoothstep(.35,.68,b)); vec3 sky=mix(vec3(7.4,7.9,7.7),vec3(6.4,7.6,8.8),smoothstep(0.,160.,p.y));
          vec3 far=mix(vec3(4.2,5.0,3.2),sky,smoothstep(-10.,40.,p.y+30.*(a-.5))); outColor=vec4(mix(far,leaf,tree*.86),1.); return; }
        else if(vM==9){ c*=.8+.4*N(vU*.03).r; rough=.12; spec=.045; }
        else if(vM==10){ rough=.03; spec=.022; c*=.8; bump=vec3(N(vP.xz*.03+time*.004).g-.5,0.,N(vP.xz*.03+.5-time*.003).g-.5)*.06; }
        else if(vM==11){ c*=.8+.4*N(vU*.1).r; rough=.5; }
        else { vec4 a=N(vU*vec2(1.7,1.1)),b=N(vP.xz*.03+vP.y*.02); c*=.62+.7*b.r; rough=.55+.3*a.r; bump=T*(b.r-.5)*.5+B*(b.g-.5)*.5; }
        n=normalize(n-bump);
        // 그릇이 가리는 빛
        float win=1.,open=1.; float r=length(vP.xz);
        if(vP.y<.5&&vP.y>-6.&&r<46.){ bool up=vP.y>-1.2; vec2 q=clamp(vP.xz/80.+.5,.004,.996); vec2 k=texture(tPot,vec2((q.x+(up?0.:1.))*.5,q.y)).rg; float e=smoothstep(46.,34.,r); win=mix(1.,k.x,e); open=mix(1.,k.y,e); }
        float sun=max(0.,dot(n,SUN)); if(sun>0.&&(vM==11||dot(vN,SUN)>0.)){ sun*=sunbeam(vP); if(sun>.001){ sun*=still(vP+n*.4); sun*=potClear(vP,SUN,.022,.25,false,16)*bellClear(vP,SUN,.012); } } else sun=0.;
        vec3 base=normalize(vN); float tilt=vM==11?1.:clamp(1.+1.6*dot(n-base,normalize(vec3(-1.,.35,.1))),.3,1.8);
        float under=bellShade(vP); vec3 E=(vL.rgb*open+SKY*vL.a*win*tilt)*under+fireLight(vP,n); if(vM==11) E+=SUNLIGHT*sunbeam(vP)*.22;
        vec3 col=c*(E+SUNLIGHT*sun);
        if(gloss>.5){ float nv=max(saturate1(dot(n,V)),vM==4?.22:0.); vec3 R=reflect(-V,n); if(vN.y>.9) R=normalize(vec3(R.x,max(R.y,.03),R.z)); float F=(spec+(1.-spec)*pow(1.-nv,5.)*(1.-rough*.85)); vec3 env=textureLod(tEnv,R,rough*7.).rgb; if(vP.y<.5&&r<17.5){ env=mix(ember(heat)*.7,env,under); float hit=potClear(vP,R,.1+rough*.9,.3,false,8); env=mix(mix(vec3(.10,.09,.08),vec3(.12,.16,.13),1.-wet)*dot(E,vec3(.4)),env,hit); }
          col+=F*env*mix(1.,.75,rough); vec3 H=normalize(V+SUN); float a=rough*rough+.002,d=saturate1(dot(n,H)); d=d*d*(a*a-1.)+1.; col+=SUNLIGHT*sun*min(6.,F*a*a/(4.*d*d+1e-4)); }
        outColor=vec4(min(col,vec3(vM==4?3.:14.)),1.);
      }`,
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  // 깊이만 먼저 그려 두면 가려진 면에 비싼 빛 계산을 하지 않는다
  const first = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide,
      colorWrite: false,
      vertexShader: `invariant gl_Position; void main(){ gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
      fragmentShader: `precision mediump float; out vec4 o; void main(){ o=vec4(0.); }`,
    }),
  );
  first.frustumCulled = false;
  first.renderOrder = 1;
  return { mesh, first };
}
