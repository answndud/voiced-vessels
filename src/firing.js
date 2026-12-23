// 유약의 색이 스미는 것과 가마에서 구워지는 차례.
import * as THREE from 'three';
import { BURN } from './kiln.js';
import { tone } from './stage.js';
import { GLAZES } from './glazes.js';
import { clay } from './keep.js';
import { clamp, ease, mix } from './util.js';
import { U, deco, oven, paint, plain } from './world.js';
import { cam } from './view.js';
import { enter, offer } from './stages.js';
import { remember } from './address.js';
import { state } from './state.js';

const goalOf = new THREE.Vector4();
// 색은 붓지 않고 스며들듯 바뀐다. 처음 흙덩이로 돌아가면 그림과 색도 처음으로
export function tint(dt) {
  const k = 1 - Math.exp(-dt * 5),
    to = deco.glaze;
  U.absorb.value.lerp({ x: to.absorb[0], y: to.absorb[1], z: to.absorb[2] }, k);
  U.base.value.lerp({ x: to.base[0], y: to.base[1], z: to.base[2] }, k);
  U.warm.value += (to.warm - U.warm.value) * k;
  const s = U.special.value;
  s.lerp(goalOf.fromArray(to.special), k);
  // 구운 색이 다 빠지기 전에 다음 그릇을 빚기 시작해도 앞 그릇의 그림이 따라오지 않게, 빚는 동안에도 본다
  if (
    ['start', 'ask', 'listen', 'hands', 'tidy'].includes(state.phase) &&
    state.glaze === 0 &&
    state.dry === 0 &&
    (paint.strokes.length || to !== GLAZES[1] || U.coat.value.x || U.coat.value.y)
  ) {
    U.coat.value.set(0, 0, 0, 0);
    paint.clear();
    plain();
  }
}
const FLOOR = -1.5,
  HIGH = 78;
export function burn(dt) {
  if (!state.kiln) return;
  if (state.kiln.quick && state.kiln.t < BURN.lift) dt *= 7;
  const t = (state.kiln.t += dt),
    drop = clamp(t / BURN.down, 0, 1),
    rise = clamp((t - BURN.lift) / (BURN.gone - BURN.lift), 0, 1);
  // 무거운 것답게 천천히 떠나고 천천히 내려앉는다
  const low = Math.min(ease(ease(drop)), 1 - rise ** 2.2);
  U.uBell.value = mix(HIGH, FLOOR, low);
  oven.visible = true;
  const up = ease(clamp((t - BURN.down + 0.3) / (BURN.hot - BURN.down), 0, 1)),
    down = clamp((t - BURN.lift - 0.2) / (BURN.calm - BURN.lift - 0.2), 0, 1);
  U.heat.value = up * (1 - down) ** 1.35;
  const glare = U.heat.value ** 1.5 * (t < BURN.lift ? 1 : 1 - ease(rise * 1.25));
  tone.open.value = mix(1, 0.3, glare);
  tone.fire.value = glare;
  document.body.classList.toggle('dark', glare > 0.12);
  if (t > BURN.melt && !state.fired) {
    state.fired = true;
    state.settled = false;
  }
  offer('skip', t > 2 && t < BURN.lift - 1.2 && !state.kiln.quick);
  if (state.phase === 'kiln' && t > BURN.lift) cam.toZoom = 1;
  if (state.phase === 'kiln' && t > BURN.gone + 0.4) {
    enter('fired');
    remember();
    clay.drop();
  }
  if (t >= BURN.calm) cooled();
}
export function cooled() {
  state.kiln = null;
  oven.visible = false;
  U.uBell.value = 1000;
  U.heat.value = tone.fire.value = 0;
  tone.open.value = 1;
  document.body.classList.remove('dark');
}
