// 완성한 그릇을 주소에 담는다. 주소의 형식은 code.js에 있다.
import { GLAZES } from './glazes.js';
import { decode, encode } from './code.js';
import { U, deco, paint, pot } from './world.js';
import { state } from './state.js';

export const CARRY = 1800; // 메신저가 자르지 않을 만한 주소의 길이. 이보다 길면 그림을 조금씩 성기게 담는다
export function pack(name = '', painted = true, from = '', word = '') {
  const strokes = painted ? paint.strokes : [],
    kind = GLAZES.indexOf(deco.glaze),
    size = { around: U.uRmax.value * 5, long: U.uLen.value },
    gift = { voice: state.goal.voice, glaze: kind < 0 ? deco.glaze.hex : kind, name, from, word, spoken: state.spoken, strokes, size };
  let text;
  for (const loose of strokes.length ? [1, 1.7, 2.6] : [1]) {
    text = encode({ ...gift, loose });
    if (text.length <= CARRY) break;
  }
  return text;
}
// 완성한 그릇을 주소창에 남긴다. 새로고침하거나 뒤로 가도 되찾을 수 있다. mine: 상자 없이 바로 보여 준다
let kept = null; // 이미 다시 그린 마지막 붓질
export function remember() {
  if (state.got || !state.goal.voice) return;
  // 받는 사람이 볼 그림과 똑같도록, 주소에 담긴 붓질로 다시 그린다
  if (paint.strokes.length && paint.strokes.at(-1) !== kept) {
    paint.load(decode(pack()).strokes, pot.mesh.contour);
    kept = paint.strokes.at(-1);
  }
  history.replaceState({ mine: true }, '', `${location.pathname}${location.search}#${pack()}`);
}
