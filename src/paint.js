// 그릇 표면에 그리는 그림. 화면이 아니라 표면을 편 종이(가로: 둘레, 세로: 단면을 따라 잰 길이)에 그려서 그릇과 함께 돈다.
import * as THREE from 'three';

const MOST = 256; // 한 번에 그리는 선분 수
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)),
  mix = (a, b, t) => a + (b - a) * t,
  rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);

// 붓은 살며시 닿아 눌렸다가 가늘게 빠지고, 가는 동안 굵기가 조금씩 숨 쉰다.
// 선의 길이만으로 정하므로 주소에서 되살려도 같은 붓질이 된다. 선분마다 양 끝의 굵기를 [5], [6]에 적는다
function press(stroke, long, ended) {
  const { size, parts, soft } = stroke;
  let line = [];
  const close = last => {
    const total = line.reduce((a, p) => a + p.far, 0),
      whole = total < size * 1.5; // 점처럼 짧은 것은 그대로 찍는다
    let at = 0;
    const wide = s => {
      if (!soft || stroke.erase || whole) return size;
      const head = Math.min(1, s / Math.min(size * 4, total * 0.3)),
        tail = last && !ended ? 1 : Math.min(1, (total - s) / Math.min(size * 9, total * 0.45)),
        breath = 1 + 0.13 * Math.sin(s * 1.7 + size * 9) + 0.07 * Math.sin(s * 4.3 + 1);
      return size * breath * (0.45 + 0.55 * Math.sqrt(head)) * (0.16 + 0.84 * Math.sqrt(Math.max(0, tail)));
    };
    for (const { part, far } of line) {
      part[5] = wide(at);
      part[6] = wide((at += far));
    }
    line = [];
  };
  let was = null;
  for (const part of parts) {
    const [u0, v0, u1, v1, around] = part;
    const apart = was && (Math.abs(u0 - was[2] - Math.round(u0 - was[2])) > 1e-6 || Math.abs(v0 - was[3]) > 1e-6);
    if (apart) close(false);
    line.push({ part, far: Math.hypot((u1 - u0) * around, (v1 - v0) * long) });
    was = part;
  }
  close(true);
}

export function createPaint(U, renderer) {
  const paper = new THREE.WebGLRenderTarget(2048, 1024, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    wrapS: THREE.RepeatWrapping,
    anisotropy: 4,
  });
  U.tPaint.value = paper.texture;

  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const line = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4),
    size = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  g.setAttribute('line', line);
  g.setAttribute('size', size);
  // 선분마다 둥근 끝을 가진 띠. 길이는 cm로 재므로 그릇 어디에서나 붓의 굵기가 같다
  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    uniforms: { ink: { value: new THREE.Color() } },
    vertexShader: `in vec4 line,size; out vec2 vP; flat out float vL; flat out vec2 vR; void main(){ vec2 a=line.xy*size.xy, b=line.zw*size.xy, d=b-a; float l=length(d); d=l>1e-5?d/l:vec2(1.,0.); float r=max(size.z,size.w)+.05; vP=vec2(mix(-r,l+r,position.x),position.y*r); vL=l; vR=size.zw; vec2 p=(a+d*vP.x+vec2(-d.y,d.x)*vP.y)/size.xy; gl_Position=vec4(p*2.-1.,0.,1.); }`,
    fragmentShader: `precision highp float; in vec2 vP; flat in float vL; flat in vec2 vR; uniform vec3 ink; out vec4 o; void main(){ float x=clamp(vP.x,0.,vL), r=mix(vR.x,vR.y,vL>1e-5?x/vL:0.), d=length(vP-vec2(x,0.)); float a=smoothstep(r+.03,r-min(.05,r*.7),d); o=vec4(ink*a,a); }`,
  });
  const mesh = new THREE.Mesh(g, material),
    scene = new THREE.Scene().add(mesh),
    flat = new THREE.Camera();
  mesh.frustumCulled = false;

  const strokes = []; // { ink, size, erase, parts: [[u0, v0, u1, v1, 둘레 cm]] }
  let now = null,
    wet = []; // 아직 종이에 옮기지 않은 선분. 한 화면에 한 번만 옮긴다
  function put(stroke, parts) {
    material.uniforms.ink.value.setRGB(...stroke.ink);
    material.blendSrc = stroke.erase ? THREE.ZeroFactor : THREE.OneFactor;
    material.blendDst = THREE.OneMinusSrcAlphaFactor;
    let n = 0;
    const flush = () => {
      if (!n) return;
      g.instanceCount = n;
      line.needsUpdate = size.needsUpdate = true;
      renderer.setRenderTarget(paper);
      renderer.render(scene, flat);
      renderer.setRenderTarget(null);
      n = 0;
    };
    for (const [u0, v0, u1, v1, around, thick = stroke.size, thin = stroke.size] of parts) {
      const wide = (stroke.size + 0.1) / around,
        base = Math.floor(u0);
      // 이음매를 넘는 선은 반대쪽에도 그린다
      for (const o of [-1, 0, 1]) {
        const a = u0 - base + o,
          b = u1 - base + o;
        if (Math.max(a, b) + wide < 0 || Math.min(a, b) - wide > 1) continue;
        line.setXYZW(n, a, v0, b, v1);
        size.setXYZW(n, around, U.uLen.value, thick, thin);
        if (++n === MOST) flush();
      }
    }
    flush();
  }
  function wipe() {
    renderer.setRenderTarget(paper);
    renderer.setClearColor(0, 0);
    renderer.clear();
    renderer.setClearColor(0, 1);
    renderer.setRenderTarget(null);
    settle();
  }
  // 빈 장면을 한 번 그려야 멀리서 쓰는 축소본까지 새로 만들어진다
  function settle() {
    g.instanceCount = 0;
    renderer.setRenderTarget(paper);
    renderer.render(scene, flat);
    renderer.setRenderTarget(null);
  }
  // 축소본은 다 옮긴 뒤 한 번만 만든다
  function redraw() {
    paper.texture.generateMipmaps = false;
    wipe();
    for (const s of strokes) put(s, s.parts);
    paper.texture.generateMipmaps = true;
    settle();
  }
  wipe();
  return {
    strokes,
    begin(hex, size, erase) {
      now = { hex, ink: rgb(hex), size, erase, soft: true, parts: [], last: null };
    },
    // spot: 표면의 자리 { u, v, r, at: [x, y, z] }, 그릇을 벗어나면 null
    move(spot) {
      if (!now) return;
      const was = now.last;
      now.last = spot;
      if (!spot) return;
      const around = Math.max(0.6, spot.r) * Math.PI * 2;
      let part = [spot.u, spot.v, spot.u, spot.v, around];
      if (was) {
        const u = was.u + Math.round(spot.u - was.u),
          gap = Math.hypot(...spot.at.map((x, i) => x - was.at[i]));
        // 바깥벽에서 안쪽으로 건너뛴 자리는 잇지 않는다
        if (gap < 2.2 && Math.abs(spot.v - was.v) * U.uLen.value < gap * 1.8 + 0.6)
          part = [u - Math.floor(u), was.v, spot.u - Math.floor(u), spot.v, around];
      }
      now.parts.push(part);
      wet.push(part);
    },
    get idle() {
      return !now && !wet.length;
    },
    flush() {
      if (now && wet.length) {
        press(now, U.uLen.value, false);
        put(now, wet);
      }
      wet = [];
    },
    end(cancel) {
      if (!now) return;
      this.flush();
      const done = now;
      now = null;
      if (!done.parts.length) return;
      strokes.push(done);
      if (cancel) return this.undo();
      if (done.erase) return;
      // 붓이 빠지는 끝은 다 그은 뒤에야 알 수 있어 한 번 다시 그린다
      press(done, U.uLen.value, true);
      redraw();
    },
    undo() {
      if (!strokes.pop()) return;
      redraw();
    },
    // 주소에서 되살린 붓질을 옮겨 그린다. c: 지금 그릇의 단면
    load(list, c) {
      this.clear();
      const around = v => {
        const at = v * U.uLen.value;
        let i = 1;
        while (i < c.s.length - 1 && c.s[i] < at) i++;
        return Math.max(0.6, mix(c.r[i - 1], c.r[i], clamp((at - c.s[i - 1]) / (c.s[i] - c.s[i - 1] || 1), 0, 1))) * Math.PI * 2;
      };
      for (const { hex, size, erase, soft, lines } of list) {
        const parts = [];
        for (const line of lines)
          line.forEach(([u, v], i) => {
            const [a, b] = line[Math.max(0, i - 1)];
            if (!i && line.length > 1) return;
            // 긴 선은 높이마다 달라지는 둘레를 따라가도록 나눈다
            const n = Math.max(1, Math.ceil(Math.max(Math.abs(u - a) / 0.2, Math.abs(v - b) / 0.03)));
            for (let k = 0; k < n; k++) {
              const [u0, v0, u1, v1] = [mix(a, u, k / n), mix(b, v, k / n), mix(a, u, (k + 1) / n), mix(b, v, (k + 1) / n)],
                whole = Math.floor(u0);
              parts.push([u0 - whole, v0, u1 - whole, v1, around((v0 + v1) / 2)]);
            }
          });
        const stroke = { hex, ink: rgb(hex), size, erase, soft, parts };
        press(stroke, U.uLen.value, true);
        strokes.push(stroke);
      }
      redraw();
    },
    clear() {
      strokes.length = 0;
      now = null;
      wet = [];
      wipe();
    },
  };
}

// 화면의 점 → 그릇 표면의 자리. 보이는 격자가 아니라 같은 단면 값으로 계산한다
const eye = new THREE.Vector3(),
  way = new THREE.Vector3();
// 시선이 (r0, y0)~(r1, y1)을 돌린 띠와 만나는 거리 둘. 시선이 벽과 거의 나란해도 정확한 풀이를 쓴다
function meet(r0, y0, r1, y1) {
  const dy = y1 - y0,
    dr = r1 - r0,
    p = r0 * dy + dr * (eye.y - y0),
    q = dr * way.y,
    a = (way.x ** 2 + way.z ** 2) * dy * dy - q * q,
    b = 2 * ((eye.x * way.x + eye.z * way.z) * dy * dy - p * q),
    c = (eye.x ** 2 + eye.z ** 2) * dy * dy - p * p,
    d = b * b - 4 * a * c;
  if (d < 0) return [];
  const half = -0.5 * (b + (b < 0 ? -1 : 1) * Math.sqrt(d));
  return [half / a, c / half];
}
// 거리 t의 점이 띠의 어디쯤인지(0~1)와 띠에서 벗어난 cm.
// 제곱한 식에는 원뿔의 반대쪽 짝도 답으로 나오므로, 정말 띠 위에 있는지를 꼭 다시 본다
function place(t, r0, y0, r1, y1) {
  const dy = y1 - y0,
    dr = r1 - r0,
    y = eye.y + way.y * t - y0,
    r = Math.hypot(eye.x + way.x * t, eye.z + way.z * t) - r0,
    f = (r * dr + y * dy) / (dr * dr + dy * dy || 1);
  return [f, Math.hypot(r - dr * f, y - dy * f)];
}
export function spotOn(x, y, camera, pot, U) {
  const c = pot.mesh.contour,
    [l0, l1, l2, l3] = pot.mesh.lean,
    spin = U.spin.value;
  eye.copy(camera.position);
  way
    .set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2, 0.5)
    .unproject(camera)
    .sub(eye)
    .normalize();
  const slope = 0.1 + 9 * Math.max(0, l0 - 0.007);
  const point = (i, A) => {
    const h = c.h[i],
      g = Math.min(1, h / 0.3),
      egg = 1 + g * g * (3 - 2 * g) * (l0 * Math.cos(2 * A + l1) + l2 * Math.cos(3 * A + l3));
    return [c.r[i] * egg + c.w[i] * Math.sin((c.y[i] * 6.2832) / 2.5 + A), c.y[i] + h * h * slope * Math.cos(A + l1)];
  };
  let near = Infinity,
    best = null;
  for (let i = 1; i < c.r.length; i++) {
    const long = Math.hypot(c.r[i] - c.r[i - 1], c.y[i] - c.y[i - 1]);
    if (long < 1e-6) continue;
    const loose = 1.5 / long; // 일그러짐으로 옮겨 갈 수 있는 만큼 넉넉히 고른 뒤, 그 자리의 각도로 다시 잰다
    for (let t of meet(c.r[i - 1], c.y[i - 1], c.r[i], c.y[i])) {
      if (!(t > 0 && t < near + 4)) continue;
      const [f, off] = place(t, c.r[i - 1], c.y[i - 1], c.r[i], c.y[i]);
      if (f < -loose || f > 1 + loose || off > 0.01) continue;
      let ends;
      for (let round = 0; round < 3 && t; round++) {
        const A = Math.atan2(eye.z + way.z * t, eye.x + way.x * t) - spin;
        ends = [...point(i - 1, A), ...point(i, A)];
        const both = meet(...ends).filter(v => v > 0 && place(v, ...ends)[1] < 0.01);
        t = both.sort((a, b) => Math.abs(a - t) - Math.abs(b - t))[0];
      }
      if (!t || t >= near) continue;
      const [at] = place(t, ...ends);
      if (at < -0.02 || at > 1.02) continue;
      near = t;
      const px = eye.x + way.x * t,
        pz = eye.z + way.z * t;
      best = {
        at: [px, eye.y + way.y * t, pz],
        r: Math.hypot(px, pz),
        u: (Math.atan2(pz, px) - spin) / (Math.PI * 2),
        v: (c.s[i - 1] + (c.s[i] - c.s[i - 1]) * clamp(at, 0, 1)) / U.uLen.value,
      };
    }
  }
  return best;
}

/* ---------- 유약의 색 ---------- */
export const linear = hex =>
  [1, 3, 5].map(i => (v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))(parseInt(hex.slice(i, i + 2), 16) / 255));
export const CELADON = { absorb: [0.52, 0.25, 0.34], base: [1.06, 1.08, 1.06], warm: 0.2 };
// 고른 색이 보통 두께에서 나오도록 유약이 빛을 먹는 정도를 정한다. 그래서 테두리는 얇아 밝고, 고인 곳은 짙다
export function glazeOf(hex) {
  if (!hex) return CELADON;
  const body = [0.64, 0.61, 0.55],
    c = linear(hex).map(v => clamp(v, 0.006, 0.9)),
    base = c.map((v, i) => Math.max(1, (v * 1.12) / body[i]));
  return { absorb: c.map((v, i) => clamp(-Math.log(v / (body[i] * base[i])) / 1.35, 0.03, 3)), base, warm: 0.3 };
}
