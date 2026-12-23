// 1단계: 창가의 물레와 그릇 하나. 모양 여섯 개와 두 상태를 바꿔 보고, 끌어서 돌려 본다.
import * as THREE from 'three';
import { camera, canvas, currentScale, draw, prepareLight, renderer, resize, shadeUnder, skip, small, tune } from './stage.js';
import { ROWS, SAMPLES, section, vessel } from './shape.js';
import { noisePixels } from './light.js';
import { createDust, createStudio } from './studio.js';
import { createVessel } from './vessel.js';

const still = new URLSearchParams(location.search); // 검사용: ?still 이면 해상도를 바꾸지 않는다
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)),
  mix = (a, b, t) => a + (b - a) * t,
  ease = t => t * t * (3 - 2 * t);

const file = await fetch('light/studio.bin');
if (!file.ok) throw new Error('light');
const light = new Uint16Array(await file.arrayBuffer());

const noise = new THREE.DataTexture(
  Uint16Array.from(noisePixels(256), THREE.DataUtils.toHalfFloat),
  256,
  256,
  THREE.RGBAFormat,
  THREE.HalfFloatType,
);
noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
noise.magFilter = THREE.LinearFilter;
noise.minFilter = THREE.LinearMipmapLinearFilter;
noise.generateMipmaps = true;
noise.anisotropy = 4;
noise.needsUpdate = true;
const U = Object.fromEntries(['tNoise', 'tWalls', 'tEnv', 'tIrr', 'tPot', 'tSun'].map(n => [n, { value: null }]));
Object.assign(U, {
  time: { value: 0 },
  uTop: { value: 1 },
  uRmax: { value: 1 },
  spin: { value: 0 },
  wet: { value: 1 },
  gloss: { value: 1 },
  sunVP: { value: new THREE.Matrix4() },
});
U.tNoise.value = noise;

const scene = new THREE.Scene(),
  pot = createVessel(U, small),
  studio = createStudio(U, light);
scene.matrixWorldAutoUpdate = false;

/* ---------- 흙의 움직임 ---------- */
// 높이마다 용수철이 하나씩 있다. 손길이 아래에서 위로 지나가면 그 높이부터 새 모양으로 끌려간다
const shapes = SAMPLES.map(vessel);
let chosen = 0,
  goal = shapes[0];
const now = { H: goal.H, R: goal.R.slice(), T: goal.T.slice(), W: goal.W.slice(), B: goal.B.slice(), lean: goal.lean.slice() };
const speed = { H: 0, R: new Float64Array(ROWS), T: new Float64Array(ROWS) };
let hand = 9, // 손길이 지나간 높이. 1을 넘으면 끝
  from = null,
  fired = false,
  glaze = 0, // 구워진 정도
  trim = 0,
  settled = false;

function settle(dt) {
  const moving = hand < 2.2;
  if (moving) hand += dt / 1.05;
  let motion = 0;
  const spring = (x, v, to, w, z) => {
    const a = (to - x) * w * w - 2 * z * w * v;
    v += a * dt;
    return [x + v * dt, v];
  };
  [now.H, speed.H] = spring(now.H, speed.H, moving ? mix(from.H, goal.H, ease(clamp((hand + 0.1) / 1, 0, 1))) : goal.H, 7, 0.92);
  motion += Math.abs(now.H - goal.H) + Math.abs(speed.H);
  for (let i = 0; i < ROWS; i++) {
    const h = i / (ROWS - 1),
      pass = ease(clamp((hand - h * 0.85) / 0.4, 0, 1));
    // 손길 바로 위는 조이고 아래는 부풀어, 흙이 밀려 올라가는 것처럼 보인다
    const d = (h - (hand - 0.12) / 0.85) / 0.13,
      squeeze = moving ? Math.exp(-d * d) * d * Math.min(1, h * 6) * Math.min(1, (1 - h) * 9 + 0.25) : 0;
    const to = mix(from ? from.R[i] : goal.R[i], goal.R[i], pass) * (1 - 0.07 * squeeze);
    [now.R[i], speed.R[i]] = spring(now.R[i], speed.R[i], moving ? to : goal.R[i], 11, 0.8);
    [now.T[i], speed.T[i]] = spring(
      now.T[i],
      speed.T[i],
      mix(from ? from.T[i] : goal.T[i], goal.T[i], pass) * (1 + 0.25 * Math.max(0, squeeze)),
      9,
      0.95,
    );
    const k = 1 - Math.exp(-dt * 5 * pass);
    now.W[i] += (goal.W[i] - now.W[i]) * k;
    now.B[i] += (goal.B[i] - now.B[i]) * k;
    motion += Math.abs(speed.R[i]) * 0.05 + Math.abs(now.R[i] - goal.R[i]) * 0.05;
  }
  for (let i = 0; i < 4; i++) now.lean[i] += (goal.lean[i] - now.lean[i]) * (1 - Math.exp(-dt * 3));
  const to = fired && hand > 1.75 ? 1 : 0;
  if (to > glaze) glaze = Math.min(to, glaze + dt / 2.6);
  else glaze = Math.max(to, glaze - dt / (moving ? 0.55 : 1.9));
  trim += ((glaze > 0.2 ? 1 : 0) - trim) * (1 - Math.exp(-dt * 2.2));
  const resting = !moving && motion < 0.02 && glaze === to && Math.abs(trim - to) < 0.004;
  if (resting && settled) return false;
  settled = resting;
  if (resting) trim = to;
  U.wet.value = 1 - ease(clamp(glaze * 2.4, 0, 1));
  // 색은 위에서부터 드러난다
  pot.update(now, ease(trim), (h, inside) => ease(clamp(glaze * 1.75 - (inside ? 0.35 + 0.4 * (1 - h) : 0.75 * (1 - h)), 0, 1)));
  shadeUnder(U);
  return true;
}
function choose(i) {
  chosen = i;
  goal = shapes[i];
  from = { H: now.H, R: now.R.slice(), T: now.T.slice() };
  hand = -0.12;
  settled = false;
  mark();
}
function bake(on) {
  fired = on;
  settled = false;
  mark();
}

/* ---------- 카메라 ---------- */
const DEG = Math.PI / 180;
const cam = { pitch: 11.5, toPitch: 11.5, zoom: 1, toZoom: 1, size: 0, tall: 0, px: 0, py: 0, toX: 0, toY: 0, d: 90 };
function frame(dt, snap) {
  const k = (rate, jump = snap) => (jump ? 1 : 1 - Math.exp(-dt * rate));
  const wide = camera.aspect > 1.05,
    tall = goal.H,
    broad = Math.max(...goal.R) * 2;
  // 작은 그릇에는 조금 다가가되, 크기의 차이는 남긴다
  cam.size += (mix(24, Math.max(tall, broad * 0.86), 0.55) - cam.size) * k(1.7);
  cam.tall += (tall - cam.tall) * k(1.9);
  cam.pitch += (cam.toPitch - cam.pitch) * k(7);
  cam.zoom += (cam.toZoom - cam.zoom) * k(6);
  cam.px += (cam.toX - cam.px) * k(2);
  cam.py += (cam.toY - cam.py) * k(2);
  const half = Math.tan((camera.fov / 2) * DEG),
    share = wide ? 0.56 : 0.41;
  let d = cam.size / (2 * half * share);
  if (!wide) d = Math.max(d, 22.5 / (2 * half * camera.aspect * 0.74));
  d /= cam.zoom;
  cam.d = d;
  const yaw = (23 + cam.px * 1.6 + Math.sin(U.time.value * 0.13) * 0.35) * DEG,
    pitch = (cam.pitch + cam.py * 0.8 + Math.sin(U.time.value * 0.17 + 1) * 0.2) * DEG,
    z = clamp((cam.zoom - 1) / 1.2, 0, 1),
    y = cam.tall * mix(0.47, 0.56, z);
  camera.position.set(Math.sin(yaw) * Math.cos(pitch) * d, y + Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d);
  camera.lookAt(0, y, 0);
  const w = innerWidth,
    h = innerHeight,
    cx = wide ? mix(0.415, 0.5, z) : 0.5,
    cy = mix(wide ? 0.505 : 0.405, 0.5, z);
  document.body.classList.toggle('close', cam.zoom > 1.18); // 가까이 볼 때는 글자가 비켜 준다
  camera.setViewOffset(w, h, (0.5 - cx) * w, (0.5 - cy) * h, w, h);
  camera.updateMatrixWorld();
}

/* ---------- 돌려 보기 ---------- */
let turning = 0.9,
  drag = null;
const fingers = new Map();
canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId);
  fingers.set(e.pointerId, [e.clientX, e.clientY]);
  drag = { x: e.clientX, y: e.clientY, t: e.timeStamp, v: 0, gap: 0 };
  document.body.classList.add('holding');
});
canvas.addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse') {
    cam.toX = (e.clientX / innerWidth) * 2 - 1;
    cam.toY = (e.clientY / innerHeight) * 2 - 1;
  }
  if (!drag || !fingers.has(e.pointerId)) return;
  fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (fingers.size > 1) {
    const [a, b] = [...fingers.values()],
      gap = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (drag.gap) zoom(gap / drag.gap);
    drag.gap = gap;
    drag.x = e.clientX;
    drag.y = e.clientY;
    return;
  }
  // 손끝이 그릇 표면을 잡은 것처럼, 반지름만큼 정확히 따라온다
  const dx = e.clientX - drag.x,
    cm = (2 * cam.d * Math.tan((camera.fov / 2) * DEG)) / innerHeight,
    turn = (-dx * cm) / Math.max(5, U.uRmax.value),
    dt = Math.max(4, e.timeStamp - drag.t) / 1000;
  U.spin.value += turn;
  drag.v = mix(drag.v, turn / dt, 0.35);
  cam.toPitch = clamp(cam.toPitch + (e.clientY - drag.y) * 0.16, 4, 52);
  drag.x = e.clientX;
  drag.y = e.clientY;
  drag.t = e.timeStamp;
});
const release = e => {
  fingers.delete(e.pointerId);
  if (fingers.size) {
    const [[x, y]] = fingers.values();
    drag = { x, y, t: e.timeStamp, v: 0, gap: 0 };
    return;
  }
  if (drag) turning = e.timeStamp - drag.t > 90 ? 0 : clamp(drag.v, -14, 14);
  drag = null;
  document.body.classList.remove('holding');
};
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);
const zoom = f => (cam.toZoom = clamp(cam.toZoom * f, 0.85, 3.2));
canvas.addEventListener('wheel', e => (e.preventDefault(), zoom(Math.exp(-clamp(e.deltaY, -80, 80) * 0.0035))), { passive: false });
canvas.addEventListener('dblclick', () => (cam.toZoom = cam.toZoom > 1.3 ? 1 : 2));
canvas.addEventListener('keydown', e => {
  const act = { ArrowLeft: () => (turning = 2), ArrowRight: () => (turning = -2), ArrowUp: () => (cam.toPitch = clamp(cam.toPitch + 6, 4, 52)), ArrowDown: () => (cam.toPitch = clamp(cam.toPitch - 6, 4, 52)), '+': () => zoom(1.2), '=': () => zoom(1.2), '-': () => zoom(1 / 1.2) }[e.key]; // prettier-ignore
  if (act) {
    act();
    e.preventDefault();
  }
});

/* ---------- 단추 ---------- */
const list = document.getElementById('shapes'),
  states = [...document.querySelectorAll('#state button')];
SAMPLES.forEach((s, i) => {
  const b = document.createElement('button'),
    c = section(shapes[i]),
    pts = [];
  for (let k = 0; k < 160; k += 3) pts.push([c.r[k], c.y[k]]);
  const line = [...pts, ...pts.toReversed().map(([r, y]) => [-r, y])]
    .map(([r, y]) => `${(r + 13).toFixed(1)},${(27.5 - y).toFixed(1)}`)
    .join(' ');
  b.type = 'button';
  b.setAttribute('aria-label', s.name);
  b.innerHTML = `<svg viewBox="0 0 26 28.5" aria-hidden="true"><polygon points="${line}"/></svg>`;
  b.onclick = () => choose(i);
  list.append(b);
});
states.forEach((b, i) => (b.onclick = () => bake(i === 1)));
function mark() {
  [...list.children].forEach((b, i) => b.setAttribute('aria-pressed', i === chosen));
  states.forEach((b, i) => b.setAttribute('aria-pressed', (i === 1) === fired));
}

/* ---------- 진행 ---------- */
function resized() {
  resize();
  frame(0, true);
}
// 주소로 처음 모양과 상태를 고를 수 있다: ?shape=3&fired
if (still.has('shape')) {
  chosen = clamp(still.get('shape') | 0, 0, 5);
  goal = shapes[chosen];
  Object.assign(now, { H: goal.H, R: goal.R.slice(), T: goal.T.slice(), W: goal.W.slice(), B: goal.B.slice(), lean: goal.lean.slice() });
}
if (still.has('fired')) [fired, glaze, trim, turning] = [true, 1, 1, 0];
mark();
scene.add(studio.mesh);
scene.updateMatrixWorld();
pot.update(now, trim, () => glaze);
U.tPot.value = noise;
addEventListener('resize', resized);
resized();
prepareLight(U, scene, studio.mesh);
const dust = createDust(U, small ? 60 : 110);
scene.add(pot.mesh, studio.first, dust);
settle(0);

let last = 0;
function tick(t) {
  requestAnimationFrame(tick);
  const ms = t - last;
  last = t;
  if (ms > 400 || document.hidden) return;
  if (!still.has('still')) tune(ms);
  step(ms / 1000);
}
function step(sec) {
  U.time.value += sec;
  // 큰 간격은 잘게 나눠 용수철이 튀지 않게 한다
  const n = Math.max(1, Math.ceil(sec / 0.017));
  let left = n;
  while (left--) settle(sec / n);
  if (!drag) {
    const busy = hand < 1.5,
      rest = fired && !busy && glaze > 0.3 ? 0 : busy ? 4.6 : 0.9;
    turning += (rest - turning) * (1 - Math.exp(-sec * (busy ? 2.2 : fired ? 1.5 : 0.9)));
    U.spin.value += turning * sec;
  }
  frame(sec);
  dust.material.uniforms.dot_.value = (canvas.height * currentScale()) / (2 * Math.tan((camera.fov / 2) * DEG));
  // 가까이 다가갈수록 초점을 그릇 한가운데에서 앞면으로 옮긴다
  draw(U, scene, cam.d - U.uRmax.value * 0.72 * clamp((cam.zoom - 1) / 0.8, 0, 1));
}
renderer.setRenderTarget(null);
step(0.001);
renderer.getContext().finish?.();
requestAnimationFrame(t => {
  last = t;
  canvas.classList.add('ready');
  window.settled?.();
  requestAnimationFrame(tick);
});
canvas.addEventListener('webglcontextlost', e => (e.preventDefault(), window.trouble?.('그래픽 연결이 끊겼습니다.', true)));
canvas.addEventListener('webglcontextrestored', () => location.reload());
window.app = {
  skip,
  pot,
  studio,
  U,
  cam,
  now,
  shapes,
  renderer,
  choose,
  bake,
  step,
  scale: currentScale,
  state: () => ({ chosen, fired, glaze, hand, settled, turning }),
  camera,
};
