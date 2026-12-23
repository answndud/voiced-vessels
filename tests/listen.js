// 만든 소리로 분석을 검사한다. 브라우저 없이 몇 초: npm test
import { createEar, createTake, HOP, mend, SHORTEST, voiceOf } from '../src/listen.js';
import { FREE, PARTS, POINTS, random, rising, ROWS, section, vessel, voiceFromWidths } from '../src/shape.js';

let failed = 0;
const ok = (name, value, note = '') => {
  if (!value) failed++;
  console.log(value ? '통과' : '실패', name, note);
};
const middle = list => [...list].sort((a, b) => a - b)[list.length >> 1];
const semi = f => 69 + 12 * Math.log2(f / 440);

// 목소리 비슷한 소리: 배음이 있는 소리에 잡음을 깐다
export function make(rate, seconds, { f = () => 0, loud = () => 1, hiss = () => 0, noise = 0.0006, seed = 1 }) {
  const rnd = random(seed),
    out = new Float32Array(Math.round(rate * seconds));
  let turn = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / rate,
      hz = f(t);
    turn += hz / rate;
    let v = 0;
    if (hz) for (let k = 1; k < 9; k++) v += Math.sin(6.28318 * turn * k + k) / k ** 1.3;
    out[i] = v * 0.08 * loud(t) + (rnd() - 0.5) * (noise * 2 + hiss(t) * 0.12);
  }
  return out;
}
function run(sound, rate = 48000) {
  const ear = createEar(rate),
    take = createTake(),
    n = Math.round(rate * HOP),
    all = [];
  for (let i = 0; i + n <= sound.length; i += n) {
    const f = ear.hear(sound.slice(i, i + n));
    all.push(f);
    if (!take.over) take.add(f);
  }
  return { all, take, ear };
}
const speak = t => t > 0.5; // 앞의 0.5초는 조용하다

const off15 = [];
for (const rate of [44100, 48000, 16000])
  for (const hz of [82, 150, 233, 440, 880]) {
    const { take } = run(make(rate, 1.6, { f: t => (speak(t) ? hz : 0) }), rate);
    const p = take.frames.map(f => f.pitch).filter(p => p !== null),
      off = p.length ? Math.abs(middle(p) - semi(hz)) : 99;
    if (off > 0.25 || p.length < 40) off15.push(`${rate}/${hz}: ${off.toFixed(2)}`);
  }
ok('순음 15가지(표본율 3가지)의 높이가 0.25반음 안', !off15.length, off15.join());
{
  const { take } = run(make(48000, 2.5, { f: t => (speak(t) ? 150 * 2 ** ((t - 0.5) / 2) : 0) }));
  const p = take.frames.map(f => f.pitch).filter(p => p !== null);
  ok('한 옥타브 미끄러지는 음을 따라감', Math.abs(p.at(-3) - p[3] - 11) < 1.2, `${(p.at(-3) - p[3]).toFixed(1)}반음`);
}
{
  const straight = voiceOf(run(make(48000, 3, { f: t => (speak(t) ? 220 : 0) })).take),
    shaken = voiceOf(run(make(48000, 3, { f: t => (speak(t) ? 220 * 2 ** ((0.7 * Math.sin(t * 34)) / 12) : 0) })).take);
  ok(
    '떨리는 음에만 물결이 생김',
    Math.max(...straight.wobble) < 0.05 && middle(shaken.wobble) > 0.5,
    `${middle(shaken.wobble).toFixed(2)}`,
  );
}
{
  const { take } = run(make(48000, 3, { hiss: t => (speak(t) ? 0.4 + 0.3 * Math.sin(t * 9) : 0) }));
  const v = voiceOf(take);
  ok(
    '속삭임: 음높이 없이도 그릇이 됨',
    take.seconds > 1 && v.pitch.every(p => p === null) && middle(v.breath) > 0.6,
    `${take.seconds.toFixed(1)}초`,
  );
}
{
  ok('침묵에서는 자라지 않음', run(make(48000, 12, {})).take.seconds === 0);
  ok('처음부터 시끄러운 곳에서도 저절로 자라지 않음', run(make(48000, 12, { noise: 0.03 })).take.seconds === 0);
  const fan = run(make(48000, 12, { hiss: t => (t > 3 ? 0.5 : 0) })).take.seconds;
  ok('선풍기를 켜도 1초 안에 멈춤', fan < 1, `${fan.toFixed(2)}초`);
  const over = run(make(48000, 6, { noise: 0.012, f: t => (t > 2 && t < 4 ? 200 : 0) })).take.seconds;
  ok('시끄러운 곳에서 말한 만큼만 자람', over > 1.7 && over < 2.3, `${over.toFixed(2)}초`);
  const click = make(48000, 3, {});
  for (let i = 0; i < 60; i++) click[72000 + i] = 0.6 * (i % 2 ? 1 : -1);
  ok('딸깍 소리에는 자라지 않음', run(click).take.seconds < 0.07, `${run(click).take.seconds.toFixed(2)}초`);
  const hum = run(make(48000, 14, { f: t => (speak(t) ? 180 : 0) })).take;
  ok('쉬지 않고 흥얼거리면 12초에 끝남', hum.over && hum.seconds === 12);
}
{
  const two = run(make(48000, 5, { f: t => ((t > 0.5 && t < 1.2) || (t > 1.9 && t < 2.6) ? 200 : 0) })).take;
  ok('쉬는 동안은 높이를 쓰지 않고 자국만 남음', two.seconds < 1.65 && two.pauses.length === 1, `${two.seconds.toFixed(2)}초`);
  ok('말을 마치고 1.6초 뒤에 끝남', two.over);
  const short = run(make(48000, 4, { f: t => (t > 0.5 && t < 0.65 ? 200 : 0) })).take;
  ok('너무 짧은 소리에는 끝나지 않음', !short.over && short.seconds < SHORTEST);
}
ok(
  '옥타브를 잘못 짚은 값을 고침',
  mend([...Array(9).fill(50), 62, 38, ...Array(9).fill(50)]).every(p => p === 50),
);
{
  // 공평함: 낮은 목소리와 높은 목소리, 큰 소리와 작은 소리
  const talk = (up, gain) =>
    vessel(
      voiceOf(
        run(
          make(48000, 3.4, {
            noise: 0.0003,
            f: t => (speak(t) ? up * 2 ** ((4 * Math.sin(t * 3)) / 12) : 0),
            loud: t => gain * (0.35 + 0.3 * Math.sin(t * 5)),
          }),
        ).take,
      ),
    );
  const base = talk(130, 1),
    gap = s => Math.max(...s.R.map((r, i) => Math.abs(r - base.R[i])));
  const [high, soft] = [gap(talk(260, 1)), gap(talk(130, 0.3))];
  ok('한 옥타브 높은 목소리도 거의 같은 그릇', high < 0.35, `${high.toFixed(2)}cm`);
  ok('작은 목소리도 거의 같은 그릇', soft < 0.35, `${soft.toFixed(2)}cm`);
}

/* ---------- 솟는 중의 모양 ---------- */
{
  let bad = [],
    flat = 0,
    leap = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const rnd = random(seed * 77),
      long = 0.4 + rnd() * 11.6,
      laid = [];
    let q = 1;
    for (let i = 0; i < long / HOP; i++) laid.push([(q += (0.5 + 1.1 * rnd() - q) * 0.24), rnd(), rnd()]);
    const cells = Array.from({ length: 48 }, () => 0.5 + rnd()),
      to = vessel({ seconds: 3 + rnd() * 9, ...voiceFromWidths(cells), breath: cells.map(() => 0), wobble: cells.map(rnd), seed });
    let was = null;
    const look = (s, tag) => {
      const c = section(s, 0);
      if (![...c.r, ...c.y, ...c.nr, ...s.R].every(Number.isFinite) || Math.min(...s.R) < 1.2 || Math.min(...c.r) < -1e-6)
        bad.push(`${seed}${tag}`);
      if (s.floor > s.H - 0.3) bad.push(`${seed}${tag}바닥`);
      for (let i = 1; i < ROWS; i++)
        flat = Math.max(flat, (Math.atan(Math.abs(s.R[i] - s.R[i - 1]) / ((s.H - 0.75) / (ROWS - 1))) * 180) / Math.PI);
      if (was) leap = Math.max(leap, Math.abs(s.H - was.H), ...s.R.map((r, i) => Math.abs(r - was.R[i])));
      was = s;
    };
    for (let t = 0; t <= laid.length; t += 3) look(rising(t * HOP, laid.slice(0, t)), `t${t}`);
    for (let u = 0; u <= 1.0001; u += 1 / 36) look(rising(long, laid, to, Math.min(1, u)), `u${u.toFixed(2)}`);
    const end = rising(long, laid, to, 1);
    if (Math.max(...end.R.map((r, i) => Math.abs(r - to.R[i]))) > 0.02 || Math.abs(end.H - to.H) > 1e-9) bad.push(`${seed}끝`);
  }
  ok('솟는 60가지 과정에서 벽이 온전하고 끝 모양에 정확히 닿음', !bad.length, bad.slice(0, 5).join());
  ok('솟는 중에도 벽이 62도보다 눕지 않음', flat < 62.1, `${flat.toFixed(1)}도, 한 장면에 가장 큰 변화 ${leap.toFixed(2)}cm`);
}
{
  const want = Array.from({ length: 48 }, (_, i) => 1 + 0.35 * Math.sin(i / 8));
  const s = vessel({ seconds: 8, ...voiceFromWidths(want), breath: [0], wobble: [0], seed: 3 });
  let off = 0;
  for (let i = 40; i < 118; i++) off = Math.max(off, Math.abs(s.R[i] / 5.7 - want[Math.round((i / 127) * 47)]));
  ok('손으로 정한 폭이 그대로 그릇이 됨', off < 0.12, off.toFixed(3));
}
/* ---------- 자유도 '상' ---------- */
{
  const bad = [];
  let moved = 0,
    thin = 9,
    kept = 0;
  for (let seed = 1; seed <= 120; seed++) {
    const rnd = random(seed * 131),
      t = 0.4 + rnd() * 11.6,
      laid = [];
    let q = 1,
      want = 1;
    for (let i = 0; i < t / HOP; i++) {
      if (rnd() < 0.05) want = FREE.min + rnd() * (FREE.max - FREE.min); // 아무렇게나 확확 바꾼다
      laid.push([(q += (want - q) * 0.4), rnd(), rnd()]);
    }
    const frames = laid.map(() => ({ db: -20 - rnd() * 20, pitch: rnd() < 0.7 ? 45 + rnd() * 20 : null, clarity: 0.9, hiss: rnd() * 0.3 }));
    const to = vessel(voiceOf({ frames, laid, free: true })),
      seen = rising(laid.length * HOP, laid, null, 0, true);
    moved = Math.max(moved, seen.R.reduce((s, r, i) => s + Math.abs(r - to.R[i]), 0) / ROWS, Math.abs(seen.H - to.H));
    kept = Math.max(kept, Math.max(...to.R) - Math.min(...to.R));
    for (const s of [seen, to, rising(laid.length * HOP, laid, to, 0.5, true), rising(laid.length * HOP, laid, to, 1, true)]) {
      const c = section(s, 0),
        out = PARTS.foot + PARTS.outer;
      if (![...c.r, ...c.y, ...c.nr, ...c.ny].every(Number.isFinite) || Math.min(...c.r) < -1e-6) bad.push(seed);
      // 안쪽 벽의 점마다 바깥벽까지의 가장 짧은 거리
      for (let k = out + PARTS.lip + 2; k < POINTS; k += 2) {
        let near = 9;
        for (let i = 1; i < out; i++) near = Math.min(near, Math.hypot(c.r[i] - c.r[k], c.y[i] - c.y[k]));
        thin = Math.min(thin, near);
        const i = s.R.findIndex((_, n) => 0.75 + (n * (s.H - 0.75)) / (ROWS - 1) >= c.y[k]);
        if (i > 0 && c.r[k] > Math.max(s.R[i], s.R[i - 1])) bad.push(`${seed}뚫림`);
      }
    }
  }
  ok(
    '자유도 상: 아무렇게나 빚은 120개도 벽이 찢어지거나 뚫리지 않음',
    !bad.length && thin > 0.2,
    `${[...new Set(bad)].slice(0, 6)} 가장 얇은 곳 ${thin.toFixed(2)}cm`,
  );
  ok(
    '자유도 상: 빚은 모양이 거의 그대로 남음',
    moved < 0.35,
    `평균 차이가 가장 큰 것도 ${moved.toFixed(2)}cm, 굴곡은 최대 ${kept.toFixed(1)}cm`,
  );
}
/* ---------- 나선 홈과 울림 ---------- */
{
  const { GROOVE, SAMPLES, vessel } = await import('../src/shape.js'),
    { body, noteAt, struck } = await import('../src/ring.js');
  let worst = 0,
    broken = 0;
  for (const s of SAMPLES.map(vessel)) {
    if (s.G.length !== GROOVE || !s.G.every(v => v >= 0 && v <= 1)) broken++;
    const usual = [...s.tune].sort((a, b) => a - b)[s.tune.length >> 1],
      home = noteAt(s, s.tune.indexOf(usual) / (s.tune.length - 1));
    for (let i = 0; i < s.tune.length; i++) {
      const far = noteAt(s, i / (s.tune.length - 1)) - home - Math.max(-13, Math.min(13, (s.tune[i] - usual) * 1.25));
      worst = Math.max(worst, Math.abs(far));
    }
    for (const fired of [true, false]) {
      const w = struck(48000, { midi: noteAt(s, 0.5), ...body(s), fired });
      if (!w.every(Number.isFinite) || w.reduce((a, b) => Math.max(a, Math.abs(b)), 0) > 0.6 || Math.abs(w[w.length - 1]) > 0.001) broken++;
    }
  }
  ok('홈과 울림에 잘못된 값이 없음', !broken, `${broken}`);
  ok('울림이 말의 오르내림에서 반음 두 개 안쪽으로만 벗어남', worst < 2, `${worst.toFixed(2)}반음`);
  const hush = vessel({ ...SAMPLES[0], pitch: SAMPLES[0].pitch.map(() => null) });
  ok('속삭임도 높이마다 음이 다름', Math.abs(noteAt(hush, 0.05) - noteAt(hush, 0.55)) > 1);
}
// 유약 붓는 소리와 붓질: 잘못된 값이 없고, 시작과 끝이 끊기지 않는다
{
  const { pouring, swish, whisper } = await import('../src/craft.js'),
    peak = w => w.reduce((m, v) => Math.max(m, Math.abs(v)), 0),
    energy = (w, a, b) => w.subarray(Math.floor(w.length * a), Math.floor(w.length * b)).reduce((m, v) => m + v * v, 0);
  const brush = whisper(48000, 3.7, random(3));
  let broken = 0,
    loudest = 0;
  for (let i = 0; i < 12; i++) {
    const rnd = random(i + 1);
    for (const w of [pouring(48000, 1.6, rnd), swish(48000, 0.5, rnd)]) {
      loudest = Math.max(loudest, peak(w));
      if (!w.every(Number.isFinite) || Math.abs(w[0]) > 0.01 || Math.abs(w[w.length - 1]) > 0.01) broken++;
    }
    const one = swish(48000, 0.5, rnd);
    if (energy(one, 0.2, 0.6) < 4 * energy(one, 0.8, 1)) broken++;
  }
  // 잘게 끊기면 타자기처럼 들린다: 20ms마다 잰 크기가 이웃과 얼마나 다른지 본다
  const loud = [];
  for (let i = 0; i + 960 <= brush.length; i += 960) loud.push(Math.sqrt(brush.subarray(i, i + 960).reduce((m, v) => m + v * v, 0) / 960));
  const jump = loud.slice(1).reduce((m, v, i) => m + Math.abs(v - loud[i]), 0) / loud.reduce((m, v) => m + v, 0);
  ok('그리는 붓 소리가 잘게 끊기지 않음', jump < 0.16 && Math.min(...loud) > 0.4 * middle(loud), `이웃 차이 ${jump.toFixed(3)}`);
  ok(
    '붓는 소리와 붓질에 잘못된 값이 없음',
    !broken && loudest < 0.95 && brush.every(Number.isFinite) && peak(brush) < 0.95 && Math.abs(brush[0] - brush[brush.length - 1]) < 0.1,
    `${broken}, 가장 큰 값 ${loudest.toFixed(2)}`,
  );
}
console.log(failed ? `${failed}개 실패` : '모두 통과');
process.exitCode = failed ? 1 : 0;
