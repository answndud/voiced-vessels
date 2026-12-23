// 빚기: 마이크나 손으로 시작해 손질을 마칠 때까지.
import { createHands } from './hands.js';
import { SHORTEST, createTake, openMic, voiceOf } from './listen.js';
import { rising } from './shape.js';
import { clay } from './keep.js';
import { box } from './world.js';
import { become, born, copy, lump, now } from './motion.js';
import { cam } from './view.js';
import { cooled } from './firing.js';
import { $, enter, offer, say } from './stages.js';
import { state } from './state.js';

let turnOf = 0;
function resume() {
  const was = clay.read();
  if (state.phase !== 'start' || !was) return;
  state.spoken = was.spoken;
  become(born(was.voice));
  enter('done');
}
export function hush() {
  state.mic?.close();
  state.mic = null;
  turnOf++;
}
// 마이크가 왜 안 열렸는지, 무엇을 하면 되는지 한 줄로
function barred(e) {
  if (!isSecureContext) return '이 주소에서는 마이크가 열리지 않아요. https나 localhost로 열어 주세요';
  if (e.name === 'NotAllowedError')
    return /system/i.test(e.message)
      ? '기기 설정에서 이 브라우저의 마이크를 허락해 주세요'
      : '목소리로 빚으려면 브라우저에서 마이크를 허락하고 새로고침해 주세요';
  if (e.name === 'NotFoundError') return '연결된 마이크를 찾지 못했어요';
  if (e.name === 'NotReadableError') return '다른 앱이 마이크를 쓰고 있는지 확인해 주세요';
  return '이 브라우저에서는 마이크를 열지 못했어요';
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
    const opened = await openMic(hear, () => state.phase === 'listen' && finish());
    if (mine !== turnOf) return opened.close();
    state.mic = opened;
  } catch (e) {
    if (mine !== turnOf) return;
    console.warn('마이크를 열지 못함:', e.name, e.message);
    // 카카오톡 안에서는 마이크가 막히기도 한다. 이 주소는 공식 보장이 없어 있으면 좋은 것으로만 둔다
    if (/KAKAOTALK/i.test(navigator.userAgent)) {
      $('outside').href = `kakaotalk://web/openExternal?url=${encodeURIComponent(location.href)}`;
      $('outside').hidden = false;
    }
    shapeByHand('마이크 없이 손으로 빚어요');
    $('why').textContent = barred(e);
    return;
  }
  state.take = createTake(state.free);
  enter('listen');
  say('아무 말이나 해 보세요');
}
export function hear(f) {
  if (state.phase !== 'listen') return;
  state.pulse = Math.max(state.pulse, f.level * (f.sounding ? 1 : 0.35));
  const before = state.take.seconds;
  state.take.add(f);
  if (!before && state.take.seconds) {
    say('');
    offer('instead', false);
  }
  if (state.take.seconds >= SHORTEST) offer('finish', true);
  if (state.take.over) finish();
}
const HOW = '누른 채 위로 끌어 올리고, 좌우로 폭을 바꿔 보세요';
function shapeByHand(first) {
  hush();
  state.hands = createHands(state.free);
  enter('hands');
  offer('instead', false);
  offer('finish', false);
  say(first || HOW);
}
// 빚기를 마치고 손질로. 너무 짧으면 처음 흙덩이로
export function finish() {
  if (state.phase !== 'listen' && state.phase !== 'hands') return;
  const t = state.phase === 'listen' ? state.take.seconds : state.hands.seconds;
  if (t < SHORTEST) return state.phase === 'listen' && !document.hidden ? undefined : renew();
  state.grown =
    state.phase === 'listen'
      ? { t, laid: state.take.laid, to: born(voiceOf(state.take)), u: 0 }
      : { t, laid: state.hands.laid, to: born(state.hands.voice()), u: 0 };
  state.spoken = state.phase === 'listen';
  hush();
  state.take = state.hands = state.drag = null;
  enter('tidy');
}
export function renew() {
  if (state.phase === 'kiln') return;
  if (state.kiln) cooled(); // 가마는 떠났고 그릇만 식는 중이다
  // 완성한 그릇은 앞 주소에 남아 있어 뒤로 가기로 되찾는다
  if (location.hash) history.pushState(null, '', location.pathname + location.search);
  state.got = false;
  $('said').hidden = $('how').hidden = true;
  state.parcel = null;
  box.pose(null);
  hush();
  state.take = state.hands = state.grown = null;
  state.fired = false;
  become(lump);
  cam.toZoom = 1;
  cam.toPitch = 11.5;
  enter('start');
}
// 흐름에 맞춰 흙이 따라갈 모양을 정한다
export function guide(dt) {
  state.waited += dt;
  state.breathing += ((state.phase === 'listen' && !state.take.seconds ? 1 : 0) - state.breathing) * (1 - Math.exp(-dt * 3));
  if (state.breathing < 0.002) state.breathing = 0;
  state.pulse *= Math.exp(-dt * 9);
  if (state.phase === 'ask' && state.waited > 10) offer('instead', true);
  if (state.phase === 'listen') {
    state.goal = rising(state.take.seconds, state.take.laid, null, 0, state.take.free);
    if (!state.take.seconds && state.waited > 8 && $('instead').classList.contains('away')) {
      say('조금 더 가까이에서 말해 보세요');
      offer('instead', true);
    }
  } else if (state.phase === 'hands') {
    state.hands.step(dt, performance.now() / 1000);
    state.goal = rising(state.hands.seconds, state.hands.laid, null, 0, state.hands.free);
    if (state.hands.seconds > SHORTEST) {
      offer('finish', true);
      if (state.hands.seconds > 1) say(($('why').textContent = ''));
    } else if (state.waited > 2.6 && $('hint').textContent !== HOW) say(HOW);
  } else if (state.phase === 'tidy') {
    state.grown.u = Math.min(1, state.grown.u + dt / 1.2);
    state.goal = rising(state.grown.t, state.grown.laid, state.grown.to, state.grown.u, state.grown.to.free);
    if (state.grown.u === 1 && state.waited > 1.5) {
      state.goal = state.grown.to;
      state.from = copy(now);
      state.hand = 9;
      state.grown = null;
      clay.keep(state.goal.voice, state.spoken);
      enter('done');
    }
  } else {
    // 그릇을 치지 않는 사람도 다음으로 갈 수 있게 한다
    if (state.phase === 'fired' && state.got && state.waited > 3) offer('after', true);
    return false;
  }
  return true;
}
const degrees = document.querySelectorAll('#free button');
degrees.forEach((b, i) => {
  b.onclick = () => {
    state.free = i === 1;
    degrees.forEach((o, k) => o.setAttribute('aria-pressed', k === i));
  };
});
$('speak').onclick = speak;
$('resume').onclick = resume;
$('redo').onclick = $('redo2').onclick = $('anew').onclick = $('afresh').onclick = renew;
$('touch').onclick = $('instead').onclick = () => shapeByHand();
$('finish').onclick = finish;
