// 그릇 표면에 그리는 그림. 화면이 아니라 표면을 편 종이(가로: 둘레, 세로: 단면을 따라 잰 길이)에 그려서 그릇과 함께 돈다.
import * as THREE from 'three';

const MOST = 256; // 한 번에 그리는 선분 수
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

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
    size = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3);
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
    vertexShader: `in vec4 line; in vec3 size; out vec2 vP; flat out float vL,vR; void main(){ vec2 a=line.xy*size.xy, b=line.zw*size.xy, d=b-a; float l=length(d); d=l>1e-5?d/l:vec2(1.,0.); float r=size.z+.05; vP=vec2(mix(-r,l+r,position.x),position.y*r); vL=l; vR=size.z; vec2 p=(a+d*vP.x+vec2(-d.y,d.x)*vP.y)/size.xy; gl_Position=vec4(p*2.-1.,0.,1.); }`,
    fragmentShader: `precision highp float; in vec2 vP; flat in float vL,vR; uniform vec3 ink; out vec4 o; void main(){ float d=length(vP-vec2(clamp(vP.x,0.,vL),0.)); float a=smoothstep(vR+.03,vR-.05,d); o=vec4(ink*a,a); }`,
  });
  const mesh = new THREE.Mesh(g, material),
    scene = new THREE.Scene().add(mesh),
    flat = new THREE.Camera();
  mesh.frustumCulled = false;

  const strokes = []; // { ink, size, erase, parts: [[u0, v0, u1, v1, 둘레 cm]] }
  let now = null;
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
    for (const [u0, v0, u1, v1, around] of parts) {
      const wide = (stroke.size + 0.1) / around,
        base = Math.floor(u0);
      // 이음매를 넘는 선은 반대쪽에도 그린다
      for (const o of [-1, 0, 1]) {
        const a = u0 - base + o,
          b = u1 - base + o;
        if (Math.max(a, b) + wide < 0 || Math.min(a, b) - wide > 1) continue;
        line.setXYZW(n, a, v0, b, v1);
        size.setXYZ(n, around, U.uLen.value, stroke.size);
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
    // 빈 장면을 한 번 그려야 멀리서 쓰는 축소본까지 비워진다
    g.instanceCount = 0;
    renderer.render(scene, flat);
    renderer.setRenderTarget(null);
  }
  wipe();
  return {
    strokes,
    begin(ink, size, erase) {
      now = { ink, size, erase, parts: [], last: null };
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
      put(now, [part]);
    },
    end(cancel) {
      if (!now) return;
      const done = now;
      now = null;
      if (done.parts.length) strokes.push(done);
      if (cancel) this.undo();
    },
    undo() {
      if (!strokes.pop()) return;
      wipe();
      for (const s of strokes) put(s, s.parts);
    },
    clear() {
      strokes.length = 0;
      now = null;
      wipe();
    },
  };
}

// 화면의 점 → 그릇 표면의 자리. 보이는 격자가 아니라 같은 단면 값으로 계산한다
const eye = new THREE.Vector3(),
  way = new THREE.Vector3();
export function spotOn(x, y, camera, pot, U) {
  const c = pot.mesh.contour,
    [l0, l1, l2, l3] = pot.mesh.lean;
  eye.copy(camera.position);
  way
    .set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2, 0.5)
    .unproject(camera)
    .sub(eye)
    .normalize();
  const n = c.r.length;
  let best = null,
    A = Math.atan2(eye.z, eye.x) - U.spin.value;
  // 일그러진 만큼은 맞은 자리의 각도로 다시 계산해 맞춘다
  for (let round = 0; round < 3; round++) {
    let near = Infinity;
    const ovalAt = l0 * Math.cos(2 * A + l1) + l2 * Math.cos(3 * A + l3),
      tilt = (0.1 + 9 * Math.max(0, l0 - 0.007)) * Math.cos(A + l1),
      K = 6.2832 / 2.5;
    const point = i => {
      const h = c.h[i],
        grow = clamp(h / 0.3, 0, 1);
      return [c.r[i] * (1 + grow * grow * (3 - 2 * grow) * ovalAt) + c.w[i] * Math.sin(c.y[i] * K + A), c.y[i] + h * h * tilt];
    };
    let [r0, y0] = point(0);
    best = null;
    for (let i = 1; i < n; i++) {
      const [r1, y1] = point(i),
        dy = y1 - y0,
        dr = r1 - r0;
      // 원뿔 띠와 만나는 자리: |xz|·dy = r0·dy + dr·(y - y0)
      const p = r0 * dy + dr * (eye.y - y0),
        q = dr * way.y,
        a = (way.x ** 2 + way.z ** 2) * dy * dy - q * q,
        b = 2 * ((eye.x * way.x + eye.z * way.z) * dy * dy - p * q),
        d = b * b - 4 * a * ((eye.x ** 2 + eye.z ** 2) * dy * dy - p * p);
      if (d >= 0 && Math.abs(a) > 1e-12)
        for (const sign of [-1, 1]) {
          const t = (-b + sign * Math.sqrt(d)) / (2 * a);
          if (t <= 0 || t >= near) continue;
          const px = eye.x + way.x * t,
            py = eye.y + way.y * t,
            pz = eye.z + way.z * t,
            f = Math.abs(dy) > Math.abs(dr) ? (py - y0) / dy : (Math.hypot(px, pz) - r0) / dr;
          if (f < -1e-4 || f > 1.0001) continue;
          near = t;
          best = { at: [px, py, pz], v: (c.s[i - 1] + (c.s[i] - c.s[i - 1]) * f) / U.uLen.value, r: Math.hypot(px, pz) };
        }
      [r0, y0] = [r1, y1];
    }
    if (!best) return null;
    A = Math.atan2(best.at[2], best.at[0]) - U.spin.value;
  }
  best.u = A / (Math.PI * 2);
  return best;
}

/* ---------- 유약의 색 ---------- */
export const linear = hex =>
  [1, 3, 5].map(i => (v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))(parseInt(hex.slice(i, i + 2), 16) / 255));
export const CELADON = { absorb: [0.5, 0.295, 0.365], base: [1, 1, 1], warm: 1 };
// 고른 색이 보통 두께에서 나오도록 유약이 빛을 먹는 정도를 정한다. 그래서 테두리는 얇아 밝고, 고인 곳은 짙다
export function glazeOf(hex) {
  if (!hex) return CELADON;
  const body = [0.64, 0.61, 0.55],
    c = linear(hex).map(v => clamp(v, 0.006, 0.9)),
    base = c.map((v, i) => Math.max(1, (v * 1.12) / body[i]));
  return { absorb: c.map((v, i) => clamp(-Math.log(v / (body[i] * base[i])) / 1.35, 0.03, 3)), base, warm: 0.3 };
}
