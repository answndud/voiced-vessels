// 장작 타는 소리의 조각들. 화면과 소리 장치 없이도 돌아가는 순수한 계산이라 그대로 검사할 수 있다.
const TAU = Math.PI * 2;

// 바탕에 깔리는 지글거림: 아주 작은 터짐이 불규칙하게 촘촘히 쌓인 것. 양 끝이 이어져 되풀이해도 이음매가 없다
export function sizzle(rate, seconds, rnd) {
  const n = Math.round(rate * seconds),
    out = new Float32Array(n);
  let flow = 0.5;
  for (let t = 0; t < seconds;) {
    flow += (rnd() - 0.5) * 0.16 + (0.5 - flow) * 0.03; // 잦아들었다 몰려온다
    const crowd = Math.max(0.12, Math.min(1, flow));
    t -= Math.log(1 - rnd()) / (25 + 95 * crowd);
    const long = 0.0012 + 0.0055 * rnd() ** 2,
      f = 1100 + 3600 * rnd() ** 1.5,
      level = 0.05 + 0.5 * rnd() ** 5,
      phase = rnd() * TAU,
      from = Math.round(t * rate),
      m = Math.round(long * 6 * rate);
    for (let i = 0; i < m; i++) {
      const s = i / rate;
      out[(from + i) % n] += level * Math.min(1, i / 14) * Math.exp(-s / long) * Math.sin(TAU * f * s + phase) * (0.55 + 0.45 * rnd());
    }
  }
  return out;
}

// 나무가 튀는 소리 하나. size 0: 작은 "탁" ~ 1: 굵게 갈라지는 "딱"
export function crackle(rate, size, rnd) {
  const long = 0.006 + 0.012 * rnd() + 0.03 * size,
    n = Math.round(rate * (long * 7 + 0.004)),
    out = new Float32Array(n),
    // 나뭇조각마다 다른 두 울림과, 굵은 것에만 실리는 낮은 몸통 소리
    f1 = (820 + 1500 * rnd()) * (1 - 0.45 * size),
    f2 = f1 * (1.7 + 0.8 * rnd()),
    body = 95 + 70 * rnd(),
    lead = Math.round(rate * 0.0004);
  let soft = 0,
    peak = 1e-6;
  for (let i = 0; i < n; i++) {
    const s = i / rate;
    soft += (rnd() * 2 - 1 - soft) * 0.42; // 날카로운 끝을 깎은 잡음
    const grain = soft * Math.exp(-s / (long * 0.42)),
      wood = Math.sin(TAU * f1 * s) * Math.exp(-s / (long * 0.7)) * 0.5 + Math.sin(TAU * f2 * s) * Math.exp(-s / (long * 0.3)) * 0.28,
      low = size * Math.sin(TAU * body * s) * Math.exp(-s / (long * 1.5)) * 0.8;
    const v = (grain * 1.5 + wood * (0.6 + 0.4 * rnd()) + low) * Math.min(1, i / lead) * Math.min(1, (n - i) / (rate * 0.003));
    out[i] = v;
    peak = Math.max(peak, Math.abs(v));
  }
  for (let i = 0; i < n; i++) out[i] /= peak;
  return out;
}

// 다음 튐까지의 차례를 정한다. 고르게 튀면 기계 같으므로, 몇 번이 몰렸다가 한동안 쉰다
// 돌려주는 값: [{ at: 지금부터 몇 초 뒤, size, level, side }], next: 다음 무리까지의 초
export function burst(heat, rnd) {
  const big = rnd() < 0.2,
    list = [];
  let at = 0;
  if (big) {
    list.push({ at, size: 0.6 + 0.4 * rnd(), level: 0.55 + 0.35 * rnd(), side: rnd() * 1.1 - 0.55 });
    at += 0.03 + 0.05 * rnd();
  }
  for (let k = 1 + Math.floor(rnd() * (big ? 5 : 4)); k--;) {
    list.push({ at, size: 0.32 * rnd() ** 2, level: 0.09 + 0.36 * rnd() ** 2.2, side: rnd() * 1.4 - 0.7 });
    at += 0.018 + 0.13 * rnd() ** 1.8;
  }
  return { list, next: at + 0.07 - Math.log(1 - rnd()) * (0.17 + 0.6 * (1 - heat)) };
}
