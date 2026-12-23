// 유약을 붓고 붓질하는 소리. 화면과 소리 장치 없이도 돌아가는 순수한 계산이다.
const TAU = Math.PI * 2;
const smooth = (a, b, v) => ((v = Math.max(0, Math.min(1, (v - a) / (b - a)))), v * v * (3 - 2 * v));

// 걸쭉한 유약이 쪼르르 흐르는 소리. 물보다 되직해서 방울이 낮고 둥글며, 끝에는 몇 방울이 똑똑 떨어진다
export function pouring(rate, seconds, rnd) {
  const n = Math.round(rate * (seconds + 0.7)),
    out = new Float32Array(n),
    flow = t => smooth(0, 0.16, t) * (1 - 0.35 * smooth(0.2, seconds, t)) * (1 - smooth(seconds - 0.35, seconds, t));
  const bubble = (t, f, level) => {
    const from = Math.round(t * rate),
      fall = 7.5 / f + 0.007,
      rise = 1.5 + 5 * rnd(), // 방울이 닫히며 음이 살짝 올라간다
      m = Math.min(n - from, Math.round(fall * 6 * rate));
    let phase = 0;
    for (let i = 0; i < m; i++) {
      const s = i / rate;
      phase += (TAU * f * (1 + rise * s)) / rate;
      out[from + i] += level * Math.min(1, s / 0.0018) * Math.exp(-s / fall) * Math.sin(phase);
    }
  };
  for (let t = 0.03; t < seconds; t -= Math.log(1 - rnd()) / 62)
    bubble(t, 330 + 900 * rnd() ** 1.7, (0.05 + 0.24 * rnd() ** 2.5) * flow(t));
  for (let t = seconds - 0.05, k = 3; k--; t += 0.1 + 0.12 * rnd()) bubble(t, 480 + 420 * rnd(), 0.05 + 0.03 * k);
  // 그릇 벽을 타고 내려가는 부드러운 결
  let a = 0,
    b = 0,
    c = 0,
    wave = 0.5;
  for (let i = 0; i < n; i++) {
    a += (rnd() * 2 - 1 - a) * 0.16;
    b += (a - b) * 0.012;
    wave += (rnd() - 0.5) * 0.004 + (0.5 - wave) * 0.0004;
    c += (a - b - c) * 0.12;
    out[i] += c * 0.2 * flow(i / rate) * (0.6 + 0.8 * wave);
  }
  return out;
}

// 붓털이 겉면을 쓸고 가는 결. 털 하나하나가 걸렸다 풀리며 세기가 잘게 흔들린다
export function bristle(rate, seconds, rnd) {
  const n = Math.round(rate * seconds),
    out = new Float32Array(n);
  let a = 0,
    b = 0,
    c = 0,
    hair = 0.5,
    to = 0.5;
  for (let i = 0; i < n; i++) {
    a += (rnd() * 2 - 1 - a) * 0.24;
    b += (a - b) * 0.05;
    c += (a - b - c) * 0.22; // 날카로운 쪽을 두 번 깎아 털처럼 부드럽게
    if (i % 220 === 0) to = 0.35 + 0.65 * rnd();
    hair += (to - hair) * 0.012;
    out[i] = c * hair;
  }
  return out;
}

// 붓질 한 번: 닿으며 커지고, 끝에서 가볍게 들린다
export function swish(rate, seconds, rnd) {
  const out = bristle(rate, seconds, rnd);
  for (let i = 0; i < out.length; i++) {
    const t = i / out.length;
    out[i] *= smooth(0, 0.28, t) * (1 - smooth(0.45, 1, t));
  }
  return out;
}

// 그림 그리는 부드러운 붓: 알갱이나 박자 없이 한 결로 이어지는 소리가 아주 천천히 부풀었다 잦아든다.
// 같은 잡음을 두 바퀴 걸러 두 번째 바퀴만 쓰므로 끝과 처음이 저절로 이어진다
export function whisper(rate, seconds, rnd) {
  const n = Math.round(rate * seconds),
    raw = Float32Array.from({ length: n }, () => rnd() * 2 - 1),
    out = new Float32Array(n);
  let a = 0,
    b = 0,
    c = 0,
    low = 0;
  for (let i = 0; i < n * 2; i++) {
    a += (raw[i % n] - a) * 0.2;
    b += (a - b) * 0.2;
    c += (b - c) * 0.2; // 날카로운 쪽을 세 번 깎는다
    low += (c - low) * 0.06; // 웅웅거리는 낮은 쪽을 던다
    if (i >= n) out[i - n] = (c - low) * (1 + 0.22 * Math.sin((TAU * 3 * i) / n) + 0.12 * Math.sin((TAU * 5 * i) / n + 1));
  }
  return out;
}
