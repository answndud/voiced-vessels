// 유약을 붓는 소리. 화면과 소리 장치 없이도 돌아가는 순수한 계산이다.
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
