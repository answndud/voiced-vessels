// 그릇의 울림. 위쪽은 순수 계산(어떤 음이 나는지, 소리의 모양), 아래쪽만 스피커를 만진다.
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const FIVE = [-5, -3, 0, 2, 4, 7, 9, 12]; // 거슬리지 않는 5음 음계(으뜸음에서 잰 반음)

/* ---------- 순수 계산 ---------- */
// 그릇의 성격: size 0 작고 두꺼움 ~ 1 크고 얇음, hollow 입구가 좁아 속이 울리는 정도
export function body({ H, R, T }) {
  const wide = Math.max(...R),
    thick = T.reduce((a, b) => a + b, 0) / T.length;
  return {
    size: clamp((H * wide - 60) / 170, 0, 1) * 0.75 + clamp((0.6 - thick) / 0.22, 0, 1) * 0.25,
    hollow: clamp((0.85 - R[R.length - 1] / wide) / 0.5, 0, 1),
  };
}
// 높이 h(0~1)에 담긴 음(MIDI 번호). 말의 오르내림은 남기고, 5음 음계 쪽으로 절반만 당긴다
export function noteAt(shape, h) {
  const tune = shape.tune?.length ? shape.tune : [0],
    { size } = body(shape);
  const sorted = [...tune].sort((a, b) => a - b),
    usual = sorted[sorted.length >> 1],
    x = clamp(h, 0, 1) * (tune.length - 1),
    j = Math.min(tune.length - 2, Math.floor(x));
  const here = tune.length > 1 ? mix(tune[j], tune[j + 1], x - j) : tune[0];
  // 목소리에서 옥타브 단위로 올려 그릇의 크기에 맞는 자리로 옮긴다
  const home = usual + 12 * Math.round((mix(80, 68, size) - usual) / 12),
    up = clamp((here - usual) * 1.25, -13, 13);
  const oct = Math.round(up / 12) * 12,
    near = FIVE.reduce((a, b) => (Math.abs(b - (up - oct)) < Math.abs(a - (up - oct)) ? b : a));
  return home + mix(up, near + oct, 0.5);
}
export const hertz = midi => 440 * 2 ** ((midi - 69) / 12);

const MODES = [
  [1, 1],
  [2.32, 0.42],
  [4.25, 0.2],
  [6.63, 0.09],
  [9.38, 0.04],
];
// 한 번 친 소리. rnd는 0~1을 돌려주는 함수: 칠 때마다 조금씩 다르게 한다
export function struck(rate, { midi, size = 0.5, hollow = 0, fired = true, hard = 0.8 }, rnd = Math.random) {
  const f = hertz(midi),
    long = fired ? mix(1.5, 2.8, size) : 0.22,
    out = new Float32Array(Math.ceil(rate * (long + 0.05)));
  const add = (hz, level, fall, phase = 0) => {
    // 삼각함수를 매번 부르지 않고 돌려 가며 만든다
    const w = (2 * Math.PI * hz) / rate,
      k = Math.exp(-6.9 / (fall * rate)),
      c = Math.cos(w) * k,
      s = Math.sin(w) * k;
    let x = Math.sin(phase) * level,
      y = Math.cos(phase) * level;
    for (let i = 0; i < out.length; i++) {
      out[i] += x;
      [x, y] = [x * c + y * s, y * c - x * s];
    }
  };
  if (fired) {
    for (const [ratio, level] of MODES) {
      const hz = f * ratio * (1 + (rnd() - 0.5) * 0.004);
      if (hz > 9500) break;
      const fall = long / ratio ** 0.85,
        l = level * mix(0.75, 1.2, rnd()) * (ratio > 1 ? mix(0.55, 1.15, hard) : 1);
      // 완벽한 원이 아니라서 같은 울림이 아주 가까운 둘로 갈라져 천천히 일렁인다
      add(hz, l * 0.62, fall);
      add(hz * (1.0012 + 0.0014 * rnd()), l * 0.38, fall * 0.92, 0.4);
    }
    if (hollow > 0.05) add(mix(250, 130, size), 0.4 * hollow, 0.35);
  } else {
    add(mix(165, 105, size) * (0.96 + 0.08 * rnd()), 1, 0.13);
    add(mix(290, 210, size), 0.3, 0.06);
  }
  // 손끝이 닿는 아주 짧은 소리
  let soft = 0;
  const touch = Math.round(rate * (fired ? 0.006 : 0.025)),
    dull = fired ? 0.35 : 0.07;
  for (let i = 0; i < touch; i++) {
    soft += ((rnd() * 2 - 1) * (1 - i / touch) ** 2 - soft) * dull;
    out[i] += soft * (fired ? 0.22 : 0.9);
  }
  const rise = Math.round(rate * 0.0012),
    end = Math.round(rate * 0.04);
  let peak = 0;
  for (let i = 0; i < out.length; i++) {
    if (i < rise) out[i] *= i / rise;
    if (i > out.length - end) out[i] *= (out.length - i) / end;
    peak = Math.max(peak, Math.abs(out[i]));
  }
  const level = (hard * (fired ? 0.5 : 0.42)) / (peak || 1);
  for (let i = 0; i < out.length; i++) out[i] *= level;
  return out;
}

/* ---------- 스피커 ---------- */
export function createRing() {
  let context = null,
    out,
    room,
    rubbing = null;
  // 처음 치는 순간에 만든다. 그전에는 소리 장치를 켜지 않는다
  function open() {
    if (!context) {
      context = new AudioContext({ latencyHint: 'interactive' });
      const calm = new DynamicsCompressorNode(context, { threshold: -14, ratio: 4, attack: 0.002, release: 0.2 });
      out = new GainNode(context, { gain: 0.8 });
      room = new ConvolverNode(context, { buffer: echo(context) });
      out.connect(calm);
      out
        .connect(room)
        .connect(new GainNode(context, { gain: 0.16 }))
        .connect(calm);
      calm.connect(context.destination);
    }
    if (context.state !== 'running') context.resume().catch(() => {});
    return context;
  }
  // 회벽 방의 짧은 울림
  function echo(c) {
    const n = Math.round(c.sampleRate * 0.7),
      b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let soft = 0;
      for (let i = 0; i < n; i++) d[i] = soft += ((Math.random() * 2 - 1) * Math.exp((-6 * i) / n) - soft) * 0.35;
    }
    return b;
  }
  function play(samples, level = 1, to = out) {
    const b = context.createBuffer(1, samples.length, context.sampleRate);
    b.copyToChannel(samples, 0);
    const s = new AudioBufferSourceNode(context, { buffer: b });
    s.connect(new GainNode(context, { gain: level })).connect(to);
    s.start();
  }
  let last = null; // 검사용: 마지막으로 낸 음
  return {
    get context() {
      return context;
    },
    get last() {
      return last;
    },
    get out() {
      return out;
    },
    open,
    play,
    strike(shape, h, fired) {
      open();
      const midi = noteAt(shape, h);
      last = { h, midi, fired };
      play(
        struck(context.sampleRate, { midi: midi + (Math.random() - 0.5) * 0.06, ...body(shape), fired, hard: 0.72 + 0.2 * Math.random() }),
      );
    },
    // 식으면서 "팅" 하고 우는 작은 소리
    tick(shape) {
      const midi = noteAt(shape, Math.random()) + 12;
      play(struck(context.sampleRate, { midi, size: 0, hollow: 0, hard: 0.6 }), 0.07 + 0.11 * Math.random());
    },
    // 손끝으로 훑기. pace: 0~1 빠르기
    rub(shape, h, loud, pace) {
      const c = open(),
        t = c.currentTime,
        midi = noteAt(shape, h),
        f = hertz(midi);
      last = { h, midi, fired: true };
      if (!rubbing) {
        const gain = new GainNode(c, { gain: 0 }),
          grain = new GainNode(c, { gain: 0 }),
          tones = [
            [1, 0.5],
            [1.003, 0.32],
            [2.32, 0.09],
          ].map(([ratio, level]) => {
            const o = new OscillatorNode(c, { frequency: f * ratio });
            o.connect(new GainNode(c, { gain: level })).connect(gain);
            o.start();
            return [o, ratio];
          });
        const b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate),
          d = b.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
        const noise = new AudioBufferSourceNode(c, { buffer: b, loop: true }),
          band = new BiquadFilterNode(c, { type: 'bandpass', frequency: 1800, Q: 0.8 });
        noise.connect(band).connect(grain).connect(out);
        noise.start();
        gain.connect(out);
        rubbing = { gain, grain, tones, noise, band };
      }
      for (const [o, ratio] of rubbing.tones) o.frequency.setTargetAtTime(f * ratio, t, 0.035);
      rubbing.gain.gain.setTargetAtTime(0.34 * (0.35 + 0.65 * loud) * pace, t, 0.05);
      rubbing.grain.gain.setTargetAtTime(0.022 * (0.4 + loud) * pace, t, 0.03);
      rubbing.band.frequency.setTargetAtTime(1200 + 1500 * pace, t, 0.05);
    },
    // 손끝이 멈추면 잦아든다. 떼면 울림을 남기고 끝난다
    rest(done) {
      if (!rubbing) return;
      const t = context.currentTime;
      rubbing.gain.gain.setTargetAtTime(0, t, done ? 0.35 : 0.14);
      rubbing.grain.gain.setTargetAtTime(0, t, 0.04);
      if (!done) return;
      for (const [o] of rubbing.tones) o.stop(t + 2.4);
      rubbing.noise.stop(t + 0.5);
      rubbing = null;
    },
  };
}
