// 그릇 ↔ 주소. 화면과 브라우저 기능을 쓰지 않는 순수 계산이다.
// 이미 보낸 선물이 달라지지 않도록, 공개한 뒤에는 v1과 v2의 자리 수와 표를 바꾸지 않는다. 바꿀 일이 생기면 v3을 따로 만든다.
// v2 = v1 + 다듬은 그릇인지, 목소리로 빚었는지, 보낸 사람, 한마디. 그림은 붓처럼 굵기가 달라진다. 담을 것이 없으면 v1로 적는다
import { CELLS, GROOVE } from './shape.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export const NAME = 12; // 이름의 최대 글자 수
export const WORD = 40; // 한마디의 최대 글자 수
export const INKS = ['#1d1a1c', '#23408e', '#a02c24', '#3f6b3a', '#d6a23a', '#f2efe6']; // 먹, 청화, 진사, 녹, 노랑, 흰색
export const TIPS = [0.09, 0.24, 0.6]; // 붓의 굵기(반지름 cm)
const OWN = 7; // 표에 없는 것
const WIDE = 2048; // 그림의 가로(한 바퀴)와 세로(단면 길이)를 나누는 칸
const STEP = [4, 6, 8, 12]; // 앞 점에서 옮겨 간 칸 수를 적는 자리 수

function writer() {
  const bits = [];
  return {
    bits,
    put(value, size) {
      for (let i = size - 1; i >= 0; i--) bits.push((value >>> i) & 1);
    },
    // 앞뒤 끝값을 정확히 담는 고른 눈금
    scale(x, a, b, size) {
      const most = 2 ** size - 1;
      this.put(Math.round(clamp((x - a) / (b - a), 0, 1) * most), size);
    },
    signed(value, size) {
      this.put(value + 2 ** (size - 1), size);
    },
  };
}
function reader(bits) {
  let at = 0;
  return {
    take(size) {
      if (at + size > bits.length) throw new Error('짧음');
      let v = 0;
      for (let i = 0; i < size; i++) v = v * 2 + bits[at++];
      return v;
    },
    scale(a, b, size) {
      return a + ((b - a) * this.take(size)) / (2 ** size - 1);
    },
    signed(size) {
      return this.take(size) - 2 ** (size - 1);
    },
    get left() {
      return bits.length - at;
    },
  };
}
// 주소가 잘리거나 한 글자라도 바뀌면 알아챈다(CRC-24)
function check(bits) {
  let c = 0xb704ce;
  for (const b of bits) {
    c ^= b << 23;
    c = c & 0x800000 ? ((c << 1) ^ 0x864cfb) & 0xffffff : (c << 1) & 0xffffff;
  }
  return c;
}
const toText = bits => {
  let s = '';
  for (let i = 0; i < bits.length; i += 6) {
    let v = 0;
    for (let k = 0; k < 6; k++) v = v * 2 + (bits[i + k] || 0);
    s += DIGITS[v];
  }
  return s;
};

/* ---------- 이름 ---------- */
// 눈에 보이지 않는 글자(제어 문자, 방향을 뒤집는 글자)는 버린다. 화면에는 언제나 글자로만 넣는다
export function cleanName(text, most = NAME) {
  const plain = String(text ?? '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .replace(/(?!\u200d)[\p{Cc}\p{Cf}\p{Cs}\p{Co}]/gu, '') // 이모지를 잇는 글자(200d)만 남긴다
    .trim();
  return /[^\s\u200d]/.test(plain) ? Array.from(plain).slice(0, most).join('').trim() : '';
}

/* ---------- 그림 ---------- */
// 곧은 자리의 점을 덜어 낸다. 남은 선은 원래 선에서 far(cm)보다 멀어지지 않는다
function thin(points, far, around, long) {
  const keep = new Uint8Array(points.length),
    stack = [[0, points.length - 1]];
  keep[0] = keep[points.length - 1] = 1;
  while (stack.length) {
    const [a, b] = stack.pop(),
      ax = points[a][0] * around,
      ay = points[a][1] * long,
      dx = points[b][0] * around - ax,
      dy = points[b][1] * long - ay,
      l = dx * dx + dy * dy;
    let worst = far,
      at = 0;
    for (let i = a + 1; i < b; i++) {
      const x = points[i][0] * around - ax,
        y = points[i][1] * long - ay,
        f = l ? clamp((x * dx + y * dy) / l, 0, 1) : 0,
        d = Math.hypot(x - dx * f, y - dy * f);
      if (d > worst) [worst, at] = [d, i];
    }
    if (at) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}
// 붓질 하나의 선분들을 이어진 줄로 묶는다. 바깥벽에서 안쪽으로 건너뛰면 줄이 나뉜다
function linesOf(parts) {
  const lines = [];
  let line = null,
    turn = 0; // 선분마다 0~1로 되돌린 둘레를 이어 붙인 값
  for (const [u0, v0, u1, v1] of parts) {
    const last = line?.at(-1),
      whole = last ? Math.round(last[0] - u0) : 0;
    if (!last || Math.abs(last[0] - u0 - whole) > 1e-6 || Math.abs(last[1] - v0) > 1e-6) {
      line = [[u0, v0]];
      lines.push(line);
      turn = 0;
    } else turn = whole;
    if (u1 !== u0 || v1 !== v0) line.push([u1 + turn, v1]);
  }
  return lines;
}
function putPaint(w, strokes, size, loose) {
  const list = strokes.slice(0, 1023);
  w.put(list.length, 10);
  for (const s of list) {
    const ink = INKS.indexOf(s.hex),
      tip = Math.max(0, TIPS.indexOf(s.size)),
      far = Math.max(0.03, TIPS[tip] * 0.16) * loose;
    w.put(s.erase ? 1 : 0, 1);
    w.put(tip, 2);
    if (!s.erase) {
      w.put(ink < 0 ? OWN : ink, 3);
      if (ink < 0) w.put(parseInt(s.hex.slice(1), 16), 24);
    }
    const lines = linesOf(s.parts).slice(0, 255);
    w.put(lines.length, 8);
    for (const line of lines) {
      const cells = [];
      for (const [u, v] of thin(line, far, size.around, size.long)) {
        const cell = [Math.round(u * WIDE), Math.round(clamp(v, 0, 1) * (WIDE - 1))],
          last = cells.at(-1);
        if (!last || last[0] !== cell[0] || last[1] !== cell[1]) cells.push(cell);
      }
      // 한 번에 적을 수 없을 만큼 먼 점은 나눠 간다
      const steps = [];
      for (let i = 1; i < cells.length; i++) {
        const du = cells[i][0] - cells[i - 1][0],
          dv = cells[i][1] - cells[i - 1][1],
          n = Math.ceil(Math.max(Math.abs(du), Math.abs(dv)) / 2000) || 1;
        for (let k = 0; k < n; k++)
          steps.push([
            Math.round((du * (k + 1)) / n) - Math.round((du * k) / n),
            Math.round((dv * (k + 1)) / n) - Math.round((dv * k) / n),
          ]);
      }
      steps.length = Math.min(steps.length, 4095);
      const many = steps.length > 15;
      w.put(many ? 1 : 0, 1);
      w.put(steps.length, many ? 12 : 4);
      w.put(((cells[0][0] % WIDE) + WIDE) % WIDE, 11);
      w.put(cells[0][1], 11);
      for (const [du, dv] of steps) {
        const need = Math.max(du < 0 ? -du : du + 1, dv < 0 ? -dv : dv + 1),
          kind = STEP.findIndex(n => need <= 2 ** (n - 1));
        w.put(kind, 2);
        w.signed(du, STEP[kind]);
        w.signed(dv, STEP[kind]);
      }
    }
  }
}
function takePaint(r) {
  return Array.from({ length: r.take(10) }, () => {
    const erase = r.take(1) === 1,
      size = TIPS[r.take(2)],
      ink = erase ? 0 : r.take(3);
    if (!size || (ink !== OWN && !INKS[ink])) throw new Error('붓');
    const hex = ink === OWN ? `#${r.take(24).toString(16).padStart(6, '0')}` : INKS[ink],
      lines = Array.from({ length: r.take(8) }, () => {
        const n = r.take(r.take(1) ? 12 : 4);
        let u = r.take(11),
          v = r.take(11);
        const line = [[u / WIDE, v / (WIDE - 1)]];
        for (let i = 0; i < n; i++) {
          const wide = STEP[r.take(2)];
          u += r.signed(wide);
          v += r.signed(wide);
          if (v < 0 || v >= WIDE) throw new Error('자리');
          line.push([u / WIDE, v / (WIDE - 1)]);
        }
        return line;
      });
    return { erase, size, hex, lines };
  });
}

/* ---------- 그릇 ---------- */
// 음높이가 있는 칸은 가운데 음에서 벗어난 정도를 1/4반음씩, 없는 칸은 0으로 적는다
const FAR = 63;
function putVoice(w, voice) {
  const known = voice.pitch.filter(p => p !== null && Number.isFinite(p)).sort((a, b) => a - b),
    usual = Math.round(clamp(known.length ? known[known.length >> 1] : 60, 0, 127) * 4) / 4;
  w.put(voice.free ? 1 : 0, 1);
  w.scale(voice.seconds, 3, 12, 11);
  w.put(voice.seed & 0xffff, 16);
  w.put(usual * 4, 9);
  const cell = (list, i, otherwise) => (Number.isFinite(list[i]) ? list[i] : otherwise);
  for (let i = 0; i < CELLS; i++) {
    const p = voice.pitch[i];
    w.put(p === null || !Number.isFinite(p) ? 0 : clamp(Math.round((p - usual) * 4), -FAR, FAR) + FAR + 1, 7);
  }
  for (let i = 0; i < CELLS; i++) w.scale(cell(voice.loud, i, 0.5), 0, 1, 8);
  for (let i = 0; i < CELLS; i++) w.scale(cell(voice.breath, i, 0), 0, 1, 3);
  for (let i = 0; i < CELLS; i++) w.scale(cell(voice.wobble, i, 0), 0, 1, 3);
  const from = voice.groove?.length === GROOVE ? voice.groove : null;
  for (let i = 0; i < GROOVE; i++) {
    const x = clamp(((i + 0.5) / GROOVE) * CELLS - 0.5, 0, CELLS - 1),
      j = Math.min(CELLS - 2, Math.floor(x));
    w.scale(from ? cell(from, i, 0) : voice.loud[j] + (voice.loud[j + 1] - voice.loud[j]) * (x - j), 0, 1, 3);
  }
  const marks = (voice.marks || []).slice(0, 7);
  w.put(marks.length, 3);
  for (const m of marks) w.scale(m, 0, 1, 7);
}
function takeVoice(r) {
  const cells = (n, f) => Array.from({ length: n }, f),
    free = r.take(1) === 1,
    seconds = r.scale(3, 12, 11),
    seed = r.take(16),
    usual = r.take(9) / 4;
  return {
    free,
    seconds,
    seed,
    pitch: cells(CELLS, () => (v => (v ? usual + (v - FAR - 1) / 4 : null))(r.take(7))),
    loud: cells(CELLS, () => r.scale(0, 1, 8)),
    breath: cells(CELLS, () => r.scale(0, 1, 3)),
    wobble: cells(CELLS, () => r.scale(0, 1, 3)),
    groove: cells(GROOVE, () => r.scale(0, 1, 3)),
    marks: cells(r.take(3), () => r.scale(0, 1, 7)),
  };
}
// 빚은 사람도 줄인 값에서 다시 만든 그릇을 본다. 그래야 받은 사람의 것과 똑같다
export function settleVoice(voice) {
  const w = writer();
  putVoice(w, voice);
  const kept = takeVoice(reader(w.bits));
  if (voice.gentle) kept.gentle = true;
  return kept;
}

// gift: { voice, glaze: 유약 번호 0~4 또는 '#rrggbb', name, from: 보낸 사람, word: 한마디, spoken: 목소리로 빚었는지, strokes: [{ hex, size, erase, parts, soft: 붓 느낌인지 }], size: { around, long } 그림을 편 종이의 cm, loose: 그림을 얼마나 성기게 담을지 }
export function encode({
  voice,
  glaze,
  name = '',
  from = '',
  word = '',
  spoken = false,
  strokes = [],
  size = { around: 36, long: 50 },
  loose = 1,
}) {
  const w = writer(),
    [to, by, said] = [cleanName(name), cleanName(from), cleanName(word, WORD)],
    second = !!(voice.gentle || spoken || by || said || strokes.some(s => s.soft));
  const write = (text, size) => {
    const letters = new TextEncoder().encode(text);
    w.put(letters.length, size);
    for (const b of letters) w.put(b, 8);
  };
  putVoice(w, voice);
  if (second) {
    w.put(voice.gentle ? 1 : 0, 1);
    w.put(spoken ? 1 : 0, 1);
  }
  w.put(typeof glaze === 'string' ? OWN : glaze, 3);
  if (typeof glaze === 'string') w.put(parseInt(glaze.slice(1), 16), 24);
  write(to, 6);
  if (second) {
    write(by, 6);
    write(said, 8);
  }
  w.put(strokes.length ? 1 : 0, 1);
  if (strokes.length) putPaint(w, strokes, size, loose);
  while (w.bits.length % 6) w.bits.push(0);
  w.put(check(w.bits), 24);
  return `${second ? 'v2' : 'v1'}.${toText(w.bits)}`;
}
// 잘리거나 고쳐진 주소는 null
export function decode(text) {
  try {
    if (!/^v[12]\.[A-Za-z0-9_-]{40,60000}$/.test(text)) return null;
    const bits = [];
    for (const letter of text.slice(3)) for (let v = DIGITS.indexOf(letter), i = 5; i >= 0; i--) bits.push((v >> i) & 1);
    const sum = bits.splice(-24).reduce((a, b) => a * 2 + b, 0);
    if (check(bits) !== sum) return null;
    const r = reader(bits),
      second = text[1] === '2',
      read = size => new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from({ length: r.take(size) }, () => r.take(8))),
      voice = takeVoice(r);
    if (second && r.take(1)) voice.gentle = true;
    const spoken = second && r.take(1) === 1,
      kind = r.take(3);
    if (kind > 4 && kind !== OWN) return null;
    const glaze = kind === OWN ? `#${r.take(24).toString(16).padStart(6, '0')}` : kind,
      name = cleanName(read(6)),
      from = second ? cleanName(read(6)) : '',
      word = second ? cleanName(read(8), WORD) : '',
      strokes = r.take(1) ? takePaint(r) : [];
    if (second) for (const s of strokes) s.soft = true;
    if (r.left > 5) return null;
    return { voice, glaze, name, from, word, spoken, strokes };
  } catch {
    return null;
  }
}
