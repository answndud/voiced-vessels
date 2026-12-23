// 단계 바꾸기와 화면의 글, 단추.
// start 흙덩이 → ask 마이크를 기다림 → listen / hands 빚기 → tidy 손질 → done → glaze 유약 → kiln 가마 → fired ⇄ deco 꾸미기, fired ⇄ send 선물하기
// 받은 주소로 열면: gift 묶인 상자 → open 여는 중 → fired. 주소가 깨졌으면 broken
import { camera, canvas } from './stage.js';
import { clay } from './keep.js';
import { clamp } from './util.js';
import { deco, sound } from './world.js';
import { cam } from './view.js';
import { state } from './state.js';

export const main = document.querySelector('main'),
  $ = id => document.getElementById(id);
export function enter(next) {
  const held = main.contains(document.activeElement); // 누른 단추가 사라지면 키보드의 자리도 다음 화면으로 옮긴다
  state.phase = next;
  $('why').textContent = '';
  state.waited = 0;
  main.dataset.phase = next;
  state.settled = false;
  sound.hold(['ask', 'listen', 'hands'].includes(next)); // 빚는 동안 작업실은 귀를 기울인다
  for (const box of main.children) {
    const on = box.dataset.for.split(' ').includes(next);
    box.classList.toggle('shown', on);
    box.inert = !on; // 사라지는 중인 단추가 한 번 더 눌리지 않게 한다
  }
  clear();
  if (held) (main.querySelector('.shown') || canvas).focus({ preventScroll: true });
  if (next === 'start') $('resume').hidden = !clay.read();
  document.body.classList.toggle('got', state.got);
  $('anew').classList.toggle('main', state.got);
  $('anew').textContent = state.got ? '나도 빚기' : '새로 빚기';
  $('knock').textContent = state.got ? '톡 쳐 보세요' : '톡 치거나 위아래로 훑어 보세요';
  document.body.classList.toggle('shaping', next === 'hands');
  document.body.classList.toggle('drawing', next === 'deco' && deco.drawing);
  canvas.setAttribute(
    'aria-label',
    next === 'hands'
      ? '손으로 빚는 중. 위쪽 화살표로 올리고 좌우 화살표로 폭을 바꾸고 Enter로 끝냅니다'
      : next === 'fired'
        ? '물레 위의 구운 그릇. 화살표 키로 돌려 보고 Enter로 쳐 볼 수 있습니다'
        : ['gift', 'send'].includes(next)
          ? '물레 위에 놓인, 끈으로 묶은 나무 상자'
          : '아침 햇빛이 드는 창가, 물레 위의 흙. 화살표 키로 돌려 볼 수 있습니다',
  );
  if (next === 'listen' || next === 'hands') {
    cam.toZoom = 1;
    canvas.focus({ preventScroll: true });
  }
}
// 글이 시작하는 높이를 재어 그릇이 그 위에 머물게 한다
export function clear() {
  const words = main.querySelector('.shown');
  if (!words || ['glaze', 'kiln', 'open'].includes(state.phase)) return void (cam.toLift = 0);
  const top = words.getBoundingClientRect().top / innerHeight;
  cam.toLift = camera.aspect > 1.05 ? 0 : clamp(0.73 - (state.phase === 'deco' ? 0.06 : 0) - top, 0, 0.2);
}
export function say(text) {
  if (text) $('hint').textContent = text;
  $('hint').classList.toggle('away', !text);
}
export function say2(text) {
  if (text) $('which').textContent = text;
  $('which').classList.toggle('away', !text);
}
export const offer = (id, on) => {
  $(id).classList.toggle('away', !on);
  if (id === 'heat') $(id).disabled = !on;
};
export const setSound = on => {
  sound.set(on);
  $('sound').setAttribute('aria-pressed', sound.on);
  $('sound').textContent = sound.on ? '소리 끄기' : '소리 켜기';
};
$('sound').onclick = () => {
  state.muted = sound.on;
  setSound(!sound.on);
};
