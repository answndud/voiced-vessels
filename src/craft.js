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

// 그림 그리는 가는 붓: 부드러운 털끝이 하나씩 스치는 작은 소리를 촘촘히 겹쳐 사근사근하게. 끝과 처음이 이어진다
export function whisper(rate, seconds, rnd) {
  const n = Math.round(rate * seconds),
    out = new Float32Array(n);
  for (let k = Math.round(seconds * 170); k--;) {
    const from = Math.floor(rnd() * n),
      m = Math.round(rate * (0.012 + 0.03 * rnd())),
      // 1초에 다섯 번쯤 일렁여 '사근, 사근' 하는 결을 준다
      sway = 0.55 + 0.45 * Math.sin((TAU * Math.round(seconds * 5) * from) / n),
      level = (0.25 + 0.75 * rnd() ** 2) * sway,
      soft = 0.2 + 0.16 * rnd();
    let a = 0,
      b = 0,
      c = 0;
    for (let i = 0; i < m; i++) {
      a += (rnd() * 2 - 1 - a) * soft;
      b += (a - b) * 0.14;
      c += (a - b - c) * 0.4;
      out[(from + i) % n] += c * level * Math.sin((Math.PI * i) / m) ** 2;
    }
  }
  return out;
}
