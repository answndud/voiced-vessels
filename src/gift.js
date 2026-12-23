// 선물: 상자에 담아 보내고, 받은 상자를 연다.
import * as THREE from 'three';
import { camera } from './stage.js';
import { YAW } from './pour.js';
import { OPEN } from './box.js';
import { WORD, cleanName, decode } from './code.js';
import { U, box, deco, paint, plain, pot, sound } from './world.js';
import { become, born, copy, lump, now, show, speed } from './motion.js';
import { DEG, cam } from './view.js';
import { cooled } from './firing.js';
import { $, clear, enter, offer, setSound } from './stages.js';
import { hush } from './making.js';
import { CARRY, pack } from './address.js';
import { state } from './state.js';

const facing = () => (camera.aspect > 1.05 ? -7 : 6) * DEG, // 상자의 두 면이 보이는 각도
  away = new THREE.Vector3(Math.cos(YAW), 0, -Math.sin(YAW)); // 화면의 오른쪽
function wrap(at, to) {
  box.fit(state.goal.H, Math.max(...state.goal.R) * (1 + state.goal.lean[0] + state.goal.lean[2]));
  state.parcel = { at, to, turn: facing() + U.spin.value };
  box.pose(at, facing(), away);
}
export function carry(dt) {
  if (!state.parcel) return;
  const ahead = state.parcel.to > state.parcel.at,
    t = (state.parcel.at = ahead ? Math.min(state.parcel.to, state.parcel.at + dt) : Math.max(state.parcel.to, state.parcel.at - dt * 1.7));
  if (state.phase === 'open') {
    cam.toPitch = t > OPEN.look && t < OPEN.lift + 0.5 ? 37 : 11.5; // 뚜껑이 열리면 안을 들여다본다
    if (t >= OPEN.shown) {
      offer('knock', true);
      offer('after', false);
      enter('fired');
    }
  }
  box.pose(t, state.parcel.turn - U.spin.value, away, U.time.value);
  if (ahead && t >= OPEN.end) state.parcel = null;
}
export function untie() {
  if (state.phase !== 'gift') return;
  state.parcel.to = OPEN.end;
  state.turning = 0;
  enter('open');
  if (!state.muted && !sound.on) setSound(true); // 끈을 푼 것이 작업실 소리를 켜는 일이다
}
$('untie').onclick = untie;
const card = painted => pack($('name').value, painted, $('from').value, $('word').value);
// 그림이 많아 주소가 길면 보내기 전에 알린다
function weigh() {
  const long = paint.strokes.length > 0 && card(true).length > CARRY;
  $('note').textContent = long ? '그림이 많아 메신저에서 주소가 잘릴 수 있어요' : '';
  $('plainly').hidden = !long;
  if (state.phase === 'send') clear();
}
function give() {
  if (state.phase !== 'fired') return;
  state.turning = 0;
  cam.toZoom = 1;
  cam.toPitch = 14;
  $('name').value = $('word').value = ''; // 보내는 사람은 이어서 보낼 때를 위해 남긴다
  $('copy').hidden = true;
  box.write('');
  if (state.parcel)
    state.parcel.to = 0; // 열리던 상자를 그대로 다시 닫는다
  else wrap(OPEN.end - 0.01, 0);
  weigh();
  enter('send');
}
export function unsend() {
  document.activeElement?.blur?.();
  state.parcel.to = OPEN.end;
  cam.toPitch = 11.5;
  enter('fired');
}
async function send(painted, button) {
  if (state.phase !== 'send') return;
  // 메신저의 미리보기에 상자가 보이도록 선물만의 주소를 거쳐 간다
  const url = `${new URL('gift/', location.origin + location.pathname)}#${card(painted)}`,
    label = (button.dataset.label ||= button.textContent); // 바뀐 글을 원래 글로 잘못 기억하지 않게 한다
  if (matchMedia('(pointer: coarse)').matches && navigator.share) {
    try {
      return await navigator.share({ title: '목소리로 빚은 그릇', url });
    } catch (e) {
      if (e.name === 'AbortError') return; // 스스로 닫았다
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    button.textContent = '주소를 복사했어요';
    setTimeout(() => (button.textContent = label), 2400);
  } catch {
    // 복사가 막힌 곳에서는 직접 옮길 수 있게 주소를 보여 준다
    $('copy').hidden = false;
    $('copy').value = url;
    $('copy').focus();
    $('copy').select();
    $('note').textContent = '이 주소를 복사해 보내 주세요';
  }
}
$('give').onclick = give;
$('keep').onclick = unsend;
$('send').onclick = () => send(true, $('send'));
$('plainly').onclick = () => send(false, $('plainly'));
$('name').oninput = () => box.write(cleanName($('name').value));
for (const [id, most] of [['name'], ['from'], ['word', WORD]]) $(id).onchange = () => (($(id).value = cleanName($(id).value, most)), weigh()); // prettier-ignore

// 주소에 그릇이 담겨 있으면 꺼낸다. 내가 빚은 것이면 바로, 받은 것이면 묶인 상자로
export function arrive() {
  const text = location.hash.slice(1);
  if (!/^v\d/.test(text)) return false;
  const gift = decode(text);
  hush();
  cooled();
  state.take = state.hands = state.grown = state.parcel = null;
  state.got = state.spoken = false;
  $('said').hidden = $('how').hidden = true;
  box.pose(null);
  if (!gift) {
    state.fired = false;
    become(lump);
    enter('broken');
    return true;
  }
  state.spoken = gift.spoken;
  state.goal = born(gift.voice);
  Object.assign(now, copy(state.goal));
  state.from = null;
  state.hand = 9;
  [state.fired, state.glaze, state.trim, state.dry, state.turning, state.settled] = [true, 1, 1, 1, 0, false];
  speed.H = 0;
  speed.R.fill(0);
  speed.T.fill(0);
  U.coat.value.set(0, 0, 0, 0);
  plain(gift.glaze);
  U.absorb.value.set(...deco.glaze.absorb);
  U.base.value.set(...deco.glaze.base);
  U.special.value.set(...deco.glaze.special);
  U.warm.value = deco.glaze.warm;
  show();
  paint.load(gift.strokes, pot.mesh.contour);
  cam.toZoom = 1;
  cam.toPitch = 11.5;
  offer('knock', true);
  offer('after', true);
  if (history.state?.mine) {
    enter('fired');
    return true;
  }
  state.got = true;
  box.write(gift.name);
  wrap(0, 0);
  $('whom').textContent = gift.name ? `${gift.name}에게` : '그릇이 도착했어요';
  $('by').textContent = gift.from ? `${gift.from} 드림` : '';
  $('said').textContent = gift.word;
  $('said').hidden = !gift.word;
  $('how').textContent = `${gift.from ? `${gift.from}의 ` : ''}${gift.spoken ? '목소리로 빚은' : '손으로 빚은'} 그릇이에요`;
  $('how').hidden = !gift.spoken && !gift.from;
  enter('gift');
  return true;
}
