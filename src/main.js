// 시작하는 곳. 단추와 키보드를 잇고, 한 장씩 그린다.
import { BURN } from './kiln.js';
import { camera, canvas, currentScale, draw, prepareLight, renderer, resize, skip, tune } from './stage.js';
import { SHORTEST } from './listen.js';
import { savePhoto } from './photo.js';
import { createPour } from './pour.js';
import { spotOn } from './paint.js';
import { U, bowls, box, calmly, deco, dust, noise, oven, paint, plain, pot, ring, scene, sound, still, studio } from './world.js';
import { clamp } from './util.js';
import { become, copy, follow, now, settle, shapes, show } from './motion.js';
import { DEG, cam, frame, takePhoto } from './view.js';
import { hum, strike } from './touch.js';
import { burn, cooled, tint } from './firing.js';
import { $, clear, enter, main, offer, say2, setSound } from './stages.js';
import { finish, guide, hear, hush, renew } from './making.js';
import { pack, remember } from './address.js';
import { arrive, carry, unsend } from './gift.js';
import { state } from './state.js';

const pour = createPour({ U, cam, now, bowls, sound, state, frame, plain, say2, offer });

/* ---------- 단추 ---------- */
function bake(on) {
  state.fired = on;
  state.settled = false;
  enter(on ? 'fired' : 'done');
}
$('fire').onclick = () => {
  pour.lay();
  U.coat.value.set(0, 0, 0, 0);
  pour.fresh();
  cam.toZoom = 1;
  cam.toPitch = camera.aspect > 1.05 ? 20 : 21;
  offer('heat', false);
  offer('knock', true);
  enter('glaze');
  say2('어떤 유약을 입힐까요');
  // 유약 입히기를 누른 것이 작업실 소리를 켜는 일이다
  if (!state.muted) {
    if (!sound.on) setSound(true);
    sound.ready();
  }
};
$('heat').onclick = () => {
  if (state.phase !== 'glaze' || U.coat.value.y < 1) return; // 단추가 밝은 조건과 늘 같아야 한다
  cam.toPitch = 9.5;
  cam.toZoom = camera.aspect > 1.05 ? 1.16 : 1;
  state.kiln = { t: 0, quick: false };
  offer('skip', false);
  enter('kiln');
};
$('skip').onclick = () => state.kiln && (state.kiln.quick = true);
$('adorn').onclick = () => {
  cam.toZoom = 1;
  enter('deco');
};
// 다가간 채로 나오면 단추가 숨으므로 제자리로 물러난다
function adorned() {
  if (state.stroke) paint.end();
  state.stroke = null;
  cam.toZoom = 1;
  enter('fired');
  remember();
}
$('adorned').onclick = adorned;
$('photo').onclick = () => savePhoto($('photo'), () => takePhoto(step));

/* ---------- 뒤로 가기, 키보드, 창 ---------- */
addEventListener('popstate', () => {
  if (arrive() || state.phase === 'start') return;
  if (state.kiln) cooled();
  renew();
});
addEventListener('keydown', e => {
  if (e.isComposing) return; // 한글을 짜 맞추는 중
  if (state.phase === 'send' && e.key === 'Escape') return unsend();
  if (state.phase === 'send' && e.key === 'Enter' && e.target.matches('.card input'))
    return (e.target.nextElementSibling || $('send')).focus();
  if (e.key === 'Escape' && state.fired) return state.phase === 'deco' && adorned(); // 그림을 잃지 않게 한 걸음만 돌아간다
  // 만든 것을 버리지 않는다. 빚는 중이면 거기서 마치고, 유약을 고르는 중이면 한 걸음 물러난다
  if (e.key === 'Escape') {
    if (state.phase === 'glaze' && !bowls.busy) return enter('done');
    if (state.phase === 'broken') return renew();
    if (!['ask', 'listen', 'hands'].includes(state.phase)) return;
    return ((state.take || state.hands)?.seconds ?? 0) >= SHORTEST && state.phase !== 'ask' ? finish() : renew();
  }
  if (state.phase === 'listen' && e.key === 'Enter' && !e.repeat) return finish();
  if (state.phase !== 'hands') return;
  if (e.key === 'Enter' && e.target === canvas && !e.repeat) finish();
  else if (e.key === 'ArrowUp') state.hands.held.up = 1;
  else if (e.key === 'ArrowLeft') state.hands.held.side = -1;
  else if (e.key === 'ArrowRight') state.hands.held.side = 1;
  else return;
  e.preventDefault();
});
addEventListener('keyup', e => {
  if (!state.hands) return;
  if (e.key === 'ArrowUp') state.hands.held.up = 0;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') state.hands.held.side = 0;
});
// 창을 떠나면 키를 뗀 것을 알 수 없다
addEventListener('blur', () => state.hands && Object.assign(state.hands.held, { up: 0, side: 0 }));
// 전화가 오거나 다른 탭으로 가면 마이크를 끄고, 그때까지의 모양에서 손질로 간다
document.addEventListener('visibilitychange', () => {
  sound.hold(document.hidden || ['ask', 'listen', 'hands'].includes(state.phase));
  if (!document.hidden) return;
  if (state.phase === 'listen' || state.phase === 'hands') finish();
});
addEventListener('pagehide', hush);

/* ---------- 진행 ---------- */
function resized() {
  resize();
  clear();
  cam.lift = cam.toLift;
  frame(0, true);
  if (state.phase === 'glaze') pour.lay();
}
// 검사용: ?shape=3&fired 로 미리 만든 그릇에서 시작한다
if (still.has('shape')) {
  state.goal = shapes[clamp(still.get('shape') | 0, 0, 5)];
  Object.assign(now, copy(state.goal));
}
if (still.has('fired')) [state.fired, state.glaze, state.trim, state.turning] = [true, 1, 1, 0];
enter(state.fired ? 'fired' : still.has('shape') ? 'done' : 'start');
scene.add(studio.mesh);
scene.updateMatrixWorld();
pot.update(now, state.trim, () => state.glaze);
U.tPot.value = noise;
addEventListener('resize', resized);
resized();
prepareLight(U, scene, studio.mesh);
scene.add(pot.mesh, studio.first, dust, oven, bowls.group, box.group);
pour.lay();
settle(0);
show();
if (arrive()) frame(0, true);

// 움직이는 것이 먼지와 카메라의 아주 느린 흔들림뿐인가
const near = (a, b, gap) => Math.abs(a - b) < gap;
const quiet = () =>
  state.fired &&
  !state.kiln &&
  !bowls.here &&
  (!state.parcel || state.parcel.at === state.parcel.to) &&
  !U.touch.value.z &&
  !U.touch.value.w &&
  state.settled &&
  state.glaze === 1 &&
  !state.drag &&
  !state.stroke &&
  paint.idle &&
  near(state.turning, 0, 0.004) &&
  near(cam.zoom, cam.toZoom, 0.001) &&
  near(cam.pitch, cam.toPitch, 0.02) &&
  (calmly.matches || (near(cam.px, cam.toX, 0.01) && near(cam.py, cam.toY, 0.01))) &&
  near(cam.room, state.phase === 'deco' ? 1 : 0, 0.004) &&
  near(cam.lift, cam.toLift, 0.002) &&
  ['x', 'y', 'z'].every((k, i) => near(U.absorb.value[k], deco.glaze.absorb[i], 0.004) && near(U.base.value[k], deco.glaze.base[i], 0.004));

// 다른 창을 쓰고 있거나 한동안 손대지 않았으면 천천히 그려도 된다. 빚거나 굽는 동안은 끝까지 부드럽게
let lately = 0;
for (const name of ['pointermove', 'pointerdown', 'wheel', 'keydown', 'focus'])
  addEventListener(name, () => (lately = performance.now()), { passive: true, capture: true });
const unwatched = t =>
  ['start', 'done', 'glaze', 'fired', 'deco', 'send', 'gift', 'broken'].includes(state.phase) &&
  !state.kiln &&
  !bowls.busy &&
  (!document.hasFocus() || t - lately > 20e3);

let last = 0;
function tick(t) {
  requestAnimationFrame(tick);
  const ms = t - last,
    rest = quiet() || unwatched(t);
  // 초당 120장 화면에서도 60장만, 가만히 있을 때는 30장만 그려 배터리와 열을 아낀다
  if (ms < (rest ? 30 : 10.5)) return;
  last = t;
  if (ms > 400 || document.hidden) return;
  if (!still.has('still') && !rest) tune(ms);
  step(ms / 1000);
}
export function step(sec) {
  U.time.value += sec;
  // 큰 간격은 잘게 나눠 용수철이 튀지 않게 한다
  const n = Math.max(1, Math.ceil(sec / 0.017));
  let left = n;
  tint(sec);
  hum(sec);
  burn(sec);
  carry(sec);
  paint.flush();
  let moved = false;
  while (left--) {
    if (guide(sec / n)) follow(sec / n);
    else if (!settle(sec / n) && !state.breathing) continue;
    moved = true;
  }
  if (moved) show();
  if (!state.drag) {
    const making = state.phase === 'listen' || state.phase === 'hands',
      busy = making || state.hand < 1.5,
      rest = state.kiln
        ? state.kiln.t < BURN.lift
          ? 0
          : 0.55
        : bowls.busy
          ? 2.6
          : state.fired && !busy && state.glaze > 0.3
            ? 0
            : making
              ? 7
              : busy
                ? 4.6
                : calmly.matches
                  ? 0
                  : 0.9;
    state.turning += (rest - state.turning) * (1 - Math.exp(-sec * (busy ? 2.2 : state.fired ? 1.5 : 0.9)));
    U.spin.value += state.turning * sec;
  }
  frame(sec);
  pour.serve(sec);
  sound.step(sec, {
    wheel: clamp(Math.abs(state.turning) / 5, 0, 1),
    fire: U.heat.value * (state.kiln?.t < BURN.lift ? 1 : 0.25),
    cooling: state.kiln?.t > BURN.lift + 1 ? state.goal : null,
    near: state.phase === 'glaze',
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
  main.classList.remove('loading');
  window.settled?.();
  requestAnimationFrame(tick);
  // 유약과 가마의 셰이더는 멈춰 있는 지금 미리 준비한다
  setTimeout(() => renderer.compileAsync(scene, camera).catch(() => {}), 1200);
});
canvas.addEventListener('webglcontextlost', e => (e.preventDefault(), window.trouble?.('그래픽 연결이 끊겼습니다.', true)));
canvas.addEventListener('webglcontextrestored', () => location.reload());
window.app = {
  skip, paint, deco, spotOn: (x, y) => spotOn(x, y, camera, pot, U), pot, studio, cam, now, shapes, renderer, step, bake, renew, hear, finish, camera,
  oven, box, pack, parcel: () => state.parcel, scale: currentScale, tune, quiet, U, ring, sound, bowls, dip: pour.dip, strike, kiln: () => state.kiln,
  become: i => (become(shapes[i]), enter(state.fired ? 'fired' : 'done')),
  state: () => ({ ...state, mic: state.mic?.track.readyState ?? null, take: null, hands: null, touch: null, seconds: (state.take || state.hands)?.seconds ?? null }),
}; // prettier-ignore
