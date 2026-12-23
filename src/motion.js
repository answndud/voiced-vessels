// 흙의 움직임. 지금 모양(now)이 바라는 모양(state.goal)을 따라간다.
import { BURN } from './kiln.js';
import { shadeUnder } from './stage.js';
import { ROWS, SAMPLES, floorOf, rising, vessel } from './shape.js';
import { settleVoice } from './code.js';
import { clamp, ease, mix } from './util.js';
import { U, pot } from './world.js';
import { state } from './state.js';

// 주소에 담기는 줄인 값에서 그릇을 만든다. 그래야 빚은 사람과 받은 사람이 똑같은 그릇을 본다
export function born(voice) {
  const kept = settleVoice(voice);
  return Object.assign(vessel(kept), { voice: kept });
}
export const shapes = SAMPLES.map(born),
  lump = rising(0); // 처음 흙덩이
state.goal = lump;
export const copy = g => ({
  H: g.H,
  R: g.R.slice(),
  T: g.T.slice(),
  W: g.W.slice(),
  B: g.B.slice(),
  G: g.G.slice(),
  lean: g.lean.slice(),
  floor: floorOf(g),
});
export const now = copy(state.goal);
// 높이마다 용수철이 하나씩 있다. 손길이 아래에서 위로 지나가면 그 높이부터 새 모양으로 끌려간다
export const speed = { H: 0, R: new Float64Array(ROWS), T: new Float64Array(ROWS) };

// 빚는 중에는 소리와 손이 정한 모양을 바로 따라간다. 용수철보다 빨라 늦게 느껴지지 않는다
export function follow(dt) {
  const k = 1 - Math.exp(-dt * 26),
    slow = 1 - Math.exp(-dt * 14);
  const to = state.goal;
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
  state.glaze = Math.max(0, state.glaze - dt / 0.55);
  state.dry = Math.max(0, state.dry - dt / 0.55);
  state.trim += (0 - state.trim) * (1 - Math.exp(-dt * 4));
  state.settled = false;
}
export function show() {
  U.wet.value = 1 - ease(clamp(Math.max(state.dry, state.glaze * 2.4), 0, 1));
  U.seed.value = (state.goal.seed % 997) / 97;
  // 듣고 있을 때는 숨 쉬듯 조금 부풀고, 소리가 들리는 순간 맨 위부터 떨린다
  let seen = now;
  if (state.breathing > 0.001 || state.pulse > 0.001) {
    const swell = state.breathing * 0.011 * Math.sin(U.time.value * 2.3);
    seen = { ...now, H: now.H * (1 - swell * 0.7), R: now.R.map((r, i) => r * (1 + swell + 0.05 * state.pulse * (i / (ROWS - 1)) ** 5)) };
  }
  // 색은 위에서부터 드러난다
  pot.update(seen, ease(state.trim), (h, inside) =>
    Math.max(
      0.41 * ease(clamp(state.dry * 1.6 - 0.6 * (1 - h), 0, 1)),
      ease(clamp(state.glaze * 1.75 - (inside ? 0.35 + 0.4 * (1 - h) : 0.75 * (1 - h)), 0, 1)),
    ),
  );
  shadeUnder(U);
}
export function settle(dt) {
  const moving = state.hand < 2.2;
  if (moving) state.hand += dt / 1.05;
  let motion = 0;
  const spring = (x, v, to, w, z) => {
    const a = (to - x) * w * w - 2 * z * w * v;
    v += a * dt;
    return [x + v * dt, v];
  };
  [now.H, speed.H] = spring(
    now.H,
    speed.H,
    moving ? mix(state.from.H, state.goal.H, ease(clamp((state.hand + 0.1) / 1, 0, 1))) : state.goal.H,
    7,
    0.92,
  );
  motion += Math.abs(now.H - state.goal.H) + Math.abs(speed.H);
  for (let i = 0; i < ROWS; i++) {
    const h = i / (ROWS - 1),
      pass = ease(clamp((state.hand - h * 0.85) / 0.4, 0, 1));
    // 손길 바로 위는 조이고 아래는 부풀어, 흙이 밀려 올라가는 것처럼 보인다
    const d = (h - (state.hand - 0.12) / 0.85) / 0.13,
      squeeze = moving ? Math.exp(-d * d) * d * Math.min(1, h * 6) * Math.min(1, (1 - h) * 9 + 0.25) : 0;
    const to = mix(state.from ? state.from.R[i] : state.goal.R[i], state.goal.R[i], pass) * (1 - 0.07 * squeeze);
    [now.R[i], speed.R[i]] = spring(now.R[i], speed.R[i], moving ? to : state.goal.R[i], 11, 0.8);
    [now.T[i], speed.T[i]] = spring(
      now.T[i],
      speed.T[i],
      mix(state.from ? state.from.T[i] : state.goal.T[i], state.goal.T[i], pass) * (1 + 0.25 * Math.max(0, squeeze)),
      9,
      0.95,
    );
    const k = 1 - Math.exp(-dt * 5 * pass);
    now.W[i] += (state.goal.W[i] - now.W[i]) * k;
    now.B[i] += (state.goal.B[i] - now.B[i]) * k;
    motion += Math.abs(speed.R[i]) * 0.05 + Math.abs(now.R[i] - state.goal.R[i]) * 0.05;
  }
  const cut = 1 - Math.exp(-dt * 4);
  for (let i = 0; i < now.G.length; i++) now.G[i] += (state.goal.G[i] - now.G[i]) * cut;
  now.floor +=
    (mix(state.from ? state.from.floor : floorOf(state.goal), floorOf(state.goal), ease(clamp(state.hand / 1.2, 0, 1))) - now.floor) *
    (1 - Math.exp(-dt * 12));
  for (let i = 0; i < 4; i++) now.lean[i] += (state.goal.lean[i] - now.lean[i]) * (1 - Math.exp(-dt * 3));
  const to = state.fired && state.hand > 1.75 ? 1 : 0;
  if (to > state.glaze) state.glaze = Math.min(to, state.glaze + dt / (state.kiln ? 1.1 : 2.6));
  else state.glaze = Math.max(to, state.glaze - dt / (moving ? 0.55 : 1.9));
  // 빚은 모습은 유약을 입힐 때까지 그대로 둔다. 마르고 굽이 깎이는 것은 가마가 다 덮은 뒤의 일이다
  const parched = state.fired || state.kiln?.t > BURN.down ? 1 : 0,
    pace = state.kiln?.quick ? 7 : 1;
  state.dry = parched > state.dry ? Math.min(1, state.dry + (dt * pace) / 1.7) : Math.max(parched, state.dry - dt / 0.6);
  state.trim += ((state.dry > 0.2 ? 1 : 0) - state.trim) * (1 - Math.exp(-dt * pace * 2.2));
  const resting = !moving && motion < 0.02 && state.glaze === to && state.dry === parched && Math.abs(state.trim - parched) < 0.004;
  if (resting && state.settled) return false;
  state.settled = resting;
  if (resting) state.trim = parched;
  return true;
}
// 손길이 한 번 지나가며 다른 모양이 된다
export function become(shape) {
  state.goal = shape;
  state.from = copy(now);
  state.hand = -0.12;
  state.settled = false;
}
