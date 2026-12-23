// 모양 계산 검사. 브라우저 없이 Node만으로 1초 안팎에 끝난다: npm test
import { LIMIT, openness, PARTS, POINTS, random, ROWS, SAMPLES, section, vessel, volume, walls } from '../src/shape.js';

let failed = 0;
const ok = (name, value, note = '') => {
  if (!value) failed++;
  console.log(value ? '통과' : '실패', name, note);
};
const f = n => n.toFixed(2);

// 무작위 목소리. 조용함, 숨소리, 튀는 음, 빈 칸처럼 다루기 어려운 것도 섞는다
function voice(seed) {
  const r = random(seed * 7919 + 1),
    n = 48,
    kind = seed % 10;
  const walk = (from, step, a, b) => {
    let x = from;
    return Array.from({ length: n }, () => (x = Math.min(b, Math.max(a, x + (r() - 0.5) * step))));
  };
  const v = { seconds: 1 + r() * 14, seed, loud: walk(r(), 0.5, 0, 1), pitch: walk(0, 6, -20, 20), breath: walk(r(), 0.4, 0, 1), wobble: walk(r(), 0.6, 0, 1) }; // prettier-ignore
  if (kind === 0) v.pitch = v.pitch.map(() => null); // 속삭임
  if (kind === 1) v.pitch = v.pitch.map(p => (r() < 0.4 ? null : p)); // 군데군데 음높이가 없음
  if (kind === 2) v.loud = v.loud.map(() => (r() < 0.5 ? 0 : 1)); // 급하게 끊김
  if (kind === 3) v.pitch = v.pitch.map(() => (r() - 0.5) * 80); // 옥타브를 잘못 짚은 값
  if (kind === 4) v.loud[7] = v.pitch[9] = v.breath[3] = NaN;
  if (kind === 5) [v.loud, v.pitch] = [v.loud.map(() => 0.5), v.pitch.map(() => 3)]; // 완전히 단조로움
  return v;
}

const bad = { number: [], radius: [], slope: [], wall: [], order: [], volume: [], lean: [], open: [] };
let steep = 0,
  least = 9,
  most = 0,
  thinnest = 9;
for (let i = 0; i < 500; i++) {
  const s = vessel(voice(i)),
    c = section(s, i % 2),
    w = walls(c);
  const all = [s.H, ...s.R, ...s.T, ...s.W, ...s.B, ...s.lean, ...c.r, ...c.y, ...c.nr, ...c.ny, ...c.s, ...c.pool, ...w.out, ...w.inn];
  if (!all.every(Number.isFinite)) bad.number.push(i);
  if (Math.min(...s.R) < 2 || Math.max(...s.R) > 5.7 * LIMIT.max + 0.01) bad.radius.push(i);
  const dy = (s.H - 0.75) / (ROWS - 1);
  for (let k = 1; k < ROWS; k++) steep = Math.max(steep, Math.abs(s.R[k] - s.R[k - 1]) / dy);
  if (steep > LIMIT.slope) bad.slope.push(i);
  // 안쪽 벽은 높이마다 바깥벽보다 안에 있다. 테두리 아래에서 잰다
  for (let k = 8; k < 120; k++) {
    const gap = w.out[k] - w.inn[k];
    thinnest = Math.min(thinnest, gap);
    if (gap < 0.2) {
      bad.wall.push(i);
      break;
    }
  }
  // 바깥벽은 아래에서 위로만, 안쪽 벽은 위에서 아래로만 이어진다. 뒤집히거나 접히지 않는다
  const from = PARTS.foot,
    top = from + PARTS.outer,
    down = top + PARTS.lip;
  for (let k = from + 1; k < top; k++) if (c.y[k] <= c.y[k - 1]) bad.order.push(i);
  for (let k = down + 1; k < POINTS; k++) if (c.y[k] > c.y[k - 1] + 1e-6 || c.r[k] < 0) bad.order.push(i);
  const v = volume(s);
  least = Math.min(least === 9 ? 1e9 : least, v);
  most = Math.max(most, v);
  if (v < LIMIT.volume[0] || v > LIMIT.volume[1]) bad.volume.push(i);
  if (Math.abs(s.lean[0]) + Math.abs(s.lean[2]) > 0.01) bad.lean.push(i);
  if (i % 25 === 0 && !openness(c, w).every(a => a >= 0 && a <= 1.0001)) bad.open.push(i);
}
const none = (name, list, note) =>
  ok(name, !list.length, list.length ? `${new Set(list).size}개: ${[...new Set(list)].slice(0, 8)} ${note || ''}` : note);
none('500개: 숫자가 아닌 값 없음', bad.number);
none('500개: 반지름이 한계 안', bad.radius);
none('500개: 벽이 62도보다 눕지 않음', bad.slope, `가장 누운 곳 ${f((Math.atan(steep) * 180) / Math.PI)}도`);
none('500개: 안쪽 벽이 바깥벽을 뚫지 않음', bad.wall, `가장 얇은 곳 ${f(thinnest)}cm`);
none('500개: 벽이 접히거나 뒤집히지 않음', bad.order);
none('500개: 흙의 양이 범위 안', bad.volume, `${least | 0}~${most | 0}cm³`);
none('500개: 비대칭이 반지름의 1% 안쪽', bad.lean);
none('20개: 빛이 드는 정도가 0~1', bad.open);

// 실제 크기로 견준 두 그릇의 차이: 같은 높이에서 반지름이 평균 몇 cm 다른가(키의 차이도 더한다)
const differ = (a, b) => {
  const tall = Math.max(a.H, b.H);
  let sum = 0;
  for (let i = 0; i < 100; i++) {
    const at = s => ((i / 99) * tall > s.H ? 0 : s.R[Math.min(ROWS - 1, Math.round((((i / 99) * tall) / s.H) * (ROWS - 1)))]);
    sum += Math.abs(at(a) - at(b));
  }
  return sum / 100;
};
const closest = list => {
  let best = [99];
  list.forEach((a, i) => list.slice(i + 1).forEach((b, k) => (best = differ(a, b) < best[0] ? [differ(a, b), i, i + 1 + k] : best)));
  return best;
};
const six = closest(SAMPLES.map(vessel));
ok(
  '미리 만든 여섯 모양이 서로 다름',
  six[0] > 0.9,
  `가장 비슷한 둘도 평균 ${f(six[0])}cm 차이 (${SAMPLES[six[1]].name}, ${SAMPLES[six[2]].name})`,
);

// 서로 다른 말 열 개: 마디 수, 크기, 가락이 다른 말의 윤곽
const say = (seconds, loud, pitch, seed) => {
  const wave = (list, t) => {
    const x = t * (list.length - 1),
      i = Math.min(list.length - 2, x | 0);
    return list[i] + (list[i + 1] - list[i]) * (x - i);
  };
  return { seconds, seed, loud: Array.from({ length: 48 }, (_, i) => wave(loud, i / 47)), pitch: Array.from({ length: 48 }, (_, i) => wave(pitch, i / 47)), breath: [0.1, 0.1], wobble: [0, 0] }; // prettier-ignore
};
const words = [
  say(3, [0.6, 0.9, 0.7], [0, 3, -2], 1), // 안녕
  say(4.6, [0.7, 0.4, 0.8, 0.9, 0.5], [0, 2, 5, 3, -3], 2), // 생일 축하해
  say(6, [0.4, 0.5, 0.6, 0.7, 0.8, 0.9], [-5, -3, -1, 1, 3, 5], 3), // 올라가는 콧노래
  say(6, [0.9, 0.8, 0.7, 0.6, 0.5, 0.4], [5, 3, 1, -1, -3, -5], 4), // 내려가는 콧노래
  say(5, [0.3, 0.35, 0.3, 0.25], [0, 0, 0, 0], 5), // 속삭임
  say(9, [0.5, 0.9, 0.4, 0.9, 0.5], [0, -4, 4, -4, 0], 6),
  say(12, [0.8, 0.3, 0.3, 0.8, 0.9], [-3, 5, 6, 0, -5], 7),
  say(3.4, [1, 1, 0.9], [-4, -5, -6], 8), // 짧고 굵은 외침
  say(8, [0.2, 0.3, 0.9, 1, 0.3], [4, 3, -4, -6, 5], 9),
  say(10.5, [0.9, 1, 0.6, 0.3, 0.2], [-4, -5, 0, 6, 7], 10),
].map(vessel);
const ten = closest(words);
ok('서로 다른 말 열 개의 모양이 서로 다름', ten[0] > 0.6, `가장 비슷한 둘도 평균 ${f(ten[0])}cm 차이`);

// 공평함: 한 옥타브 높은 사람이 같은 가락을 내도 같은 그릇
let apart = 0;
for (let i = 0; i < 60; i++) {
  const v = voice(i * 10 + 6 + (i % 4)),
    high = { ...v, pitch: v.pitch.map(p => (p === null ? null : p + 12)) };
  apart = Math.max(apart, differ(vessel(v), vessel(high)));
}
ok('한 옥타브 높은 목소리도 같은 모양', apart < 0.02, `차이 ${apart.toExponential(1)}cm`);

// 같은 자료는 언제나 같은 그릇
const print = s => [s.H, ...s.R, ...s.T, ...s.W, ...s.lean].join();
ok(
  '같은 자료는 같은 그릇',
  SAMPLES.every(s => print(vessel(s)) === print(vessel(structuredClone(s)))),
);

// 모양 사이를 옮겨 가는 도중에도 온전한 그릇이다
let torn = 0;
const list = SAMPLES.map(vessel);
for (const a of list)
  for (const b of list)
    for (const t of [0.25, 0.5, 0.75]) {
      const m = k => a[k].map((x, i) => x + (b[k][i] - x) * t),
        s = { H: a.H + (b.H - a.H) * t, R: m('R'), T: m('T'), W: m('W'), B: m('B'), lean: a.lean },
        w = walls(section(s, 0.5));
      for (let k = 8; k < 120; k++) if (!(w.out[k] - w.inn[k] > 0.2)) torn++;
    }
ok('바뀌는 도중에도 벽이 온전함', torn === 0);

console.log(failed ? `${failed}개 실패` : '모두 통과');
process.exit(failed ? 1 : 0);
