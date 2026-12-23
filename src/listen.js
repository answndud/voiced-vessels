// 소리 → 값. 분석은 순수 계산이라 Node에서도 돈다. 마이크를 만지는 것은 맨 아래 openMic뿐이다.
// 소리 표본은 분석하는 자리에서 덮어써 버리고, 어디에도 저장하거나 보내지 않는다.
import { CELLS, freeWidth, GROOVE, keepWidths, LONGEST, riseAt, secondsFor } from './shape.js';

export const HOP = 0.02;
export const SHORTEST = 0.4; // 이보다 짧으면 끝내지 않고 기다린다. 명세의 0.8초로는 "안녕"이 끝나지 않는다
const HUSH = 1.6;

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const at = (list, q) => {
  const s = Array.from(list).sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0;
};
const deviation = list => {
  const m = list.reduce((a, b) => a + b, 0) / list.length;
  return Math.sqrt(list.reduce((a, b) => a + (b - m) ** 2, 0) / list.length);
};

/* ---------- 20ms마다: 크기, 높이, 또렷함, 거침 ---------- */
export function createEar(rate) {
  const size = Math.round(rate * 0.0427), // 48kHz에서 2048개
    step = Math.max(1, Math.round(rate / 12000)),
    low = rate / step,
    n = Math.floor(size / step);
  const ring = new Float32Array(size),
    x = new Float64Array(n),
    longest = Math.min(n - 8, Math.ceil(low / 70)),
    shortest = Math.floor(low / 1000),
    match = new Float64Array(longest + 2);
  const quiet = [], // 조용할 때의 크기. 주변 잡음의 기준
    lately = [];
  let heard = 0,
    noise = -60,
    on = false;

  // McLeod 방식: 자기 자신과 얼마나 겹치는지 보고, 충분히 높은 첫 봉우리를 고른다
  function pitchOf() {
    let whole = 0;
    for (let i = 0; i < n; i++) whole += 2 * x[i] * x[i];
    if (whole < 1e-9) return [null, 0];
    let m = whole;
    for (let lag = 1; lag <= longest + 1; lag++) {
      m -= x[lag - 1] ** 2 + x[n - lag] ** 2;
      let r = 0;
      for (let i = 0; i < n - lag; i++) r += x[i] * x[i + lag];
      match[lag] = m > 1e-9 ? (2 * r) / m : 0;
    }
    const peaks = [];
    let lag = 1;
    while (lag <= longest && match[lag] > 0) lag++;
    while (lag <= longest) {
      while (lag <= longest && match[lag] <= 0) lag++;
      let best = 0;
      while (lag <= longest && match[lag] > 0) {
        if (lag >= shortest && match[lag] > match[lag - 1] && match[lag] >= match[lag + 1] && (!best || match[lag] > match[best]))
          best = lag;
        lag++;
      }
      if (best) peaks.push(best);
    }
    if (!peaks.length) return [null, 0];
    const top = Math.max(...peaks.map(p => match[p])),
      p = peaks.find(p => match[p] >= top * 0.9);
    const [a, b, c] = [match[p - 1], match[p], match[p + 1]],
      shift = (a - c) / (2 * (a - 2 * b + c) || 1);
    const f = low / (p + shift);
    return [f >= 70 && f <= 1000 ? 69 + 12 * Math.log2(f / 440) : null, clamp(b - ((a - c) * shift) / 4, 0, 1)];
  }

  return {
    get noise() {
      return noise;
    },
    // samples: 약 20ms 분량
    hear(samples) {
      ring.copyWithin(0, samples.length);
      ring.set(samples, size - samples.length);
      let mean = 0;
      for (const v of ring) mean += v;
      mean /= size;
      let power = 0,
        edge = 0;
      for (let i = 0; i < size; i++) {
        power += (ring[i] - mean) ** 2;
        if (i) edge += (ring[i] - ring[i - 1]) ** 2;
      }
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (let k = 0; k < step; k++) s += ring[i * step + k];
        x[i] = s / step - mean;
      }
      const db = 10 * Math.log10(power / size + 1e-10),
        hiss = clamp((edge / (power || 1)) * (rate / 48000) ** 2 * 2.2, 0, 1);
      const [tone, clarity] = db > -75 ? pitchOf() : [null, 0],
        pitch = clarity >= 0.85 ? tone : null;

      // 주변 잡음: 조용할 때 값의 아래쪽 10%. 목소리는 넣지 않아, 길게 흥얼거려도 기준이 따라 오르지 않는다
      heard++;
      lately.push(db);
      if (lately.length > 40) lately.shift();
      const steady = pitch === null && lately.length === 40 && deviation(lately) < 0.9; // 선풍기처럼 고르게 이어지는 소리
      if (steady) {
        quiet.length = 0;
        quiet.push(...lately);
      } else if (heard > 3 && (heard < 20 || pitch === null)) quiet.push(db);
      if (quiet.length > 300) quiet.shift();
      if (quiet.length) noise = clamp(at(quiet, 0.1), -70, heard < 40 ? -42 : -15);
      on = heard > 3 && !steady && db > noise + (on ? 6 : 9);
      return { db, pitch, clarity, hiss, sounding: on, level: clamp((db - noise - 5) / 30, 0, 1) };
    },
  };
}

/* ---------- 말하는 동안: 소리 난 순간만 이어 붙인다 ---------- */
export function createTake(free = false) {
  const frames = [],
    pauses = [], // 숨을 쉰 자리(칸 번호)
    laid = [], // 그때그때 정한 폭. 한번 정하면 바꾸지 않아 이미 올라간 벽이 흔들리지 않는다
    pitches = [];
  let waiting = [],
    hush = 0,
    calm = 1,
    lowest = 0,
    loudest = 0;
  function lay(f) {
    if (!frames.length) [lowest, loudest] = [f.db - 9, f.db + 9];
    lowest = f.db < lowest ? mix(lowest, f.db, 0.2) : lowest + 0.02;
    loudest = f.db > loudest ? mix(loudest, f.db, 0.35) : loudest - 0.02;
    const half = Math.max(7, (loudest - lowest) / 2),
      loud = clamp(0.5 + (0.5 * (f.db - (lowest + loudest) / 2)) / half, 0, 1);
    let up = 0;
    if (f.pitch !== null) {
      pitches.push(f.pitch);
      up = f.pitch - at(pitches.slice(-250), 0.5);
      if (Math.abs(up) > 10) up -= 12 * Math.sign(up); // 옥타브를 잘못 짚은 값
    }
    calm = free
      ? mix(calm, freeWidth(loud, clamp(up, -8, 8)), 0.42)
      : mix(calm, clamp(1 + 1.1 * (loud - 0.5) - 0.045 * up, 0.5, 1.6), 0.24);
    frames.push(f);
    laid.push([calm, f.pitch === null ? Math.max(f.hiss, 0.5) : f.hiss * 0.5, 0, loud]);
  }
  return {
    free,
    frames,
    pauses,
    laid,
    get seconds() {
      return Math.min(LONGEST, frames.length * HOP);
    },
    get hush() {
      return hush;
    },
    get over() {
      return this.seconds >= LONGEST || (this.seconds >= SHORTEST && hush >= HUSH);
    },
    add(f) {
      if (!f.sounding) {
        waiting = []; // 60ms도 안 되는 소리는 딸깍 소리로 보고 버린다
        hush += HOP;
        return;
      }
      if (hush || !frames.length) {
        waiting.push(f);
        if (waiting.length < 3) return;
        if (hush > 0.22 && frames.length) pauses.push(frames.length);
        hush = 0;
        waiting.forEach(lay);
        waiting = [];
      } else if (frames.length * HOP < LONGEST) lay(f);
    },
  };
}

/* ---------- 끝난 뒤: 전체를 보고 다시 계산해 48칸으로 ---------- */
function smooth(list, sigma) {
  const reach = Math.ceil(sigma * 2.5);
  return list.map((_, i) => {
    let s = 0,
      t = 0;
    for (let k = -reach; k <= reach; k++) {
      const v = list[clamp(i + k, 0, list.length - 1)],
        w = Math.exp((-k * k) / (2 * sigma * sigma));
      s += v * w;
      t += w;
    }
    return s / t;
  });
}
// 옥타브를 잘못 짚은 값은 앞뒤와 견주어 고치거나 버린다
export function mend(pitch) {
  const known = pitch.filter(p => p !== null),
    usual = at(known, 0.5);
  return pitch.map((p, i) => {
    if (p === null) return null;
    const near = pitch.slice(Math.max(0, i - 12), i + 13).filter(v => v !== null),
      middle = near.length > 5 ? at(near, 0.5) : usual;
    for (const o of [12, -12]) if (Math.abs(p + o - middle) < 3 && Math.abs(p - middle) > 8) p += o;
    return Math.abs(p - middle) > 9 || Math.abs(p - usual) > 19 ? null : p;
  });
}
export function voiceOf({ frames, pauses = [], laid = [], free = false }) {
  const count = Math.max(1, frames.length),
    seconds = Math.min(LONGEST, count * HOP);
  const db = frames.map(f => f.db),
    lo = at(db, 0.08),
    hi = at(db, 0.95),
    half = Math.max(7, (hi - lo) / 2);
  const loud = db.map(v => clamp(0.5 + (0.5 * (v - (lo + hi) / 2)) / half, 0, 1));
  const pitch = mend(frames.map(f => f.pitch));

  // 떨림: 높이에서 느린 변화를 뺀 뒤, 3~9Hz로 여러 번 오간 것만 센다
  let was = 0;
  const joined = pitch.map(p => (p === null ? was : (was = p)));
  if (joined.length) joined.fill(pitch.find(p => p !== null) ?? 0, 0, Math.max(0, pitch.findIndex(p => p !== null))); // prettier-ignore
  const fast = smooth(joined, 0.9),
    slow = smooth(joined, 5),
    sway = fast.map((v, i) => v - slow[i]);
  // 노래하듯 한 음에서 고르게 떨 때만. 말의 억양은 간격과 크기가 들쭉날쭉하고, 소리가 자주 끊긴다
  const reach = 13,
    even = sway.map((_, i) => {
      if (i < reach || i + reach >= count) return 0;
      const part = sway.slice(i - reach, i + reach + 1),
        base = slow.slice(i - reach, i + reach + 1),
        power = Math.sqrt(part.reduce((a, b) => a + b * b, 0) / part.length);
      const voiced = pitch.slice(i - reach, i + reach + 1).filter(p => p !== null).length;
      if (voiced < reach * 2 || Math.max(...base) - Math.min(...base) > 1.6 || Math.max(...part.map(Math.abs)) > power * 2.3) return 0;
      const turns = [];
      let side = 0;
      part.forEach((v, k) => {
        if (Math.abs(v) > power * 0.35 && Math.sign(v) !== side) {
          side = Math.sign(v);
          turns.push(k);
        }
      });
      const gaps = turns.slice(1).map((k, n) => k - turns[n]).slice(1); // prettier-ignore
      if (gaps.length < 2 || deviation(gaps) > 1.6) return 0;
      const rate = 0.5 / ((gaps.reduce((a, b) => a + b, 0) / gaps.length) * HOP);
      return rate < 3 || rate > 9.5 ? 0 : clamp((power - 0.07) / 0.3, 0, 1);
    }),
    // 창의 가장자리에서도 떨림이 이어지도록 조금 넓힌다
    wobble = even.map((_, i) => Math.max(...even.slice(Math.max(0, i - 9), i + 10)));
  const breath = frames.map((f, i) =>
    pitch[i] === null ? clamp(0.45 + 0.6 * f.hiss, 0, 1) : clamp((1 - f.clarity) * 2 + f.hiss * 0.3, 0, 0.5),
  );

  // 시간 → 높이. 아래쪽 칸일수록 짧은 시간을 담는다
  const cells = (list, skip, many = CELLS) =>
    Array.from({ length: many }, (_, i) => {
      const a = riseAt.back(i / many) * count,
        b = Math.max(a + 1, riseAt.back((i + 1) / many) * count);
      let s = 0,
        w = 0;
      for (let k = Math.floor(a); k < b && k < count; k++) {
        if (skip && list[k] === null) continue;
        const part = Math.min(k + 1, b) - Math.max(k, a);
        s += list[k] * part;
        w += part;
      }
      return w ? s / w : null;
    });
  let out = {
    seconds: secondsFor(seconds),
    pitch: cells(pitch, true),
    loud: cells(loud).map(v => v ?? 0.5),
    breath: cells(breath).map(v => v ?? 0),
    wobble: smooth(cells(wobble).map(v => v ?? 0), 1.2), // prettier-ignore
    groove: smooth(cells(loud, false, GROOVE).map(v => v ?? 0), 0.7), // prettier-ignore
    marks: pauses.map(p => riseAt(p / count)).filter(h => h > 0.06 && h < 0.94),
  };
  if (laid.length) out = keepWidths(out, cellsOf(laid, 0));
  if (laid.length && !free) out.gentle = true;
  out.seed = seedOf(out);
  return out;
}
// 시간순으로 쌓은 값 → 높이 48칸. 칸 한가운데의 값
export const cellsOf = (laid, k, many = CELLS) =>
  Array.from({ length: many }, (_, i) => {
    const x = riseAt.back((i + 0.5) / many) * (laid.length - 1),
      j = Math.floor(x),
      b = laid[Math.min(j + 1, laid.length - 1)];
    return laid[j][k] + (b[k] - laid[j][k]) * (x - j);
  });
// 같은 자료는 같은 씨앗값
export function seedOf(v) {
  let h = 2166136261;
  for (const list of [v.loud, v.pitch, v.wobble, [v.seconds]])
    for (const x of list) h = Math.imul(h ^ Math.round((x ?? -99) * 64), 16777619);
  return h & 0x7fffffff;
}

/* ---------- 마이크 ---------- */
// 실패하면 던진다. 부르는 쪽은 언제나 손으로 빚기로 이어 준다
export async function openMic(onFrame, onLost) {
  if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode) throw new Error('no microphone');
  const context = new AudioContext({ latencyHint: 'interactive' }); // 누른 순간에 만들어야 iOS가 허락한다
  let stream,
    node,
    closed = false;
  const session = type => {
    try {
      if (navigator.audioSession) navigator.audioSession.type = type;
    } catch {}
  };
  function close() {
    if (closed) return;
    closed = true;
    stream?.getTracks().forEach(t => t.stop());
    if (node) node.port.onmessage = null;
    context.close().catch(() => {});
    session('playback');
  }
  try {
    session('play-and-record');
    const ready = context.audioWorklet.addModule(new URL('./worklet.js', import.meta.url));
    ready.catch(() => {});
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
    });
    await ready;
    if (context.state !== 'running') await context.resume();
  } catch (e) {
    close();
    throw e;
  }
  const [track] = stream.getAudioTracks();
  const lost = () => !closed && onLost();
  track.addEventListener('ended', lost);
  context.addEventListener('statechange', () => context.state === 'interrupted' && lost()); // 전화가 온 아이폰
  const ear = createEar(context.sampleRate);
  node = new AudioWorkletNode(context, 'gather', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
  node.port.onmessage = e => onFrame(ear.hear(e.data));
  context.createMediaStreamSource(stream).connect(node); // 스피커로는 잇지 않는다
  return { close, track, settings: track.getSettings() };
}
