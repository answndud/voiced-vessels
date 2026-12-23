// 작업실의 주변 소리. 모두 계산으로 만들고, 사용자가 켜거나 굽기를 누르기 전에는 아무것도 시작하지 않는다.
// 길이가 서로 다른 잡음을 겹치고 새소리는 그때그때 새로 지어, 되풀이되는 자리가 들리지 않는다.
import { burst, crackle, sizzle } from './fire.js';

export function createSound(ring) {
  let on = false,
    parts = null,
    held = false,
    bird = 6,
    ting = 0,
    spark = 0, // 다음에 나무가 튈 시각(소리 장치의 시계)
    wait = 0;
  const now = { wheel: 0, fire: 0 };
  function build() {
    const c = ring.open(),
      all = new GainNode(c, { gain: 0 });
    all.connect(ring.out);
    // 갈색 잡음 한 겹. seconds가 서로 달라 함께 되풀이되지 않는다
    const layer = (seconds, type, frequency, Q, level) => {
      const n = Math.round(c.sampleRate * seconds),
        b = c.createBuffer(1, n, c.sampleRate),
        d = b.getChannelData(0),
        mend = Math.round(c.sampleRate * 0.5);
      let v = 0;
      const raw = new Float32Array(n + mend);
      for (let i = 0; i < raw.length; i++) raw[i] = v = v * 0.985 + (Math.random() * 2 - 1) * 0.12;
      for (let i = 0; i < n; i++) d[i] = i < mend ? raw[i] * Math.sqrt(i / mend) + raw[n + i] * Math.sqrt(1 - i / mend) : raw[i]; // 이음매를 겹쳐 지운다
      const s = new AudioBufferSourceNode(c, { buffer: b, loop: true }),
        f = new BiquadFilterNode(c, { type, frequency, Q }),
        g = new GainNode(c, { gain: level });
      s.connect(f).connect(g).connect(all);
      s.start();
      return { g: g.gain, f: f.frequency };
    };
    // 지글거림 두 겹. 길이와 좌우가 서로 달라 함께 되풀이되지 않는다
    const fry = new GainNode(c, { gain: 0 }),
      warm = new BiquadFilterNode(c, { type: 'lowpass', frequency: 5200, Q: 0.3 });
    fry.connect(warm).connect(all);
    for (const [seconds, pan] of [
      [4.7, -0.45],
      [6.1, 0.45],
    ]) {
      // prettier-ignore
      const b = c.createBuffer(1, Math.round(c.sampleRate * seconds), c.sampleRate);
      b.copyToChannel(sizzle(c.sampleRate, seconds, Math.random), 0);
      const s = new AudioBufferSourceNode(c, { buffer: b, loop: true });
      s.connect(new StereoPannerNode(c, { pan })).connect(fry);
      s.start();
    }
    parts = {
      fry: fry.gain,
      warm,
      all: all.gain,
      air: layer(7.3, 'lowpass', 420, 0.3, 0.05),
      leaf: layer(11.9, 'bandpass', 2300, 0.5, 0.016),
      wheel: layer(5.1, 'lowpass', 130, 0.6, 0),
      fire: layer(6.7, 'lowpass', 210, 0.4, 0),
      roar: layer(9.1, 'bandpass', 620, 0.6, 0),
      out: all,
    };
  }
  // 멀리 있는 새: 서너 마디를 그때그때 다르게 짓는다
  function sing() {
    const c = ring.context,
      t0 = c.currentTime + 0.05,
      low = 2100 + Math.random() * 1100,
      far = 0.006 + Math.random() * 0.007,
      soft = new BiquadFilterNode(c, { type: 'lowpass', frequency: 3600 }),
      side = new StereoPannerNode(c, { pan: -0.8 + Math.random() * 0.7 });
    soft.connect(side).connect(parts.out);
    let t = t0;
    for (let n = 2 + Math.floor(Math.random() * 4); n--;) {
      const o = new OscillatorNode(c),
        g = new GainNode(c, { gain: 0 }),
        long = 0.07 + Math.random() * 0.13,
        a = low * (0.92 + Math.random() * 0.3);
      o.frequency.setValueAtTime(a, t);
      o.frequency.exponentialRampToValueAtTime(a * (0.82 + Math.random() * 0.42), t + long);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(far, t + long * 0.35);
      g.gain.linearRampToValueAtTime(0, t + long);
      o.connect(g).connect(soft);
      o.start(t);
      o.stop(t + long + 0.02);
      t += long + 0.05 + Math.random() * 0.16;
    }
  }
  // 앞으로 0.3초 안에 튈 것을 미리 걸어 둔다. 화면이 잠깐 늦어도 소리는 끊기지 않는다
  function wood(heat) {
    const c = ring.context;
    if (spark < c.currentTime) spark = c.currentTime + 0.03;
    while (spark < c.currentTime + 0.3) {
      const { list, next } = burst(heat, Math.random);
      for (const { at, size, level, side } of list) {
        const samples = crackle(c.sampleRate, size, Math.random),
          b = c.createBuffer(1, samples.length, c.sampleRate);
        b.copyToChannel(samples, 0);
        const s = new AudioBufferSourceNode(c, { buffer: b });
        s.connect(new GainNode(c, { gain: level * 1.25 * Math.sqrt(heat) }))
          .connect(new StereoPannerNode(c, { pan: side }))
          .connect(parts.warm);
        s.start(spark + at);
      }
      spark += next;
    }
  }
  return {
    get on() {
      return on;
    },
    set(v) {
      on = v;
      if (on && !parts) build();
      else if (on) ring.open();
    },
    // 빚는 동안은 완전히 조용하다
    hold(v) {
      held = v;
      if (!ring.context) return;
      if (v) ring.context.suspend().catch(() => {});
      else if (on) ring.open();
    },
    // wheel: 물레 빠르기 0~1, fire: 불 0~1, cooling: 식는 중인지, shape: 식는 그릇
    step(dt, { wheel, fire, cooling }) {
      if (!parts) return;
      // 장면마다 바꾸면 소리 장치에 할 일이 쌓인다. 초당 여덟 번이면 충분히 부드럽다
      if ((wait += dt) < 0.12) return;
      dt = wait;
      wait = 0;
      const t = ring.context.currentTime,
        to = (p, v, k = 0.25) => p.setTargetAtTime(v, t, k);
      to(parts.all, on && !held ? 1 : 0, 0.4);
      if (!on || held) return;
      now.wheel += (wheel - now.wheel) * Math.min(1, dt * 3);
      now.fire += (fire - now.fire) * Math.min(1, dt * 3);
      to(parts.air.g, 0.05 * (1 - 0.6 * now.fire));
      to(parts.wheel.g, 0.09 * now.wheel * (1 - 0.8 * now.fire));
      to(parts.fire.g, 0.06 * now.fire * (0.8 + 0.4 * Math.random()), 0.16);
      to(parts.roar.g, 0.045 * now.fire * (0.5 + Math.random()), 0.12);
      to(parts.fry, 0.85 * now.fire * (0.7 + 0.6 * Math.random()), 0.18);
      if (now.fire > 0.06) wood(Math.min(1, now.fire));
      if (now.fire < 0.1 && (bird -= dt) < 0) {
        sing();
        bird = 5 + Math.random() * 13;
      }
      // 식으면서 유약에 금이 가는 소리
      if (cooling && (ting -= dt) < 0) {
        ring.tick(cooling);
        ting = 0.35 + Math.random() * 1.1;
      }
      if (!cooling) ting = 0.7;
    },
  };
}
