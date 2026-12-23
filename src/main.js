// 흐름과 움직임: 시작 → 빚기(목소리, 손) → 손질 → 굽기. 카메라와 흙은 언제나 이어져 움직인다.
import * as THREE from 'three';
import {
  camera,
  canvas,
  currentScale,
  draw,
  prepareLight,
  renderer,
  resize,
  resizeTo,
  shadeUnder,
  skip,
  small,
  tone,
  tune,
} from './stage.js';
import { createHands } from './hands.js';
import { createTake, openMic, SHORTEST, voiceOf } from './listen.js';
import { floorOf, rising, ROWS, SAMPLES, vessel } from './shape.js';
import { noisePixels } from './light.js';
import { createDust, createStudio, TABLE } from './studio.js';
import { createVessel } from './vessel.js';
import { createPalette } from './palette.js';
import { createPaint, spotOn } from './paint.js';
import { GLAZES, glazeFrom } from './glazes.js';
import { createBowls } from './bowls.js';
import { createKiln } from './kiln.js';
import { createRing } from './ring.js';
import { createSound } from './sound.js';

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
  uBell: { value: 1000 },
  heat: { value: 0 },
});
U.tNoise.value = noise;

const scene = new THREE.Scene(),
  pot = createVessel(U, small),
  studio = createStudio(U, light);
scene.matrixWorldAutoUpdate = false;
const paint = createPaint(U, renderer),
  bowls = createBowls(U, GLAZES),
  oven = createKiln(U),
  ring = createRing(),
  sound = createSound(ring);

/* ---------- 흙의 움직임 ---------- */
// 높이마다 용수철이 하나씩 있다. 손길이 아래에서 위로 지나가면 그 높이부터 새 모양으로 끌려간다
const shapes = SAMPLES.map(vessel),
  lump = rising(0);
let goal = lump;
const copy = g => ({
  H: g.H,
  R: g.R.slice(),
  T: g.T.slice(),
  W: g.W.slice(),
  B: g.B.slice(),
  G: g.G.slice(),
  lean: g.lean.slice(),
  floor: floorOf(g),
});
const now = copy(goal);
const speed = { H: 0, R: new Float64Array(ROWS), T: new Float64Array(ROWS) };
let hand = 9, // 손길이 지나간 높이. 1을 넘으면 끝
  from = null,
  fired = false,
  glaze = 0, // 구워진 정도
  trim = 0,
  dry = 0, // 흙이 마른 정도. 유약은 마른 흙에 입힌다
  settled = false,
  breathing = 0,
  pulse = 0;

// 빚는 중에는 소리와 손이 정한 모양을 바로 따라간다. 용수철보다 빨라 늦게 느껴지지 않는다
function follow(dt) {
  const k = 1 - Math.exp(-dt * 26),
    slow = 1 - Math.exp(-dt * 14);
  const to = goal;
  now.H += (to.H - now.H) * k;
  now.floor += (floorOf(to) - now.floor) * k;
  for (let i = 0; i < ROWS; i++) {
    now.R[i] += (to.R[i] - now.R[i]) * k;
    now.T[i] += (to.T[i] - now.T[i]) * slow;
    now.W[i] += (to.W[i] - now.W[i]) * slow;
    now.B[i] += (to.B[i] - now.B[i]) * slow;
    speed.R[i] = speed.T[i] = 0;
  }
  for (let i = 0; i < now.G.length; i++) now.G[i] += (to.G[i] - now.G[i]) * slow;
  speed.H = 0;
  for (let i = 0; i < 4; i++) now.lean[i] += (to.lean[i] - now.lean[i]) * (1 - Math.exp(-dt * 3));
  glaze = Math.max(0, glaze - dt / 0.55);
  dry = Math.max(0, dry - dt / 0.55);
  trim += (0 - trim) * (1 - Math.exp(-dt * 4));
  settled = false;
}
function show() {
  U.wet.value = 1 - ease(clamp(Math.max(dry, glaze * 2.4), 0, 1));
  U.seed.value = (goal.seed % 997) / 97;
  // 듣고 있을 때는 숨 쉬듯 조금 부풀고, 소리가 들리는 순간 맨 위부터 떨린다
  let seen = now;
  if (breathing > 0.001 || pulse > 0.001) {
    const swell = breathing * 0.011 * Math.sin(U.time.value * 2.3);
    seen = { ...now, H: now.H * (1 - swell * 0.7), R: now.R.map((r, i) => r * (1 + swell + 0.05 * pulse * (i / (ROWS - 1)) ** 5)) };
  }
  // 색은 위에서부터 드러난다
  pot.update(seen, ease(trim), (h, inside) =>
    Math.max(
      0.41 * ease(clamp(dry * 1.6 - 0.6 * (1 - h), 0, 1)),
      ease(clamp(glaze * 1.75 - (inside ? 0.35 + 0.4 * (1 - h) : 0.75 * (1 - h)), 0, 1)),
    ),
  );
  shadeUnder(U);
}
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
  const cut = 1 - Math.exp(-dt * 4);
  for (let i = 0; i < now.G.length; i++) now.G[i] += (goal.G[i] - now.G[i]) * cut;
  now.floor +=
    (mix(from ? from.floor : floorOf(goal), floorOf(goal), ease(clamp(hand / 1.2, 0, 1))) - now.floor) * (1 - Math.exp(-dt * 12));
  for (let i = 0; i < 4; i++) now.lean[i] += (goal.lean[i] - now.lean[i]) * (1 - Math.exp(-dt * 3));
  const to = fired && hand > 1.75 ? 1 : 0;
  if (to > glaze) glaze = Math.min(to, glaze + dt / (kiln ? 1.1 : 2.6));
  else glaze = Math.max(to, glaze - dt / (moving ? 0.55 : 1.9));
  const parched = fired || phase === 'glaze' || phase === 'kiln' ? 1 : 0;
  dry = parched > dry ? Math.min(1, dry + dt / 1.7) : Math.max(parched, dry - dt / 0.6);
  trim += ((dry > 0.2 ? 1 : 0) - trim) * (1 - Math.exp(-dt * 2.2));
  const resting = !moving && motion < 0.02 && glaze === to && dry === parched && Math.abs(trim - parched) < 0.004;
  if (resting && settled) return false;
  settled = resting;
  if (resting) trim = parched;
  return true;
}
// 손길이 한 번 지나가며 다른 모양이 된다
function become(shape) {
  goal = shape;
  from = copy(now);
  hand = -0.12;
  settled = false;
}

/* ---------- 카메라 ---------- */
const DEG = Math.PI / 180;
const cam = {
  pitch: 11.5,
  toPitch: 11.5,
  zoom: 1,
  toZoom: 1,
  size: 0,
  tall: 0,
  px: 0,
  py: 0,
  toX: 0,
  toY: 0,
  room: 0,
  side: 0,
  gx: 0,
  gy: 0,
  gz: 1,
  d: 90,
}; // gx, gy, gz: 유약을 고를 때 비켜 주는 정도
function frame(dt, snap) {
  const k = (rate, jump = snap) => (jump ? 1 : 1 - Math.exp(-dt * rate));
  const wide = camera.aspect > 1.05,
    making = phase === 'listen' || phase === 'hands',
    tall = phase === 'start' ? 19 : making ? Math.max(12, goal.H + 1.6) : goal.H,
    broad = Math.max(...goal.R) * 2;
  // 작은 그릇에는 조금 다가가되, 크기의 차이는 남긴다
  cam.size += (mix(phase === 'start' ? 24 : 21.5, Math.max(tall, broad * 0.86), 0.58) - cam.size) * k(1.7);
  cam.tall += ((phase === 'start' ? 15 : tall) - cam.tall) * k(1.9);
  cam.pitch += (cam.toPitch - cam.pitch) * k(drag ? 7 : 2.2);
  cam.zoom += (cam.toZoom - cam.zoom) * k(6);
  cam.px += (cam.toX - cam.px) * k(2);
  cam.py += (cam.toY - cam.py) * k(2);
  const half = Math.tan((camera.fov / 2) * DEG),
    share = wide ? 0.56 : 0.41;
  let d = cam.size / (2 * half * (share - cam.room * (wide ? 0.02 : 0.05)));
  if (!wide) d = Math.max(d, 22.5 / (2 * half * camera.aspect * 0.74));
  d *= mix(1, (wide ? 1.14 : 1.2) * cam.gz, cam.side); // 유약 사발이 놓일 자리만큼 물러난다
  d /= cam.zoom;
  cam.d = d;
  const yaw = (23 + cam.px * 1.6 + Math.sin(U.time.value * 0.13) * 0.35) * DEG,
    pitch = (cam.pitch + cam.py * 0.8 + Math.sin(U.time.value * 0.17 + 1) * 0.2) * DEG,
    z = clamp((cam.zoom - 1) / 1.2, 0, 1) * (1 - cam.room),
    y = cam.tall * mix(0.47, 0.56, z);
  camera.position.set(Math.sin(yaw) * Math.cos(pitch) * d, y + Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d);
  camera.lookAt(0, y, 0);
  cam.side += ((phase === 'glaze' ? 1 : 0) - cam.side) * k(1.8);
  cam.room += ((phase === 'deco' ? 1 : 0) - cam.room) * k(2.5); // 꾸미기 메뉴만큼 자리를 비켜 준다
  const w = innerWidth,
    h = innerHeight,
    cx = (wide ? mix(mix(0.415, 0.33, cam.side), phase === 'kiln' ? 0.44 : 0.5, z) : 0.5) + cam.gx * cam.side,
    short = clamp((camera.aspect - 0.46) / 0.1, 0, 1),
    cy = mix(wide ? 0.505 - 0.04 * cam.side : 0.405 - 0.055 * cam.room - (0.06 + 0.05 * short) * cam.side, 0.5, z) + cam.gy * cam.side;
  document.body.classList.toggle('close', cam.zoom > 1.18 && phase !== 'deco' && phase !== 'kiln'); // 가까이 볼 때는 글자가 비켜 준다
  camera.setViewOffset(w, h, (0.5 - cx) * w, (0.5 - cy) * h, w, h);
  camera.updateMatrixWorld();
}

/* ---------- 사진 ---------- */
// 글자 없이, 지금 보이는 면을 세로 4:5의 한가운데에 담는다
function takePhoto() {
  const [w, h] = small ? [1080, 1350] : [1440, 1800],
    out = document.createElement('canvas'),
    half = Math.tan((camera.fov / 2) * DEG),
    broad = Math.max(...now.R) * 2;
  [out.width, out.height] = [w, h];
  const was = camera.position.clone(),
    d = Math.max(cam.size / (2 * half * 0.52), (broad * 1.5) / (2 * half * (w / h))),
    y = now.H * 0.47;
  resizeTo(w, h);
  camera.position.set(was.x, was.y - cam.tall * 0.47, was.z).setLength(d);
  camera.position.y += y;
  camera.lookAt(0, y, 0);
  camera.setViewOffset(w, h, 0, 0.02 * h, w, h);
  camera.updateMatrixWorld();
  dust.material.uniforms.dot_.value = h / (2 * half);
  draw(U, scene, d);
  out.getContext('2d').drawImage(canvas, 0, 0);
  resizeTo();
  step(0.001);
  return out;
}
async function savePhoto() {
  const button = document.getElementById('photo');
  if (button.disabled) return;
  button.disabled = true;
  try {
    const blob = await new Promise((done, fail) =>
        takePhoto().toBlob(b => (b ? done(b) : fail(Error('사진을 만들지 못함'))), 'image/jpeg', 0.94),
      ),
      t = new Date(),
      two = v => String(v).padStart(2, '0'),
      name = `목소리로 빚은 그릇 ${t.getFullYear()}${two(t.getMonth() + 1)}${two(t.getDate())}-${two(t.getHours())}${two(t.getMinutes())}${two(t.getSeconds())}.jpg`,
      file = new File([blob], name, { type: 'image/jpeg' });
    // 휴대폰에서는 공유 창에서 사진첩에 저장하거나 바로 보낼 수 있다
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try {
        return await navigator.share({ files: [file] });
      } catch (e) {
        if (e.name === 'AbortError') return; // 스스로 닫았다
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
    button.textContent = '저장했어요';
  } catch {
    button.textContent = '저장하지 못했어요';
  } finally {
    button.disabled = false;
    setTimeout(() => (button.textContent = '사진 저장'), 2200);
  }
}

/* ---------- 돌려 보기 ---------- */
let turning = 0.9,
  drag = null,
  touch = null, // 누른 자리. 그대로 떼면 치고, 세로로 움직이면 훑는다
  stroke = null; // 그리는 중이면 붓의 마지막 자리
const fingers = new Map();
// 화면의 점 → 그릇이 선 자리에서 잰 cm
const onClay = e => [e.clientX, e.clientY].map(v => (v * 2 * cam.d * Math.tan((camera.fov / 2) * DEG)) / innerHeight);
canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId);
  if (phase === 'listen') return finish(); // 화면을 누르면 끝난다
  if (phase === 'hands') return hands.down(...onClay(e));
  fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (stroke) {
    // 두 번째 손가락이 닿으면 그리던 것을 물리고 확대로 바꾼다
    paint.end(true);
    stroke = null;
  } else if (deco.drawing && phase === 'deco' && fingers.size === 1) {
    const spot = spotOn(e.clientX, e.clientY, camera, pot, U);
    if (spot) {
      turning = 0;
      stroke = [e.clientX, e.clientY];
      document.getElementById('brushes').shut(); // 그리기 시작하면 도구가 돌아온다
      paint.begin(deco.ink, deco.size, deco.rub);
      paint.move(spot);
      return;
    }
  }
  if (phase === 'kiln') return;
  touch = fingers.size === 1 ? { x: e.clientX, y: e.clientY, t: e.timeStamp, h: heightAt(e), mode: '', moved: 0 } : null;
  ring.rest(true);
  drag = { x: e.clientX, y: e.clientY, t: e.timeStamp, v: 0, gap: 0 };
  document.body.classList.add('holding');
});
canvas.addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse') {
    cam.toX = (e.clientX / innerWidth) * 2 - 1;
    cam.toY = (e.clientY / innerHeight) * 2 - 1;
  }
  if (stroke && fingers.has(e.pointerId)) {
    for (const p of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
      const [x, y] = stroke,
        way = Math.hypot(p.clientX - x, p.clientY - y),
        n = Math.ceil(way / 5);
      if (way > 0.5) sound.brush(clamp(way / 24, 0, 1));
      for (let i = 1; i <= n; i++) paint.move(spotOn(mix(x, p.clientX, i / n), mix(y, p.clientY, i / n), camera, pot, U));
      stroke = [p.clientX, p.clientY];
    }
    return;
  }
  if (phase === 'hands' && !drag) return hands.move(...onClay(e), e.timeStamp / 1000);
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
  if (touch && !touch.mode) {
    const x = e.clientX - touch.x,
      y = e.clientY - touch.y;
    if (Math.hypot(x, y) < 7) return;
    touch.mode = phase === 'fired' && touch.h !== null && Math.abs(y) > Math.abs(x) ? 'rub' : 'turn';
    if (touch.mode === 'rub') turning = 0;
  }
  if (touch?.mode === 'rub') return rubAt(e);
  // 손끝이 그릇 표면을 잡은 것처럼, 반지름만큼 정확히 따라온다
  const dx = e.clientX - drag.x,
    cm = (2 * cam.d * Math.tan((camera.fov / 2) * DEG)) / innerHeight,
    turn = (-dx * cm) / Math.max(5, U.uRmax.value),
    dt = Math.max(4, e.timeStamp - drag.t) / 1000;
  U.spin.value += turn;
  drag.v = mix(drag.v, turn / dt, 0.35);
  if (phase !== 'glaze') cam.toPitch = clamp(cam.toPitch + (e.clientY - drag.y) * 0.16, 4, 52); // 유약을 고를 때는 돌리기만 한다
  drag.x = e.clientX;
  drag.y = e.clientY;
  drag.t = e.timeStamp;
});
const release = e => {
  if (phase === 'hands') hands.up();
  fingers.delete(e.pointerId);
  if (stroke) {
    paint.end();
    stroke = null;
    return;
  }
  if (touch?.mode === 'rub') ring.rest(true);
  if (touch && !touch.mode && e.type === 'pointerup' && e.timeStamp - touch.t < 450 && touch.h !== null) strike(touch.h, touch.u);
  const rubbed = touch?.mode === 'rub';
  touch = null;
  if (fingers.size) {
    const [[x, y]] = fingers.values();
    drag = { x, y, t: e.timeStamp, v: 0, gap: 0 };
    return;
  }
  if (drag && !rubbed) turning = e.timeStamp - drag.t > 90 ? 0 : clamp(drag.v, -14, 14);
  drag = null;
  document.body.classList.remove('holding');
};
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);
// 꾸미는 동안에는 그릇이 메뉴를 덮지 않을 만큼만 다가간다
const most = () => (phase !== 'deco' ? 3.2 : innerWidth / innerHeight > 1.05 ? 1.35 : 1.9);
const zoom = f => phase !== 'glaze' && (cam.toZoom = clamp(cam.toZoom * f, 0.85, most()));
canvas.addEventListener('wheel', e => (e.preventDefault(), zoom(Math.exp(-clamp(e.deltaY, -80, 80) * 0.0035))), { passive: false });
canvas.addEventListener(
  'dblclick',
  e =>
    phase !== 'hands' &&
    phase !== 'kiln' &&
    phase !== 'glaze' &&
    (phase === 'deco' || heightAt(e) === null) && // 그릇을 거푸 치는 것과 헷갈리지 않게 바깥에서만
    phase !== 'listen' &&
    !(phase === 'deco' && deco.drawing) &&
    (cam.toZoom = cam.toZoom > 1.3 ? 1 : Math.min(2, most())),
);
canvas.addEventListener('keydown', e => {
  if (phase === 'hands') return;
  if ((e.key === 'Enter' || e.key === ' ') && ['fired', 'done', 'glaze'].includes(phase)) {
    e.preventDefault();
    if (!e.repeat) strike(0.08 + 0.12 * (climb++ % 8));
    return;
  }
  const act = { ArrowLeft: () => (turning = 2), ArrowRight: () => (turning = -2), ArrowUp: () => phase !== 'glaze' && (cam.toPitch = clamp(cam.toPitch + 6, 4, 52)), ArrowDown: () => phase !== 'glaze' && (cam.toPitch = clamp(cam.toPitch - 6, 4, 52)), '+': () => zoom(1.2), '=': () => zoom(1.2), '-': () => zoom(1 / 1.2) }[e.key]; // prettier-ignore
  if (act) {
    act();
    e.preventDefault();
  }
});

/* ---------- 치기와 훑기 ---------- */
// 누른 자리의 높이 0~1. 그릇 밖이면 null
function heightAt(e) {
  const spot = ['fired', 'done', 'glaze'].includes(phase) && spotOn(e.clientX, e.clientY, camera, pot, U);
  if (!spot) return null;
  const { s, h } = pot.mesh.contour,
    at = spot.v * U.uLen.value;
  let i = 1;
  while (i < s.length - 1 && s[i] < at) i++;
  if (touch) touch.u = spot.u;
  return mix(h[i - 1], h[i], clamp((at - s[i - 1]) / (s[i] - s[i - 1] || 1), 0, 1));
}
let climb = 0; // 키보드로 칠 때 차례로 오르는 높이
function strike(h, u = 0) {
  ring.strike(now.tune ? now : goal, h, fired);
  if (!fired) return;
  U.touch.value.set(u, h, 1, U.touch.value.w);
  offer('knock', false);
}
function rubAt(e) {
  const h = heightAt(e),
    dt = Math.max(4, e.timeStamp - drag.t) / 1000,
    fast = Math.hypot(e.clientX - drag.x, e.clientY - drag.y) / dt;
  [drag.x, drag.y, drag.t] = [e.clientX, e.clientY, e.timeStamp];
  touch.moved = performance.now();
  if (h === null) return ring.rest();
  const loud = goal.G[Math.round(h * (goal.G.length - 1))];
  ring.rub(goal, h, loud, clamp(fast / 260, 0.25, 1));
  U.touch.value.y = h;
  touch.pace = 0.5 + 0.5 * loud;
  offer('knock', false);
}
function hum(dt) {
  const t = U.touch.value,
    still_ = touch?.mode !== 'rub' || performance.now() - touch.moved > 90;
  if (still_ && touch?.mode === 'rub') ring.rest();
  t.z = Math.max(t.z * Math.exp(-dt * 2.4), still_ ? 0 : 0.35 * touch.pace);
  t.w += ((still_ ? 0 : touch.pace) - t.w) * (1 - Math.exp(-dt * (still_ ? 4 : 12)));
  if (t.z < 0.002) t.z = 0;
  if (t.w < 0.005) t.w = 0;
}

/* ---------- 꾸미기 ---------- */
const deco = { drawing: false, ink: [0, 0, 0], size: 0.24, rub: false, glaze: null };
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const press = (list, on) => list.forEach(b => b.setAttribute('aria-pressed', b === on));
// 색 사발 한 줄. 맨 끝은 아무 색이나 고르는 자리
function wells(box, colors, pick, first = 0) {
  const all = colors.map(([name, color, value = color]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', name);
    b.innerHTML = '<i></i>';
    b.style.setProperty('--c', color);
    b.onclick = () => (press(all, b), pick(value));
    box.append(b);
    return b;
  });
  const mine = document.createElement('button'),
    side = box.parentElement;
  mine.type = 'button';
  mine.className = 'mine';
  mine.innerHTML = '<i></i>';
  mine.setAttribute('aria-label', '직접 고르기');
  const palette = createPalette(hex => {
    mine.style.setProperty('--c', hex);
    mine.classList.add('set');
    press(all, mine);
    pick(hex);
  });
  const open = on => {
    side.classList.toggle('picking', on);
    palette.box.inert = !on;
    const tools = side.querySelector('.rest');
    if (tools) tools.inert = on;
    mine.setAttribute('aria-expanded', on);
  };
  side.shut = () => open(false);
  mine.onclick = () => {
    const on = !side.classList.contains('picking');
    open(on);
    if (on) palette.send();
  };
  for (const b of all) b.addEventListener('click', () => open(false));
  open(false);
  box.append(mine);
  box.after(palette.box);
  all.push(mine);
  all[first].onclick();
  return (i = first) => all[i].onclick();
}
const plain = wells(document.querySelector('#glazes .wells'), [...GLAZES.map(g => [g.name, g.chip, g]), ['청화', '#2a4a96']], v => (deco.glaze = v.name ? v : glazeFrom(v)), 1); // prettier-ignore
const tips = [...document.querySelectorAll('.tip')],
  rub = document.getElementById('rub');
const rubbing = on => {
  deco.rub = on;
  rub.setAttribute('aria-pressed', on);
};
wells(document.querySelector('#brushes .wells'), [['먹', '#1d1a1c'], ['청화', '#23408e'], ['진사', '#a02c24'], ['녹', '#3f6b3a'], ['노랑', '#d6a23a'], ['흰색', '#f2efe6']], v => {
  deco.ink = rgb(v);
  rubbing(false);
}); // prettier-ignore
tips.forEach((b, i) => (b.onclick = () => (press(tips, b), (deco.size = [0.09, 0.24, 0.6][i]))));
rub.onclick = () => rubbing(!deco.rub);
document.getElementById('undo').onclick = () => paint.undo();
document.getElementById('clear').onclick = () => (paint.clear(), rubbing(false));
const tabs = [...document.querySelectorAll('.tabs button')];
tabs.forEach((b, i) => {
  b.onclick = () => {
    press(tabs, b);
    deco.drawing = i === 1;
    ['glazes', 'brushes'].forEach((id, k) => {
      const box = document.getElementById(id);
      box.classList.toggle('away', i !== k);
      box.inert = i !== k;
    });
    document.body.classList.toggle('drawing', deco.drawing);
  };
});
const goalOf = new THREE.Vector4();
// 색은 붓지 않고 스며들듯 바뀐다. 처음 흙덩이로 돌아가면 그림과 색도 처음으로
function tint(dt) {
  const k = 1 - Math.exp(-dt * 5),
    to = deco.glaze;
  U.absorb.value.lerp({ x: to.absorb[0], y: to.absorb[1], z: to.absorb[2] }, k);
  U.base.value.lerp({ x: to.base[0], y: to.base[1], z: to.base[2] }, k);
  U.warm.value += (to.warm - U.warm.value) * k;
  const s = U.special.value;
  s.lerp(goalOf.fromArray(to.special), k);
  if (phase === 'start' && glaze === 0 && dry === 0 && (paint.strokes.length || to !== GLAZES[1] || U.coat.value.x || U.coat.value.y)) {
    U.coat.value.set(0, 0, 0, 0);
    paint.clear();
    plain();
  }
}

/* ---------- 유약 붓기 ---------- */
const names = document.getElementById('bowls'),
  tags = GLAZES.map((g, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = g.name;
    b.setAttribute('aria-pressed', false);
    b.onclick = () => dip(i);
    names.append(b);
    return b;
  });
// 카메라에서 본 오른쪽과 앞쪽으로 잰 자리(cm)
const YAW = 23 * DEG,
  onTable = (right, front) =>
    new THREE.Vector3(Math.cos(YAW) * right + Math.sin(YAW) * front, TABLE, -Math.sin(YAW) * right + Math.cos(YAW) * front);
const HOMES = {
  wide: [[21.5, -33], [33, -35], [44.5, -33], [27, -13.5], [39, -13]],
  tall: [[-10.6, 25], [0.2, 23.5], [10.8, 25.5], [-5.6, 37.5], [5.4, 38]],
}; // prettier-ignore
// 창과 그릇의 크기에 맞춰 그릇, 사발, 글의 자리를 함께 정한다. 다 옮겨 간 뒤의 카메라로 미리 재므로 서로 겹치지 않는다
function lay() {
  const wide = camera.aspect > 1.05,
    homes = HOMES[wide ? 'wide' : 'tall'],
    words = document.querySelector('[data-for="glaze"]'),
    was = { ...cam },
    now_ = phase;
  homes.forEach(([r, f], i) => bowls.place(i, onTable(r, f), wide ? onTable(r + 46, f - 4) : onTable(r * 1.3, f + 44)));
  words.style.transform = '';
  const text = words.getBoundingClientRect(),
    p = new THREE.Vector3(),
    spot = (x, y, z) => (p.set(x, y, z).project(camera), [((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight]);
  Object.assign(cam, { gx: 0, gy: 0, gz: 1, side: 1, toPitch: wide ? 20 : 21, toZoom: 1, toX: 0, toY: 0 });
  phase = 'glaze';
  let top;
  for (let n = 0; n < 7; n++) {
    frame(0, true);
    const box = [1e9, 1e9, -1e9, -1e9];
    for (const [r, f] of homes) {
      const [x, y] = spot(...onTable(r, f).setY(TABLE + 2.45)),
        half = Math.max(24, (nameSize(p.set(0, 0, 0).copy(onTable(r, f))) * 0.5) | 0);
      box[0] = Math.min(box[0], x - half);
      box[1] = Math.min(box[1], y - half * 0.86);
      box[2] = Math.max(box[2], x + half);
      box[3] = Math.max(box[3], y + half * 0.8);
    }
    const broad = Math.max(...goal.R),
      head = spot(0, goal.H, 0)[1] - 10,
      left = spot(-Math.cos(YAW) * broad, goal.H / 2, Math.sin(YAW) * broad)[0],
      low = wide ? innerHeight - 10 : text.top - 8, // 사발의 아래 끝이 넘지 말아야 할 선
      high = wide ? text.height + 26 : 14, // 가로 화면에서는 사발 위에 글이 놓일 자리를 남긴다
      over = wide
        ? Math.max((box[3] - box[1]) / (low - high), (box[2] - left) / (innerWidth - 24))
        : Math.max((box[3] - head) / (low - high), (box[2] - box[0]) / (innerWidth - 8));
    if (over > 1) cam.gz *= over * 1.01;
    else {
      if (wide) {
        cam.gx += (Math.min(0, innerWidth - 12 - box[2]) + Math.max(0, 12 - left)) / innerWidth;
        cam.gy += (Math.max(0, high - box[1]) + Math.min(0, low - box[3])) / innerHeight;
      } else {
        cam.gx += (innerWidth / 2 - (box[0] + box[2]) / 2) / innerWidth;
        cam.gy += Math.min(0, low - box[3]) / innerHeight;
      }
    }
    top = box[1];
  }
  const { gx, gy, gz } = cam;
  Object.assign(cam, was, { gx, gy, gz });
  phase = now_;
  frame(0);
  if (wide)
    words.style.transform = `translate(${Math.round(Math.min(0, innerWidth - 16 - text.right))}px, ${Math.round(Math.min(top - 14, innerHeight * 0.36) - text.bottom)}px)`;
}
// 화면에서 사발이 차지하는 너비
const nameSize = at => (innerHeight / (2 * Math.tan((camera.fov / 2) * DEG)) / camera.position.distanceTo(at)) * 9.2;
function dip(i) {
  if (phase !== 'glaze' || bowls.busy || bowls.here < 0.9 || dry < 0.6) return;
  const c = U.coat.value;
  if (c.y > 0) {
    U.rawA.value.copy(U.rawB.value);
    U.brushAB.value.x = U.brushAB.value.y;
    c.x = 1;
  }
  c.y = 0;
  c.z = 1;
  U.rawB.value.fromArray(GLAZES[i].raw);
  U.brushAB.value.y = GLAZES[i].special[0];
  const side = new THREE.Vector3(Math.cos(YAW + 0.25), 0, -Math.sin(YAW + 0.25)),
    rim = now.R[ROWS - 1] - 0.3;
  bowls.pour(i, new THREE.Vector3(side.x * rim, now.H, side.z * rim), side);
  sound.pour(GLAZES[i].special[0] > 0);
  press(tags, tags[i]);
  plain(i);
  say2('');
  offer('heat', false);
}
const seenAt = new THREE.Vector3();
function serve(dt) {
  const on = phase === 'glaze';
  bowls.show(on);
  const poured = bowls.step(dt),
    c = U.coat.value;
  if (poured !== null) c.y = Math.max(c.y, poured);
  if (c.y >= 1 || !bowls.busy) c.z = Math.max(0, c.z - dt / 2.4);
  if (on && c.y >= 1) offer('heat', true);
  names.inert = !on || bowls.busy;
  names.classList.toggle('shown', on && bowls.here > 0.9 && !bowls.busy);
  if (!bowls.here) return;
  tags.forEach((b, i) => {
    bowls.middle(i, seenAt);
    const size = nameSize(seenAt);
    seenAt.project(camera);
    b.style.width = `${Math.round(Math.max(48, size) / 2) * 2}px`;
    b.style.height = `${Math.round(Math.max(48, size * 0.72) / 2) * 2}px`;
    b.style.transform = `translate(${Math.round(((seenAt.x + 1) / 2) * innerWidth)}px,${Math.round(((1 - seenAt.y) / 2) * innerHeight)}px) translate(-50%,-50%)`;
    b.style.fontSize = `${Math.round(clamp(size * 0.155, 14, 22))}px`;
  });
}

/* ---------- 가마 ---------- */
let kiln = null; // { t: 지난 시간, quick: 건너뛰는 중 }
const FLOOR = -1.5,
  HIGH = 78;
const T = { down: 2.2, hot: 6.6, melt: 5.8, lift: 8.4, gone: 10.9, calm: 13.8 }; // 초
function burn(dt) {
  if (!kiln) return;
  if (kiln.quick && kiln.t < T.lift) dt *= 7;
  const t = (kiln.t += dt),
    drop = clamp(t / T.down, 0, 1),
    rise = clamp((t - T.lift) / (T.gone - T.lift), 0, 1);
  // 무거운 것답게 천천히 떠나고 천천히 내려앉는다
  const low = Math.min(ease(ease(drop)), 1 - rise ** 2.2);
  U.uBell.value = mix(HIGH, FLOOR, low);
  oven.visible = true;
  const up = ease(clamp((t - T.down + 0.3) / (T.hot - T.down), 0, 1)),
    down = clamp((t - T.lift - 0.2) / (T.calm - T.lift - 0.2), 0, 1);
  U.heat.value = up * (1 - down) ** 1.35;
  const glare = U.heat.value ** 1.5 * (t < T.lift ? 1 : 1 - ease(rise * 1.25));
  tone.open.value = mix(1, 0.3, glare);
  tone.fire.value = glare;
  document.body.classList.toggle('dark', glare > 0.12);
  if (t > T.melt && !fired) {
    fired = true;
    settled = false;
  }
  offer('skip', t > 2 && t < T.lift - 1.2 && !kiln.quick);
  if (phase === 'kiln' && t > T.lift) cam.toZoom = 1;
  if (phase === 'kiln' && t > T.gone + 0.4) enter('fired');
  if (t >= T.calm) cooled();
}
function cooled() {
  kiln = null;
  oven.visible = false;
  U.uBell.value = 1000;
  U.heat.value = tone.fire.value = 0;
  tone.open.value = 1;
  document.body.classList.remove('dark');
}

/* ---------- 흐름 ---------- */
// start 흙덩이 → ask 마이크를 기다림 → listen / hands 빚기 → tidy 손질 → done → glaze 유약 → kiln 가마 → fired ⇄ deco 꾸미기
const main = document.querySelector('main'),
  $ = id => document.getElementById(id);
let phase = 'start',
  mic = null,
  take = null, // 지금까지 들은 것
  hands = null,
  grown = null, // 손질할 때: { t, laid, to, u }
  waited = 0, // 이 단계에서 지난 시간
  free = false, // 자유도: 하(다듬어 준다) / 상(빚은 그대로 둔다)
  turnOf = 0; // 늦게 도착한 마이크 허락을 가려낸다
function enter(next) {
  phase = next;
  waited = 0;
  main.dataset.phase = next;
  settled = false;
  sound.hold(['ask', 'listen', 'hands'].includes(next)); // 빚는 동안 작업실은 귀를 기울인다
  for (const box of main.children) {
    const on = box.dataset.for.split(' ').includes(next);
    box.classList.toggle('shown', on);
    box.inert = !on; // 사라지는 중인 단추가 한 번 더 눌리지 않게 한다
  }
  document.body.classList.toggle('shaping', next === 'hands');
  document.body.classList.toggle('drawing', next === 'deco' && deco.drawing);
  canvas.setAttribute(
    'aria-label',
    next === 'hands'
      ? '손으로 빚는 중. 위쪽 화살표로 올리고 좌우 화살표로 폭을 바꾸고 Enter로 끝냅니다'
      : '아침 햇빛이 드는 창가, 물레 위의 흙. 화살표 키로 돌려 볼 수 있습니다',
  );
  if (next === 'listen' || next === 'hands') {
    cam.toZoom = 1;
    canvas.focus({ preventScroll: true });
  }
}
function say(text) {
  if (text) $('hint').textContent = text;
  $('hint').classList.toggle('away', !text);
}
function say2(text) {
  if (text) $('which').textContent = text;
  $('which').classList.toggle('away', !text);
}
const offer = (id, on) => $(id).classList.toggle('away', !on);
function hush() {
  mic?.close();
  mic = null;
  turnOf++;
}
async function speak() {
  hush();
  const mine = turnOf;
  enter('ask');
  offer('instead', false);
  offer('finish', false);
  $('outside').hidden = true;
  say('마이크를 허락해 주세요');
  try {
    const opened = await openMic(hear, () => phase === 'listen' && finish());
    if (mine !== turnOf) return opened.close();
    mic = opened;
  } catch {
    if (mine !== turnOf) return;
    // 카카오톡 안에서는 마이크가 막히기도 한다. 이 주소는 공식 보장이 없어 있으면 좋은 것으로만 둔다
    if (/KAKAOTALK/i.test(navigator.userAgent)) {
      $('outside').href = `kakaotalk://web/openExternal?url=${encodeURIComponent(location.href)}`;
      $('outside').hidden = false;
    }
    return shapeByHand('마이크 없이 손으로 빚어요');
  }
  take = createTake(free);
  enter('listen');
  say('아무 말이나 해 보세요');
}
function hear(f) {
  if (phase !== 'listen') return;
  pulse = Math.max(pulse, f.level * (f.sounding ? 1 : 0.35));
  const before = take.seconds;
  take.add(f);
  if (!before && take.seconds) {
    say('');
    offer('instead', false);
  }
  if (take.seconds >= SHORTEST) offer('finish', true);
  if (take.over) finish();
}
const HOW = '누른 채 위로 끌어 올리고, 좌우로 폭을 바꿔 보세요';
function shapeByHand(first) {
  hush();
  hands = createHands(free);
  enter('hands');
  offer('instead', false);
  offer('finish', false);
  say(first || HOW);
}
// 빚기를 마치고 손질로. 너무 짧으면 처음 흙덩이로
function finish() {
  if (phase !== 'listen' && phase !== 'hands') return;
  const t = phase === 'listen' ? take.seconds : hands.seconds;
  if (t < SHORTEST) return phase === 'listen' && !document.hidden ? undefined : renew();
  grown =
    phase === 'listen' ? { t, laid: take.laid, to: vessel(voiceOf(take)), u: 0 } : { t, laid: hands.laid, to: vessel(hands.voice()), u: 0 };
  hush();
  take = hands = drag = null;
  enter('tidy');
}
function renew() {
  if (kiln) return;
  hush();
  take = hands = grown = null;
  fired = false;
  become(lump);
  cam.toZoom = 1;
  cam.toPitch = 11.5;
  enter('start');
}
function bake(on) {
  fired = on;
  settled = false;
  enter(on ? 'fired' : 'done');
}
// 흐름에 맞춰 흙이 따라갈 모양을 정한다
function guide(dt) {
  waited += dt;
  breathing += ((phase === 'listen' && !take.seconds ? 1 : 0) - breathing) * (1 - Math.exp(-dt * 3));
  if (breathing < 0.002) breathing = 0;
  pulse *= Math.exp(-dt * 9);
  if (phase === 'ask' && waited > 10) offer('instead', true);
  if (phase === 'listen') {
    goal = rising(take.seconds, take.laid, null, 0, take.free);
    if (!take.seconds && waited > 8 && $('instead').classList.contains('away')) {
      say('조금 더 가까이에서 말해 보세요');
      offer('instead', true);
    }
  } else if (phase === 'hands') {
    hands.step(dt, performance.now() / 1000);
    goal = rising(hands.seconds, hands.laid, null, 0, hands.free);
    if (hands.seconds > SHORTEST) {
      offer('finish', true);
      if (hands.seconds > 1) say('');
    } else if (waited > 2.6 && $('hint').textContent !== HOW) say(HOW);
  } else if (phase === 'tidy') {
    grown.u = Math.min(1, grown.u + dt / 1.2);
    goal = rising(grown.t, grown.laid, grown.to, grown.u, grown.to.free);
    if (grown.u === 1 && waited > 1.5) {
      goal = grown.to;
      from = copy(now);
      hand = 9;
      grown = null;
      enter('done');
    }
  } else return false;
  return true;
}
const degrees = document.querySelectorAll('#free button');
degrees.forEach((b, i) => {
  b.onclick = () => {
    free = i === 1;
    degrees.forEach((o, k) => o.setAttribute('aria-pressed', k === i));
  };
});
$('speak').onclick = speak;
$('redo').onclick = $('redo2').onclick = $('anew').onclick = renew;
$('touch').onclick = $('instead').onclick = () => shapeByHand();
$('finish').onclick = finish;
$('fire').onclick = () => {
  lay();
  U.coat.value.set(0, 0, 0, 0);
  press(tags, null);
  cam.toZoom = 1;
  cam.toPitch = camera.aspect > 1.05 ? 20 : 21;
  offer('heat', false);
  offer('knock', true);
  enter('glaze');
  say2('어떤 유약을 입힐까요');
  // 유약 입히기를 누른 것이 작업실 소리를 켜는 일이다
  if (!muted) {
    if (!sound.on) setSound(true);
    sound.ready();
  }
};
$('heat').onclick = () => {
  if (phase !== 'glaze' || bowls.busy || U.coat.value.y < 1) return;
  cam.toPitch = 9.5;
  cam.toZoom = camera.aspect > 1.05 ? 1.16 : 1;
  kiln = { t: 0, quick: false };
  offer('skip', false);
  enter('kiln');
};
$('skip').onclick = () => kiln && (kiln.quick = true);
let muted = false; // 스스로 끈 적이 있으면 저절로 켜지 않는다
const setSound = on => {
  sound.set(on);
  $('sound').setAttribute('aria-pressed', sound.on);
  $('sound').textContent = sound.on ? '소리 끄기' : '소리 켜기';
};
$('sound').onclick = () => {
  muted = sound.on;
  setSound(!sound.on);
};
$('adorn').onclick = () => {
  cam.toZoom = 1;
  enter('deco');
};
// 다가간 채로 나오면 단추가 숨으므로 제자리로 물러난다
function adorned() {
  cam.toZoom = 1;
  enter('fired');
}
$('adorned').onclick = adorned;
$('photo').onclick = savePhoto;
addEventListener('keydown', e => {
  if (e.key === 'Escape' && fired) return phase === 'deco' && adorned(); // 그림을 잃지 않게 한 걸음만 돌아간다
  if (e.key === 'Escape' && phase !== 'start') return renew();
  if (phase === 'listen' && e.key === 'Enter' && !e.repeat) return finish();
  if (phase !== 'hands') return;
  if (e.key === 'Enter' && e.target === canvas && !e.repeat) finish();
  else if (e.key === 'ArrowUp') hands.held.up = 1;
  else if (e.key === 'ArrowLeft') hands.held.side = -1;
  else if (e.key === 'ArrowRight') hands.held.side = 1;
  else return;
  e.preventDefault();
});
addEventListener('keyup', e => {
  if (!hands) return;
  if (e.key === 'ArrowUp') hands.held.up = 0;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') hands.held.side = 0;
});
// 전화가 오거나 다른 탭으로 가면 마이크를 끄고, 그때까지의 모양에서 손질로 간다
document.addEventListener('visibilitychange', () => {
  sound.hold(document.hidden || ['ask', 'listen', 'hands'].includes(phase));
  if (!document.hidden) return;
  if (phase === 'listen' || phase === 'hands') finish();
});
addEventListener('pagehide', hush);

/* ---------- 진행 ---------- */
function resized() {
  resize();
  frame(0, true);
  if (phase === 'glaze') lay();
}
// 검사용: ?shape=3&fired 로 미리 만든 그릇에서 시작한다
if (still.has('shape')) {
  goal = shapes[clamp(still.get('shape') | 0, 0, 5)];
  Object.assign(now, copy(goal));
}
if (still.has('fired')) [fired, glaze, trim, turning] = [true, 1, 1, 0];
enter(fired ? 'fired' : still.has('shape') ? 'done' : 'start');
scene.add(studio.mesh);
scene.updateMatrixWorld();
pot.update(now, trim, () => glaze);
U.tPot.value = noise;
addEventListener('resize', resized);
resized();
prepareLight(U, scene, studio.mesh);
const dust = createDust(U, small ? 60 : 110);
scene.add(pot.mesh, studio.first, dust, oven, bowls.group);
lay();
settle(0);
show();

// 움직이는 것이 먼지와 카메라의 아주 느린 흔들림뿐인가
const near = (a, b, gap) => Math.abs(a - b) < gap;
const quiet = () =>
  fired &&
  !kiln &&
  !bowls.here &&
  !U.touch.value.z &&
  !U.touch.value.w &&
  settled &&
  glaze === 1 &&
  !drag &&
  !stroke &&
  paint.idle &&
  near(turning, 0, 0.004) &&
  near(cam.zoom, cam.toZoom, 0.001) &&
  near(cam.pitch, cam.toPitch, 0.02) &&
  near(cam.px, cam.toX, 0.01) &&
  near(cam.py, cam.toY, 0.01) &&
  near(cam.room, phase === 'deco' ? 1 : 0, 0.004) &&
  ['x', 'y', 'z'].every((k, i) => near(U.absorb.value[k], deco.glaze.absorb[i], 0.004) && near(U.base.value[k], deco.glaze.base[i], 0.004));

let last = 0;
function tick(t) {
  requestAnimationFrame(tick);
  const ms = t - last,
    rest = quiet();
  // 초당 120장 화면에서도 60장만, 다 구운 그릇을 가만히 볼 때는 30장만 그려 배터리와 열을 아낀다
  if (ms < (rest ? 30 : 10.5)) return;
  last = t;
  if (ms > 400 || document.hidden) return;
  if (!still.has('still') && !rest) tune(ms);
  step(ms / 1000);
}
function step(sec) {
  U.time.value += sec;
  // 큰 간격은 잘게 나눠 용수철이 튀지 않게 한다
  const n = Math.max(1, Math.ceil(sec / 0.017));
  let left = n;
  tint(sec);
  hum(sec);
  burn(sec);
  paint.flush();
  let moved = false;
  while (left--) {
    if (guide(sec / n)) follow(sec / n);
    else if (!settle(sec / n) && !breathing) continue;
    moved = true;
  }
  if (moved) show();
  if (!drag) {
    const making = phase === 'listen' || phase === 'hands',
      busy = making || hand < 1.5,
      rest = kiln ? (kiln.t < T.lift ? 0 : 0.55) : bowls.busy ? 2.6 : fired && !busy && glaze > 0.3 ? 0 : making ? 7 : busy ? 4.6 : 0.9;
    turning += (rest - turning) * (1 - Math.exp(-sec * (busy ? 2.2 : fired ? 1.5 : 0.9)));
    U.spin.value += turning * sec;
  }
  frame(sec);
  serve(sec);
  sound.step(sec, {
    wheel: clamp(Math.abs(turning) / 5, 0, 1),
    fire: U.heat.value * (kiln?.t < T.lift ? 1 : 0.25),
    cooling: kiln?.t > T.lift + 1 ? goal : null,
    near: phase === 'glaze',
  });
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
  // 유약과 가마의 셰이더는 멈춰 있는 지금 미리 준비한다
  setTimeout(() => renderer.compileAsync(scene, camera).catch(() => {}), 1200);
});
canvas.addEventListener('webglcontextlost', e => (e.preventDefault(), window.trouble?.('그래픽 연결이 끊겼습니다.', true)));
canvas.addEventListener('webglcontextrestored', () => location.reload());
window.app = {
  skip, paint, deco, spotOn: (x, y) => spotOn(x, y, camera, pot, U), pot, studio, U, cam, now, shapes, renderer, step, bake, renew, hear, finish, camera,
  oven, scale: currentScale, tune, quiet, U, ring, sound, bowls, dip, strike, kiln: () => kiln,
  become: i => (become(shapes[i]), enter(fired ? 'fired' : 'done')),
  state: () => ({ phase, fired, glaze, hand, settled, turning, mic: mic?.track.readyState ?? null, seconds: (take || hands)?.seconds ?? null }),
}; // prettier-ignore
