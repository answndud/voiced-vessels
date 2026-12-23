// 값 → 모양. 화면과 브라우저 기능을 전혀 쓰지 않는 순수 계산이다. 길이는 모두 cm.
// 같은 자료는 언제나 같은 그릇이 된다(Math.random을 쓰지 않는다).

export const ROWS = 128; // 옆모습의 높이 칸
export const LIMIT = {
  min: 0.38,
  max: 1.75,
  slope: Math.tan((62 * Math.PI) / 180),
  volume: [230, 600],
  thin: 0.32,
  thick: 0.72,
  clay: 520,
};
export const FOOT = 0.75; // 굽 높이
const R0 = 5.7;

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const ease = t => t * t * (3 - 2 * t);
export const random = seed => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// 칸 사이를 부드럽게 잇는다(Catmull-Rom)
function sample(list, t) {
  const x = clamp(t, 0, 1) * (list.length - 1),
    i = Math.min(list.length - 2, Math.floor(x)),
    f = x - i,
    p = k => list[clamp(k, 0, list.length - 1)];
  const [a, b, c, d] = [p(i - 1), p(i), p(i + 1), p(i + 2)];
  return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
}
function blur(list, sigma) {
  const reach = Math.ceil(sigma * 3),
    out = new Float64Array(list.length);
  for (let i = 0; i < list.length; i++) {
    let sum = 0,
      total = 0;
    for (let k = -reach; k <= reach; k++) {
      const w = Math.exp((-k * k) / (2 * sigma * sigma));
      sum += list[clamp(i + k, 0, list.length - 1)] * w;
      total += w;
    }
    out[i] = sum / total;
  }
  return out;
}
const median = list => {
  const s = list.filter(Number.isFinite).sort((a, b) => a - b);
  return s.length ? s[s.length >> 1] : 0;
};
// 크게 오르내린 횟수. 작은 떨림은 세지 않는다
function bends(R, least = 0.22) {
  let count = 0,
    way = 0,
    edge = R[0];
  for (const r of R) {
    if (way >= 0 ? r > edge : r < edge) edge = r;
    else if (Math.abs(r - edge) > least) {
      if (way) count++;
      way = r > edge ? 1 : -1;
      edge = r;
    }
  }
  return count;
}
// 말은 음절마다 출렁인다. 그대로 쓰면 울퉁불퉁하기만 하므로, 큰 흐름(벌어짐, 배부름, 허리…) 서너 개만 골라 또렷하게 살린다
function calmed(raw, seconds) {
  const first = blur(raw, 6.5),
    most = seconds < 5.5 ? 1 : seconds < 8 ? 2 : 3;
  if (bends(first, 0.12) <= most) return first;
  const n = first.length,
    mean = l => l.reduce((a, b) => a + b, 0) / l.length,
    wide = (l, m = mean(l)) => Math.sqrt(mean(l.map(v => (v - m) ** 2))),
    middle = mean(first),
    R = new Float64Array(n);
  for (let k = 1; k <= most + 2; k++) {
    let a = 0;
    for (let i = 0; i < n; i++) a += ((raw[i] - middle) * Math.cos((Math.PI * k * (i + 0.5)) / n) * 2) / n;
    a /= 1 + (k / (most + 2.2)) ** 6;
    for (let i = 0; i < n; i++) R[i] += a * Math.cos((Math.PI * k * (i + 0.5)) / n);
  }
  const gain = (clamp(1.25 * wide(first), 0.16 * R0, 0.25 * R0) / (wide(R, 0) || 1)) * (seconds < 4.5 ? 0.9 : 1);
  return R.map(r => clamp(mix(R0, middle, 0.8) + r * Math.min(gain, 5), R0 * LIMIT.min, R0 * LIMIT.max));
}
// 음높이가 없는 칸(null, NaN)은 앞뒤를 잇는다
function fill(list) {
  const known = [];
  list.forEach((v, i) => v !== null && Number.isFinite(v) && known.push(i));
  if (!known.length) return list.map(() => 0);
  return list.map((v, i) => {
    if (v !== null && Number.isFinite(v)) return v;
    const after = known.findIndex(k => k > i);
    if (after < 0) return list[known.at(-1)];
    if (after === 0) return list[known[0]];
    const a = known[after - 1],
      b = known[after];
    return mix(list[a], list[b], (i - a) / (b - a));
  });
}
const tidy = (list, a, b, otherwise) => Array.from(list, v => (Number.isFinite(v) ? clamp(v, a, b) : otherwise));

/* ---------- 소리 낸 시간과 높이 ---------- */
export const CELLS = 48;
export const GROOVE = 192; // 나선 홈에 담는 소리의 크기. 바닥에서 입구까지 높이 순서
export const TURNS = 9; // 홈이 감아 오르는 바퀴 수
export const LONGEST = 12;
// 짧은 말도 그릇다운 키를 얻도록 처음에 빨리, 뒤로 갈수록 천천히 오른다. t와 결과는 0~1
export const riseAt = t => clamp(t, 0, 1) ** 0.6;
riseAt.back = h => clamp(h, 0, 1) ** (1 / 0.6);
export const LUMP = 6.6; // 처음 흙덩이의 높이
export const tallAt = t => LUMP + 19.4 * Math.sqrt(clamp(t / LONGEST, 0, 1));
tallAt.back = H => clamp((H - LUMP) / 19.4, 0, 1) ** 2 * LONGEST;
// 그 키가 나오도록 vessel에 넘길 길이
export const secondsFor = t => 3 + 9 * clamp((tallAt(t) - 9) / 17, 0, 1) ** (1 / 0.92);

// voice: { seconds, pitch[](반음, 절대값이어도 된다. 소리가 없으면 null), loud[] 0~1, breath[] 0~1, wobble[] 0~1, marks[] 숨 쉰 높이 0~1(없어도 된다), seed, free 자유도 '상'인지 }
export function vessel(voice) {
  const shape = voice.gentle ? gentleVessel(voice) : voice.free ? rawVessel(voice) : fairVessel(voice);
  shape.G = grooveOf(voice);
  // 치면 나는 가락(반음). 속삭임처럼 음높이가 거의 없으면 크고 작음이 가락이 된다
  const known = voice.pitch.filter(p => Number.isFinite(p)).length;
  shape.tune =
    known > voice.pitch.length * 0.12
      ? Array.from(fill(Array.from(voice.pitch)))
      : voice.loud.map(l => 60 + 9 * (clamp(Number.isFinite(l) ? l : 0.5, 0, 1) - 0.5));
  return shape;
}
// 홈의 깊이 192칸. 없으면 크기 48칸에서 만든다
function grooveOf(voice) {
  const from = voice.groove || voice.loud,
    n = from.length;
  return Float32Array.from({ length: GROOVE }, (_, i) => {
    const x = clamp(((i + 0.5) / GROOVE) * n - 0.5, 0, n - 1),
      j = Math.min(n - 2, Math.floor(x)),
      v = mix(from[j], from[j + 1], x - j);
    return clamp(Number.isFinite(v) ? v : 0, 0, 1);
  });
}
function fairVessel(voice) {
  const seconds = clamp(Number.isFinite(voice.seconds) ? voice.seconds : 3, 3, 12);
  const raw = fill(Array.from(voice.pitch));
  const usual = median(raw);
  const pitch = raw.map(p => clamp(p - usual, -14, 14));
  const loud = tidy(voice.loud, 0, 1, 0.4);
  const breath = tidy(voice.breath, 0, 1, 0);
  const wobble = tidy(voice.wobble, 0, 1, 0);

  // 1. 소리 → 폭. 단조로운 목소리일수록 k가 커진다
  const push = loud.map((l, i) => 0.9 * (l - 0.5) - 0.035 * (sample(pitch, i / (loud.length - 1)) || 0));
  const mean = push.reduce((a, b) => a + b, 0) / push.length;
  const spread = Math.sqrt(push.reduce((a, b) => a + (b - mean) ** 2, 0) / push.length);
  const k = mix(1.8, 1, clamp(spread / 0.2, 0, 1));
  let R = new Float64Array(ROWS);
  for (let i = 0; i < ROWS; i++) {
    const t = i / (ROWS - 1);
    R[i] =
      R0 * clamp(1 + k * 0.9 * (sample(loud, t) - 0.5) - 0.035 * (k > 1 ? mix(1, k, 0.6) : 1) * sample(pitch, t), LIMIT.min, LIMIT.max);
  }
  // 2. 흙이 할 수 없는 급한 변화를 없앤다
  R = calmed(R, seconds);

  let H = 9 + 17 * ((seconds - 3) / 9) ** 0.92;
  // 많이 넓어지면 조금 낮아진다
  const wide = R.reduce((a, b) => a + b, 0) / ROWS / R0;
  H *= clamp(1.16 - 0.17 * wide, 0.84, 1.06);

  // 3. 바닥과 입구는 목소리와 상관없이 단정하다
  const belly = R.slice(Math.round(ROWS * 0.12), Math.round(ROWS * 0.34)).reduce((a, b) => a + b, 0) / Math.round(ROWS * 0.22);
  const base = clamp(belly * 0.6, 2.5, 4.9);
  const rise = clamp((belly - base) / (0.62 * H), 0.22, 0.5);
  for (let i = 0; i < ROWS; i++) {
    const h = i / (ROWS - 1),
      s = clamp(h / rise, 0, 1);
    R[i] = mix(base, R[i], Math.sqrt(1 - (1 - s) ** 2.1));
    // 입구 바로 아래에서 벽이 곧게 서도록 풀어 준다
    const top = clamp((h - 0.9) / 0.1, 0, 1);
    if (top > 0) R[i] = mix(R[i], R[Math.round(0.9 * (ROWS - 1))] + (R[i] - R[Math.round(0.9 * (ROWS - 1))]) * 0.75, ease(top));
  }
  R = blur(R, 2.2);

  // 흙이 모자라게 크고 넓으면 그만큼 낮아진다
  let skin = 0;
  for (let i = 0; i < ROWS - 1; i++) skin += Math.PI * (R[i] + R[i + 1]) * Math.hypot(R[i + 1] - R[i], (H - FOOT) / (ROWS - 1));
  H *= clamp((LIMIT.clay * 0.92) / (skin * 0.38), 0.7, 1);

  // 4. 벽이 수평에 가깝게 눕지 않는다
  const step = (LIMIT.slope * 0.95 * (H - FOOT)) / (ROWS - 1);
  for (let i = 1; i < ROWS; i++) R[i] = Math.min(R[i], R[i - 1] + step);
  for (let i = ROWS - 2; i >= 0; i--) R[i] = Math.min(R[i], R[i + 1] + step);
  R = blur(R, 3);

  // 숨을 쉰 자리에는 가는 물레 자국 한 줄
  for (const m of voice.marks || []) for (let i = 0; i < ROWS; i++) R[i] -= 0.055 * Math.exp(-(((i - m * (ROWS - 1)) / 1.1) ** 2));

  // 5. 흙의 양: 넓고 크면 얇아지고, 작으면 두꺼워진다
  let area = 0;
  for (let i = 0; i < ROWS - 1; i++) area += Math.PI * (R[i] + R[i + 1]) * Math.hypot(R[i + 1] - R[i], (H - FOOT) / (ROWS - 1));
  const even = clamp((LIMIT.clay * 0.86) / area, 0.38, 0.6);
  const T = new Float64Array(ROWS);
  for (let i = 0; i < ROWS; i++) T[i] = clamp(even * mix(1.22, 0.86, ease(i / (ROWS - 1))), LIMIT.thin, LIMIT.thick);
  // 그래도 흙이 많이 남는 작은 그릇은 벽을 조금 더 두껍게, 모자라면 그만큼 키를 높인다. 키가 커지면 벽은 더 서므로 4번을 어기지 않는다
  for (let n = 0; n < 8; n++) {
    const short = (LIMIT.volume[0] * 1.03) / volume({ H, R, T });
    if (short <= 1) break;
    for (let i = 0; i < ROWS; i++) T[i] = Math.min(LIMIT.thick, T[i] * Math.min(short, 1.1));
    H *= Math.min(short, 1.1);
  }

  const W = new Float64Array(ROWS),
    B = new Float64Array(ROWS);
  for (let i = 0; i < ROWS; i++) {
    const h = i / (ROWS - 1),
      calm = ease(clamp(h / 0.14, 0, 1)) * ease(clamp((1 - h) / 0.07, 0, 1));
    W[i] = 0.27 * clamp(sample(wobble, h), 0, 1) * calm; // 물결의 깊이, 최대 2.7mm. 명세의 4mm는 주름이 거칠어 보였다
    B[i] = clamp(sample(breath, h), 0, 1); // 결의 거칠기
  }
  const rnd = random(voice.seed | 0);
  // 6. 손으로 만든 듯한 비대칭. 모두 더해도 반지름의 1% 안쪽
  const lean = [0.0025 + 0.0035 * rnd(), rnd() * 6.283, 0.001 + 0.0018 * rnd(), rnd() * 6.283];
  return { H, R, T, W: blur(W, 3), B: blur(B, 3), lean, seed: voice.seed | 0 };
}

// 바라는 폭(R0에 대한 비율 48칸) → 그 모양이 나오는 목소리 자료. 손으로 빚은 것도 이후에는 목소리와 똑같이 다룬다
export function voiceFromWidths(widths) {
  const q = Array.from(widths, w => clamp(w, 0.45, 1.65)),
    middle = median(q);
  let k = 1.4,
    pitch,
    loud;
  for (let n = 0; n < 24; n++) {
    const bend = 0.035 * mix(1, k, 0.6);
    pitch = q.map(w => clamp((-(w - middle) * 0.5) / bend, -12, 12));
    loud = q.map((w, i) => clamp(0.5 + (w - 1 + bend * pitch[i]) / (0.9 * k), 0, 1));
    const push = loud.map((l, i) => 0.9 * (l - 0.5) - 0.035 * pitch[i]),
      mean = push.reduce((a, b) => a + b, 0) / push.length;
    k = mix(k, mix(1.8, 1, clamp(Math.sqrt(push.reduce((a, b) => a + (b - mean) ** 2, 0) / push.length) / 0.2, 0, 1)), 0.5);
  }
  return { pitch, loud };
}

/* ---------- 솟는 중의 흙 ---------- */
// t: 소리 낸 시간(초), laid: 그동안 정해진 [폭의 비율, 거침, 물결] 목록, to: 끝난 뒤의 그릇, u: 손질이 얼마나 됐는지 0~1
// 벽은 남은 흙덩이 위로 끌려 올라오고, 흙덩이는 그만큼 줄어든다. 손질하는 동안 흙덩이까지 모두 벽이 된다
// free: 자유도 '상'. 벽을 고르지 않고, 손질해도 겉모양을 그대로 둔다
export function rising(t, laid = [], to = null, u = 0, free = false) {
  // laid는 시간순이므로 높이를 시간으로 바꿔 읽는다
  const read = (s, k) => {
    if (!laid.length) return k ? 0 : 1;
    const x = riseAt.back(s) * (laid.length - 1),
      j = Math.floor(x);
    return mix(laid[j][k] || 0, laid[Math.min(laid.length - 1, j + 1)][k] || 0, x - j);
  };
  const total = tallAt(t),
    H = to ? mix(total, to.H, u) : total,
    e = ease(u),
    shape = body(t, H, (Math.max(0, total - 26 * riseAt(t / LONGEST)) * (free ? 1 : 1 - u)) / H, read, free);
  const { part, open } = shape;
  if (to) {
    shape.seed = to.seed;
    shape.lean = shape.lean.map((v, i) => (free ? mix(v, to.lean[i], e) : to.lean[i]));
    for (const name of ['R', 'T', 'W', 'B'])
      for (let i = 0; e && i < ROWS; i++) {
        const q = free ? i : clamp((i / (ROWS - 1) - part) / (1 - part), 0, 1) * (ROWS - 1),
          j = Math.min(ROWS - 2, Math.floor(q));
        shape[name][i] = mix(shape[name][i], mix(to[name][j], to[name][j + 1], q - j), e);
      }
  }
  if (!free) lay(shape.R, (LIMIT.slope * (H - FOOT)) / (ROWS - 1));
  const bottom = floorOf(shape);
  // 지금 낸 소리는 바로 홈으로 새겨진다. 손질하는 동안 흙덩이였던 곳까지 이어진다
  shape.G = Float32Array.from({ length: GROOVE }, (_, i) => {
    const h = (i + 0.5) / GROOVE,
      cut = h > part ? read((h - part) / (1 - part || 1), 3) * open : 0;
    return laid.length ? mix(cut, to?.G?.[i] ?? 0, e) : 0;
  });
  shape.floor = mix(mix(H - 0.42, Math.max(bottom, part * H * 0.82), open), bottom, e);
  return shape;
}
// 벽이 너무 눕지 않게 한다
function lay(R, step) {
  for (let i = 1; i < ROWS; i++) R[i] = Math.min(R[i], R[i - 1] + step);
  for (let i = ROWS - 2; i >= 0; i--) R[i] = Math.min(R[i], R[i + 1] + step);
}
// 남은 흙덩이(part: 전체 키에서 차지하는 몫)와 그 위로 올라온 벽. read(s, 0 폭 | 1 거침 | 2 물결), s: 벽의 아래 0 ~ 위 1
function body(t, H, part, read, free) {
  const grown = 26 * riseAt(t / LONGEST),
    open = ease(clamp(grown / 4, 0, 1)),
    rest = part * H;
  const R = new Float64Array(ROWS),
    T = new Float64Array(ROWS),
    W = new Float64Array(ROWS),
    B = new Float64Array(ROWS);
  let start = 0;
  for (let i = 0; i < 8; i++) start += read(i / 28, 0) / 8;
  const thick = mix(5.2, clamp(R0 * start * 0.94, free ? 3.2 : 4.2, free ? 7.4 : 6.2), open); // 남은 흙덩이는 벽의 시작과 매끈하게 이어진다
  // 벽이 낮을 때는 폭의 변화도 작다. 첫소리마다 나팔처럼 벌어지지 않게 한다
  const swing = mix(free ? 0.8 : 0.4, 1, ease(clamp(grown / 10, 0, 1)));
  for (let i = 0; i < ROWS; i++) {
    const h = i / (ROWS - 1),
      s = clamp((h - part) / (1 - part || 1), 0, 1);
    const dome = Math.sqrt(1 - 0.86 * clamp((h - 0.3) / 0.7, 0, 1) ** 2.4) * (1 + 0.012 * Math.sin(h * 13 + 1)),
      lump = thick * (1 + 0.12 * (1 - clamp(h / (part || 1), 0, 1)) ** 2) * mix(dome, 1, open);
    const joint = open * ease(clamp((h * H - rest) / Math.min(free ? 2.5 : 5, grown * 0.7 + 0.2) + 0.5, 0, 1));
    R[i] = mix(lump, R0 * (1 + (read(s, 0) - 1) * swing), joint);
    B[i] = joint * read(s, 1);
    W[i] = joint * read(s, 2) * 0.27 * ease(clamp((1 - s) / 0.1, 0, 1));
    T[i] = mix(1.15, 0.7, open) + 0.12 * ease(clamp((h - 0.8) / 0.2, 0, 1)) * open;
  }
  // 소리는 맨 위 테두리에 가장 또렷하고, 이미 올라간 벽은 젖은 흙답게 둥글어진다
  const rows = cm => (cm / H) * ROWS,
    soft = blur(R, free ? clamp(rows(0.42), 1.8, 5) : clamp(rows(1.15), 3, 12)),
    crisp = blur(R, mix(1.5, free ? clamp(rows(0.32), 1.6, 4) : clamp(rows(0.6), 2, 6), open));
  const wall = R.map((_, i) => mix(soft[i], crisp[i], ease(clamp((i / (ROWS - 1) - 0.72) / 0.28, 0, 1))));
  const shape = { H, R: wall, T, W: blur(W, 3), B: blur(B, 2), lean: [0.003, 1, 0.0012, 2], seed: 1, part, open };
  if (free) {
    lay(wall, (FREE.slope * (H - FOOT)) / (ROWS - 1));
    shape.R = blur(wall, 1.2);
    // 거칠게 빚을수록 둘레도 더 일그러진다
    let rough = 0;
    for (let i = 1; i < 24; i++) rough += Math.abs(read(i / 23, 0) - read((i - 1) / 23, 0));
    rough = clamp(rough / 2.2, 0, 1) * open;
    shape.lean = [mix(0.004, 0.024, rough), 1, mix(0.002, 0.013, rough), 2];
  }
  return shape;
}

/* ---------- 자유도 '상' ---------- */
// 폭 = 1 + loud * (크기 - 0.5) - pitch * (평소보다 높은 정도)
export const FREE = { min: 0.36, max: 1.72, slope: Math.tan((72 * Math.PI) / 180), loud: 1.6, pitch: 0.05 };
export const freeWidth = (loud, up) => clamp(1 + FREE.loud * (loud - 0.5) - FREE.pitch * up, FREE.min, FREE.max);
const upOf = pitch => {
  const usual = median(Array.from(pitch, p => p ?? NaN));
  return Array.from(pitch, p => (p !== null && Number.isFinite(p) ? clamp(p - usual, -8, 8) : 0));
};
// 빚는 동안 본 폭이 그대로 나오도록 크기 값을 맞춘다. 가락(pitch)은 건드리지 않는다
export function keepWidths(voice, widths) {
  const up = upOf(voice.pitch);
  return {
    ...voice,
    free: true,
    loud: widths.map((w, i) => clamp(0.5 + (clamp(w, FREE.min, FREE.max) - 1 + FREE.pitch * up[i]) / FREE.loud, 0, 1)),
  };
}
// 다듬지 않은 그릇. 겉모양은 빚기를 멈춘 순간 그대로이고, 속만 바닥까지 판다
function rawVessel(voice) {
  const tall = 9 + 17 * clamp((voice.seconds - 3) / 9, 0, 1) ** 0.92,
    t = tallAt.back(tall),
    up = upOf(voice.pitch),
    lists = [
      voice.loud.map((l, i) => freeWidth(Number.isFinite(l) ? l : 0.5, up[i])),
      tidy(voice.breath, 0, 1, 0),
      tidy(voice.wobble, 0, 1, 0),
    ];
  const read = (s, k) => {
    const x = clamp(s * CELLS - 0.5, 0, CELLS - 1),
      j = Math.min(CELLS - 2, Math.floor(x));
    return mix(lists[k][j], lists[k][j + 1], x - j);
  };
  const s = body(t, tall, Math.max(0, tall - 26 * riseAt(t / LONGEST)) / tall, read, true);
  for (let i = 0; i < ROWS; i++) s.T[i] = 0.62 - 0.1 * ease(i / (ROWS - 1));
  return { H: s.H, R: s.R, T: s.T, W: s.W, B: s.B, lean: s.lean, seed: voice.seed | 0, free: true };
}
// 다듬어 준 그릇. 빚은 윤곽은 지키고 결만 고르게 펴며, 바닥을 살짝 오므려 굽을 세운다
function gentleVessel(voice) {
  const s = rawVessel(voice),
    rows = cm => (cm / s.H) * ROWS;
  let R = blur(s.R, clamp(rows(0.9), 3, 9));
  const base = clamp(R[Math.round(ROWS * 0.2)] * 0.74, 2.5, 5.2),
    rise = clamp(rows(3.4) / ROWS, 0.12, 0.3);
  for (let i = 0; i < ROWS; i++) {
    const up = clamp(i / (ROWS - 1) / rise, 0, 1);
    R[i] = mix(Math.min(base, R[i]), R[i], Math.sqrt(1 - (1 - up) ** 2.1));
  }
  lay(R, (LIMIT.slope * 0.95 * (s.H - FOOT)) / (ROWS - 1));
  R = blur(R, 2);
  for (const m of voice.marks || []) for (let i = 0; i < ROWS; i++) R[i] -= 0.055 * Math.exp(-(((i - m * (ROWS - 1)) / 1.1) ** 2));
  const rnd = random(voice.seed | 0),
    lean = [0.0025 + 0.0035 * rnd(), rnd() * 6.283, 0.001 + 0.0018 * rnd(), rnd() * 6.283];
  return { ...s, R, lean, free: false };
}
// 안바닥의 높이
export const floorOf = s => s.floor ?? FOOT * 0.55 + s.T[0] * 1.2;

export function volume({ H, R, T }) {
  let v = Math.PI * R[0] * R[0] * 0.9; // 바닥
  const dy = (H - FOOT) / (ROWS - 1);
  for (let i = 0; i < ROWS - 1; i++) v += Math.PI * (R[i] + R[i + 1] - T[i]) * T[i] * Math.hypot(R[i + 1] - R[i], dy);
  return v;
}

/* ---------- 옆모습 → 두께가 있는 한 줄의 단면 ---------- */
// 굽 밑 → 바깥벽 → 둥근 테두리 → 안쪽 벽 → 안바닥 한가운데. 구간마다 점의 수가 정해져 있어 모양이 바뀌어도 점이 뛰지 않는다.
export const PARTS = { foot: 18, outer: 132, lip: 18, inner: 72 };
export const POINTS = PARTS.foot + PARTS.outer + PARTS.lip + PARTS.inner;

function along(points, count, out, from, last) {
  const L = [0];
  for (let i = 1; i < points.length; i++) L.push(L[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  const total = L.at(-1),
    div = last ? count - 1 : count;
  let j = 0;
  for (let i = 0; i < count; i++) {
    const d = (i / div) * total;
    while (j < points.length - 2 && L[j + 1] < d) j++;
    const f = clamp((d - L[j]) / (L[j + 1] - L[j] || 1), 0, 1);
    out.r[from + i] = mix(points[j][0], points[j + 1][0], f);
    out.y[from + i] = mix(points[j][1], points[j + 1][1], f);
    out.h[from + i] = mix(points[j][2], points[j + 1][2], f);
  }
}

// trim: 0이면 물레에 붙은 흙자락, 1이면 깎아 낸 굽
export function section(shape, trim = 1) {
  const { H, R, T, W, B } = shape;
  const c = {};
  for (const name of ['r', 'y', 'h', 'nr', 'ny', 's', 'w', 'b', 'pool']) c[name] = new Float64Array(POINTS);
  const dy = (H - FOOT) / (ROWS - 1),
    N = ROWS - 1;
  const yAt = i => FOOT + i * dy;
  const slope = i => (R[Math.min(N, i + 1)] - R[Math.max(0, i - 1)]) / ((Math.min(N, i + 1) - Math.max(0, i - 1)) * dy);

  const foot = [],
    ring = R[0] - 0.16;
  foot.push([ring - 0.6, 0.015, 0], [ring - 0.14, 0.0, 0]);
  for (let i = 0; i <= 12; i++) {
    const t = i / 12,
      y = FOOT * t;
    const cut = ring - 0.13 * (1 - Math.min(1, y / 0.13)) ** 2 + 0.05 * (1 - t) + 0.16 * ease(clamp((t - 0.72) / 0.28, 0, 1));
    const skirt = R[0] + 0.55 * (1 - t) ** 2.4;
    foot.push([mix(skirt, cut, trim), y, 0]);
  }
  along(foot, PARTS.foot, c, 0);

  const outer = [];
  for (let i = 0; i < ROWS; i++) outer.push([R[i], yAt(i), i / N]);
  along(outer, PARTS.outer, c, PARTS.foot);

  // 테두리: 벽 두께를 지름으로 하는 반원. 벽이 기운 만큼 함께 기운다
  const m = Math.atan(slope(N)),
    t0 = T[N],
    n = [Math.cos(m), -Math.sin(m)],
    up = [Math.sin(m), Math.cos(m)];
  const mid = [R[N] - (n[0] * t0) / 2, H - (n[1] * t0) / 2],
    lip = [];
  for (let i = 0; i <= 24; i++) {
    const a = (Math.PI * i) / 24,
      x = (Math.cos(a) * t0) / 2,
      z = (Math.sin(a) * t0) / 2;
    lip.push([mid[0] + n[0] * x + up[0] * z, mid[1] + n[1] * x + up[1] * z, 1]);
  }
  along(lip, PARTS.lip, c, PARTS.foot + PARTS.outer);

  // 안쪽 벽: 바깥벽에서 두께만큼 안으로. 아래는 둥글게 바닥으로 이어진다
  const inner = [lip.at(-1)];
  const floor = floorOf(shape),
    bowl = Math.min(1.9, H * 0.2);
  for (let i = N - 1; i >= 0; i--) {
    const a = Math.atan(slope(i)),
      y = yAt(i) + Math.sin(a) * T[i];
    if (y <= floor + 0.02) break;
    if (y >= inner.at(-1)[1] - 1e-4) continue;
    const s = clamp((y - floor) / bowl, 0, 1);
    // 급하게 꺾인 벽에서도 바깥벽의 어느 점과도 두께의 8할은 떨어진다
    let r = R[i] - Math.cos(a) * T[i];
    const apart = T[i] * 0.8,
      from = Math.max(0, Math.ceil((y - apart - FOOT) / dy)),
      last = Math.min(N, Math.floor((y + apart - FOOT) / dy));
    for (let k = from; k <= last; k++) r = Math.min(r, R[k] - Math.sqrt(Math.max(0, apart * apart - (yAt(k) - y) ** 2)));
    inner.push([Math.max(0.02, r * Math.sqrt(1 - (1 - s) ** 2)), y, i / N]);
  }
  const [er, ey, eh] = inner.at(-1);
  for (let i = 1; i <= 10; i++) {
    const a = (i / 10) * (Math.PI / 2);
    inner.push([er * Math.cos(a), mix(ey, floor, Math.sin(a)), eh * (1 - i / 10)]);
  }
  along(inner, PARTS.inner, c, PARTS.foot + PARTS.outer + PARTS.lip, true);

  for (let i = 0; i < POINTS; i++) {
    const a = Math.max(0, i - 1),
      b = Math.min(POINTS - 1, i + 1),
      dr = c.r[b] - c.r[a],
      dz = c.y[b] - c.y[a],
      l = Math.hypot(dr, dz) || 1;
    c.nr[i] = dz / l;
    c.ny[i] = -dr / l;
    c.s[i] = i ? c.s[i - 1] + Math.hypot(c.r[i] - c.r[i - 1], c.y[i] - c.y[i - 1]) : 0;
    const q = c.h[i] * N,
      j = Math.min(N - 1, Math.floor(q));
    c.w[i] = mix(W[j], W[j + 1], q - j);
    c.b[i] = mix(B[j], B[j + 1], q - j);
  }
  // 점을 다시 고르며 생긴 잔떨림을 법선에서 지운다. 유약에 비친 창문이 매끈해진다
  const from = PARTS.foot + 1,
    to = PARTS.foot + PARTS.outer - 1;
  for (const [name, list] of [['nr', blur(c.nr.slice(from, to), 2)], ['ny', blur(c.ny.slice(from, to), 2)]]) c[name].set(list, from); // prettier-ignore
  for (let i = from; i < to; i++) {
    const l = Math.hypot(c.nr[i], c.ny[i]);
    c.nr[i] /= l;
    c.ny[i] /= l;
  }
  c.nr[POINTS - 1] = 0;
  c.ny[POINTS - 1] = 1;
  // 유약이 고이는 정도: 주변보다 들어간 곳은 +, 튀어나온 곳은 -
  const a = PARTS.foot,
    b = PARTS.foot + PARTS.outer,
    wall = c.r.slice(a, b),
    around = blur(wall, 9);
  for (let i = a; i < b; i++) c.pool[i] = clamp((around[i - a] - wall[i - a]) / 0.35, -1, 1);
  for (let i = b; i < b + PARTS.lip; i++) c.pool[i] = -1;
  c.H = H;
  c.top = Math.max(...c.y.slice(b, b + PARTS.lip));
  c.rmax = Math.max(...c.r);
  return c;
}

// 높이 → 바깥 반지름과 안쪽 반지름. 그림자와 손끝 찾기에 쓴다
export function walls(c, size = 128) {
  const out = new Float64Array(size),
    inn = new Float64Array(size),
    b = PARTS.foot + PARTS.outer + (PARTS.lip >> 1);
  let j = 1,
    k = POINTS - 2;
  for (let i = 0; i < size; i++) {
    const y = (i / (size - 1)) * c.top;
    while (j < b && c.y[j] < y) j++;
    const f = clamp((y - c.y[j - 1]) / (c.y[j] - c.y[j - 1] || 1), 0, 1);
    out[i] = mix(c.r[j - 1], c.r[j], f);
    while (k > b && c.y[k] < y) k--;
    const g = clamp((y - c.y[k + 1]) / (c.y[k] - c.y[k + 1] || 1), 0, 1);
    inn[i] = y <= c.y[POINTS - 1] ? 0 : mix(c.r[k + 1], c.r[k], g);
  }
  return { out, inn, top: c.top };
}

// 단면의 점마다 열린 하늘이 얼마나 보이는지 빛줄기를 쏘아 잰다. 결과: 열린 정도(0~1)와 열린 쪽의 기울기
const FAN = (() => {
  const list = [];
  for (let i = 0; i < 40; i++) {
    const u = (i + 0.5) / 40,
      a = i * 2.399963,
      q = Math.sqrt(u);
    list.push([q * Math.cos(a), q * Math.sin(a), Math.sqrt(1 - u)]);
  }
  return list;
})();
export function openness(c, w = walls(c), every = 4) {
  const ao = new Float64Array(POINTS),
    size = w.out.length;
  const known = [];
  for (let i = 0; i < POINTS + every - 1; i += every) known.push(Math.min(i, POINTS - 1));
  const inside = PARTS.foot + PARTS.outer + (PARTS.lip >> 1);
  for (const i of known) {
    const nr = c.nr[i],
      ny = c.ny[i],
      hollow = i > inside;
    let seen = 0;
    for (const [a, b, d] of FAN) {
      // 접선(단면 방향), 둘레 방향, 법선
      const dx = nr * d - ny * a,
        dyy = ny * d + nr * a,
        dz = b;
      let x = c.r[i] + nr * 0.12,
        y = c.y[i] + ny * 0.12,
        z = 0,
        t = 0.18,
        open = 1;
      for (let s = 0; s < 18; s++) {
        x += dx * t;
        y += dyy * t;
        z += dz * t;
        t *= 1.22;
        if (y > w.top) {
          if (dyy > 0) break;
          continue;
        }
        if (y < 0) {
          open = 0.35; // 물레 바닥은 막혀 있지만 빛을 되쏜다
          break;
        }
        const rho = Math.hypot(x, z),
          q = (y / w.top) * (size - 1),
          j = Math.min(size - 2, q | 0),
          f = q - j;
        if (hollow ? rho > mix(w.inn[j], w.inn[j + 1], f) + 0.03 : rho < mix(w.out[j], w.out[j + 1], f) - 0.03) {
          open = 0;
          break;
        }
      }
      seen += open;
    }
    ao[i] = seen / FAN.length;
  }
  for (let k = 0; k < known.length - 1; k++)
    for (let i = known[k]; i < known[k + 1]; i++) ao[i] = mix(ao[known[k]], ao[known[k + 1]], (i - known[k]) / (known[k + 1] - known[k]));
  return blur(ao, 2.5);
}

/* ---------- 미리 만든 목소리 자료 여섯 개 ---------- */
// 몇 개의 마디를 48칸으로 편 것. 크기와 높이가 실제 말처럼 오르내린다
const spread = (list, n = 48) => Array.from({ length: n }, (_, i) => sample(list, i / (n - 1)));
const voice = (name, seed, seconds, loud, pitch, breath = [0.1], wobble = [0]) => ({
  name,
  seed,
  seconds,
  loud: spread(loud).map(v => clamp(v, 0, 1)),
  pitch: spread(pitch),
  breath: spread([...breath, breath.at(-1)]).map(v => clamp(v, 0, 1)),
  wobble: spread([...wobble, wobble.at(-1)]).map(v => clamp(v, 0, 1)),
});
export const SAMPLES = [
  voice('달항아리', 11, 8, [0.5, 0.72, 0.86, 0.93, 0.94, 0.88, 0.7, 0.36], [0, -2, -4, -5, -5, -3, 0, 2]),
  voice('매병', 23, 10.4, [0.24, 0.26, 0.36, 0.52, 0.78, 0.98, 0.92, 0.36, 0.12], [2, 2, 1, 0, -4, -7, -5, 6, 8]),
  voice('사발', 37, 3.2, [0.35, 0.55, 0.8, 0.95, 1, 1, 1], [4, 2, -1, -4, -6, -8, -9], [0.25]),
  voice('목 긴 병', 41, 11.6, [0.62, 0.86, 0.9, 0.55, 0.12, 0, 0, 0, 0.1, 0.34], [-2, -5, -5, 2, 8, 11, 12, 12, 10, 5]),
  voice(
    '물결 항아리',
    53,
    6,
    [0.5, 0.6, 0.68, 0.7, 0.66, 0.56, 0.5, 0.56],
    [1, 0, -1, -1, -1, 0, 1, 0],
    [0.15],
    [0.6, 0.9, 1, 1, 0.9, 0.8],
  ),
  voice('나팔 화병', 67, 9, [0.66, 0.66, 0.46, 0.2, 0.1, 0.1, 0.24, 0.62, 1], [-1, -1, 1, 5, 6, 6, 3, -3, -8]),
];
