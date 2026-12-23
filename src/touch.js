// 화면과 키보드로 그릇을 만지는 일: 돌리기, 확대, 그리기, 치기, 훑기.
import { camera, canvas } from './stage.js';
import { spotOn } from './paint.js';
import { clamp, mix } from './util.js';
import { U, deco, paint, pot, ring, sound } from './world.js';
import { now } from './motion.js';
import { DEG, cam } from './view.js';
import { offer } from './stages.js';
import { finish } from './making.js';
import { untie } from './gift.js';
import { state } from './state.js';

const fingers = new Map();
// 화면의 점 → 그릇이 선 자리에서 잰 cm
const onClay = e => [e.clientX, e.clientY].map(v => (v * 2 * cam.d * Math.tan((camera.fov / 2) * DEG)) / innerHeight);
canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId);
  if (state.phase === 'listen') return finish(); // 화면을 누르면 끝난다
  if (state.phase === 'hands') return state.hands.down(...onClay(e));
  fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (state.stroke) {
    // 두 번째 손가락이 닿으면 그리던 것을 물리고 확대로 바꾼다
    paint.end(true);
    state.stroke = null;
  } else if (deco.drawing && state.phase === 'deco' && fingers.size === 1) {
    const spot = spotOn(e.clientX, e.clientY, camera, pot, U);
    if (spot) {
      state.turning = 0;
      state.stroke = [e.clientX, e.clientY];
      document.getElementById('brushes').shut(); // 그리기 시작하면 도구가 돌아온다
      paint.begin(deco.ink, deco.size, deco.rub);
      paint.move(spot);
      return;
    }
  }
  if (state.phase === 'kiln' || state.phase === 'open') return;
  state.touch = fingers.size === 1 ? { x: e.clientX, y: e.clientY, t: e.timeStamp, h: heightAt(e), mode: '', moved: 0 } : null;
  ring.rest(true);
  state.drag = { x: e.clientX, y: e.clientY, t: e.timeStamp, v: 0, gap: 0 };
  document.body.classList.add('holding');
});
canvas.addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse') {
    cam.toX = (e.clientX / innerWidth) * 2 - 1;
    cam.toY = (e.clientY / innerHeight) * 2 - 1;
  }
  if (state.stroke && fingers.has(e.pointerId)) {
    for (const p of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
      const [x, y] = state.stroke,
        way = Math.hypot(p.clientX - x, p.clientY - y),
        n = Math.ceil(way / 5);
      if (way > 0.5) sound.brush(clamp(way / 24, 0, 1));
      for (let i = 1; i <= n; i++) paint.move(spotOn(mix(x, p.clientX, i / n), mix(y, p.clientY, i / n), camera, pot, U));
      state.stroke = [p.clientX, p.clientY];
    }
    return;
  }
  if (state.phase === 'hands' && !state.drag) return state.hands.move(...onClay(e), e.timeStamp / 1000);
  if (!state.drag || !fingers.has(e.pointerId)) return;
  fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (fingers.size > 1) {
    const [a, b] = [...fingers.values()],
      gap = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (state.drag.gap) zoom(gap / state.drag.gap);
    state.drag.gap = gap;
    state.drag.x = e.clientX;
    state.drag.y = e.clientY;
    return;
  }
  if (state.touch && !state.touch.mode) {
    const x = e.clientX - state.touch.x,
      y = e.clientY - state.touch.y;
    if (Math.hypot(x, y) < 7) return;
    state.touch.mode = state.phase === 'fired' && state.touch.h !== null && Math.abs(y) > Math.abs(x) ? 'rub' : 'turn';
    if (state.touch.mode === 'rub') state.turning = 0;
  }
  if (state.touch?.mode === 'rub') return rubAt(e);
  // 손끝이 그릇 표면을 잡은 것처럼, 반지름만큼 정확히 따라온다
  const dx = e.clientX - state.drag.x,
    cm = (2 * cam.d * Math.tan((camera.fov / 2) * DEG)) / innerHeight,
    turn = (-dx * cm) / Math.max(5, U.uRmax.value),
    dt = Math.max(4, e.timeStamp - state.drag.t) / 1000;
  U.spin.value += turn;
  state.drag.v = mix(state.drag.v, turn / dt, 0.35);
  if (state.phase !== 'glaze') cam.toPitch = clamp(cam.toPitch + (e.clientY - state.drag.y) * 0.16, 4, 52); // 유약을 고를 때는 돌리기만 한다
  state.drag.x = e.clientX;
  state.drag.y = e.clientY;
  state.drag.t = e.timeStamp;
});
const release = e => {
  if (state.phase === 'hands') state.hands.up();
  fingers.delete(e.pointerId);
  if (state.stroke) {
    paint.end();
    state.stroke = null;
    return;
  }
  if (state.touch?.mode === 'rub') ring.rest(true);
  if (state.touch && !state.touch.mode && e.type === 'pointerup' && e.timeStamp - state.touch.t < 450) {
    if (state.phase === 'gift') untie();
    else if (state.touch.h !== null) strike(state.touch.h, state.touch.u);
  }
  const rubbed = state.touch?.mode === 'rub';
  state.touch = null;
  if (fingers.size) {
    const [[x, y]] = fingers.values();
    state.drag = { x, y, t: e.timeStamp, v: 0, gap: 0 };
    return;
  }
  if (state.drag && !rubbed) state.turning = e.timeStamp - state.drag.t > 90 ? 0 : clamp(state.drag.v, -14, 14);
  state.drag = null;
  document.body.classList.remove('holding');
};
canvas.addEventListener('pointerup', release);
canvas.addEventListener('pointercancel', release);
// 꾸미는 동안에는 그릇이 메뉴를 덮지 않을 만큼만 다가간다
const most = () => (state.phase !== 'deco' ? 3.2 : innerWidth / innerHeight > 1.05 ? 1.35 : 1.9);
const zoom = f => state.phase !== 'glaze' && (cam.toZoom = clamp(cam.toZoom * f, 0.85, most()));
canvas.addEventListener('wheel', e => (e.preventDefault(), zoom(Math.exp(-clamp(e.deltaY, -80, 80) * 0.0035))), { passive: false });
canvas.addEventListener(
  'dblclick',
  e =>
    state.phase !== 'hands' &&
    state.phase !== 'kiln' &&
    state.phase !== 'glaze' &&
    state.phase !== 'gift' &&
    (state.phase === 'deco' || heightAt(e) === null) && // 그릇을 거푸 치는 것과 헷갈리지 않게 바깥에서만
    state.phase !== 'listen' &&
    !(state.phase === 'deco' && deco.drawing) &&
    (cam.toZoom = cam.toZoom > 1.3 ? 1 : Math.min(2, most())),
);
canvas.addEventListener('keydown', e => {
  if (state.phase === 'hands') return;
  if ((e.key === 'Enter' || e.key === ' ') && state.phase === 'gift') {
    e.preventDefault();
    return untie();
  }
  if ((e.key === 'Enter' || e.key === ' ') && ['fired', 'done', 'glaze'].includes(state.phase)) {
    e.preventDefault();
    if (!e.repeat) strike(0.08 + 0.12 * (climb++ % 8));
    return;
  }
  const act = { ArrowLeft: () => (state.turning = 2), ArrowRight: () => (state.turning = -2), ArrowUp: () => state.phase !== 'glaze' && (cam.toPitch = clamp(cam.toPitch + 6, 4, 52)), ArrowDown: () => state.phase !== 'glaze' && (cam.toPitch = clamp(cam.toPitch - 6, 4, 52)), '+': () => zoom(1.2), '=': () => zoom(1.2), '-': () => zoom(1 / 1.2) }[e.key]; // prettier-ignore
  if (act) {
    act();
    e.preventDefault();
  }
});

/* ---------- 치기와 훑기 ---------- */
// 누른 자리의 높이 0~1. 그릇 밖이면 null
function heightAt(e) {
  const spot = ['fired', 'done', 'glaze'].includes(state.phase) && spotOn(e.clientX, e.clientY, camera, pot, U);
  if (!spot) return null;
  const { s, h } = pot.mesh.contour,
    at = spot.v * U.uLen.value;
  let i = 1;
  while (i < s.length - 1 && s[i] < at) i++;
  if (state.touch) state.touch.u = spot.u;
  return mix(h[i - 1], h[i], clamp((at - s[i - 1]) / (s[i] - s[i - 1] || 1), 0, 1));
}
let climb = 0; // 키보드로 칠 때 차례로 오르는 높이
export function strike(h, u = 0) {
  ring.strike(now.tune ? now : state.goal, h, state.fired);
  if (!state.fired) return;
  U.touch.value.set(u, h, 1, U.touch.value.w);
  offer('knock', false);
  offer('after', true);
}
function rubAt(e) {
  const h = heightAt(e),
    dt = Math.max(4, e.timeStamp - state.drag.t) / 1000,
    fast = Math.hypot(e.clientX - state.drag.x, e.clientY - state.drag.y) / dt;
  [state.drag.x, state.drag.y, state.drag.t] = [e.clientX, e.clientY, e.timeStamp];
  state.touch.moved = performance.now();
  if (h === null) return ring.rest();
  const loud = state.goal.G[Math.round(h * (state.goal.G.length - 1))];
  ring.rub(state.goal, h, loud, clamp(fast / 260, 0.25, 1));
  U.touch.value.y = h;
  state.touch.pace = 0.5 + 0.5 * loud;
  offer('knock', false);
  offer('after', true);
}
export function hum(dt) {
  const t = U.touch.value,
    still_ = state.touch?.mode !== 'rub' || performance.now() - state.touch.moved > 90;
  if (still_ && state.touch?.mode === 'rub') ring.rest();
  t.z = Math.max(t.z * Math.exp(-dt * 2.4), still_ ? 0 : 0.35 * state.touch.pace);
  t.w += ((still_ ? 0 : state.touch.pace) - t.w) * (1 - Math.exp(-dt * (still_ ? 4 : 12)));
  if (t.z < 0.002) t.z = 0;
  if (t.w < 0.005) t.w = 0;
}
