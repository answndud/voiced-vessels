// 작업실의 주변 소리. 장작과 붓 소리는 녹음이고 나머지는 계산으로 만든다. 사용자가 켜거나 유약 입히기를 누르기 전에는 아무것도 시작하지 않는다.
// 길이가 서로 다른 잡음을 겹치고 새소리는 그때그때 새로 지어, 되풀이되는 자리가 들리지 않는다.
import { pouring } from './craft.js';
import { struck } from './ring.js';

export function createSound(ring) {
  let on = false,
    parts = null,
    held = false,
    bird = 6,
    ting = 0,
    file = null, // 장작 타는 소리(받는 중인 약속)
    wood = null, // 이어 붙일 수 있게 다듬은 소리
    burning = null, // 지금 타고 있는 것
    wait = 0;
  const now = { wheel: 0, fire: 0, near: 0 },
    playing = new Set(); // 걸어 둔 소리. 빚으러 돌아가면 함께 거둔다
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
    parts = {
      all: all.gain,
      air: layer(7.3, 'lowpass', 420, 0.3, 0.018),
      leaf: layer(11.9, 'bandpass', 2300, 0.5, 0.008),
      wheel: layer(5.1, 'lowpass', 130, 0.6, 0),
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
  // 녹음의 끝 1.5초를 처음과 겹쳐, 되풀이해도 이음매가 들리지 않게 한다
  function loop(b) {
    const mend = Math.round(b.sampleRate * 1.5),
      n = b.length - mend,
      to = ring.context.createBuffer(b.numberOfChannels, n, b.sampleRate);
    for (let ch = 0; ch < b.numberOfChannels; ch++) {
      const from = b.getChannelData(ch),
        d = to.getChannelData(ch);
      d.set(from.subarray(0, n));
      for (let i = 0; i < mend; i++) d[i] = from[i] * Math.sqrt(i / mend) + from[n + i] * Math.sqrt(1 - i / mend);
    }
    return to;
  }
  // 유약을 고르는 동안 미리 받아 둔다. 받지 못하면 그 소리만 없이 그대로 이어진다
  const fetchFire = () => (file ??= grab('fire'));
  const grab = name =>
    fetch(new URL(`../sounds/${name}.mp3`, import.meta.url))
      .then(r => (r.ok ? r.arrayBuffer() : Promise.reject()))
      .catch(() => null);
  // 붓 녹음: 붓질 세 군데가 2.11초로 이어져 돈다. 앞뒤 0.15초는 한 바퀴가 겹친 여유라, 파일을 푸는 방식이 달라도 이음매가 없다
  const ROUND = 2.11,
    TOUCH = [0.15, 1.31, 1.73]; // 붓질이 시작되는 곳
  let hair = null, // 푼 녹음
    asked = false,
    pen = null; // 지금 긋고 있는 붓
  function dipBrush() {
    if (asked) return;
    asked = true;
    grab('brush')
      .then(data => data && ring.context.decodeAudioData(data))
      .then(b => (hair = b ?? null))
      .catch(() => {});
  }
  // 붓 하나를 겉면에 댄다. 댈 때마다 시작하는 곳과 빠르기가 조금씩 달라 같은 소리가 되풀이되지 않는다
  function touch(when, rate, pan) {
    const c = ring.context,
      s = new AudioBufferSourceNode(c, {
        buffer: hair,
        loop: true,
        loopStart: 0.1,
        loopEnd: 0.1 + ROUND,
        playbackRate: rate * (0.95 + 0.1 * Math.random()),
      }),
      g = new GainNode(c, { gain: 0 });
    s.connect(g).connect(new StereoPannerNode(c, { pan })).connect(parts.out);
    s.start(when, TOUCH[Math.floor(Math.random() * TOUCH.length)]);
    playing.add(s);
    s.onended = () => playing.delete(s);
    return { s, g: g.gain, until: 0 };
  }
  let opening = false;
  function burn(level) {
    const c = ring.context;
    if (!wood) {
      if (opening) return;
      opening = true;
      fetchFire()
        .then(data => data && c.decodeAudioData(data.slice(0)))
        .then(b => b && (wood = loop(b)))
        .catch(() => {}); // 한 번 실패하면 다시 조르지 않는다
      return;
    }
    if (!burning) {
      const s = new AudioBufferSourceNode(c, { buffer: wood, loop: true }),
        g = new GainNode(c, { gain: 0 });
      s.connect(g).connect(parts.out);
      s.start(0, 1.5);
      burning = { s, g: g.gain };
    }
    burning.g.setTargetAtTime(level, c.currentTime, 0.3);
  }
  function out() {
    if (!burning) return;
    burning.g.setTargetAtTime(0, ring.context.currentTime, 0.4);
    burning.s.stop(ring.context.currentTime + 2.5);
    burning = null;
  }
  // 만든 소리 하나를 after초 뒤에 낸다
  function cue(samples, after, level, pan = 0) {
    const c = ring.context,
      b = c.createBuffer(1, samples.length, c.sampleRate);
    b.copyToChannel(samples, 0);
    const s = new AudioBufferSourceNode(c, { buffer: b });
    s.connect(new GainNode(c, { gain: level }))
      .connect(new StereoPannerNode(c, { pan }))
      .connect(parts.out);
    s.start(c.currentTime + after);
    playing.add(s);
    s.onended = () => playing.delete(s);
  }
  return {
    ready() {
      fetchFire();
      dipBrush();
    },
    get brushing() {
      return !!pen && ring.context.currentTime < pen.until;
    },
    // 그림을 그리는 붓. 손이 움직일 때마다 부른다. pace: 0~1 빠르기. 부르지 않으면 스스로 잦아든다
    brush(pace) {
      if (!on || held || !parts) return;
      if (!hair) return dipBrush();
      const t = ring.context.currentTime;
      if (!pen || t > pen.until) pen = touch(t, 1, 0);
      pen.g.cancelScheduledValues(t);
      pen.g.setTargetAtTime(0.46 * (0.35 + 0.65 * pace), t, 0.06);
      pen.g.setTargetAtTime(0, t + 0.12, 0.09);
      pen.until = t + 0.3;
      pen.s.stop(t + 0.9);
    },
    // 유약 붓기. 시각은 bowls.js에서 사발이 움직이는 때와 같다. brushed: 귀얄로 바르는 분청인지
    pour(brushed) {
      if (!on || held || !parts) return;
      const c = ring.context,
        rnd = Math.random,
        clay = (midi, hard) => struck(c.sampleRate, { midi, size: 0, hard });
      cue(clay(83 + 2 * rnd(), 0.35), 0.06, 0.13, 0.3); // 사발이 상을 떠나며 달그락
      cue(pouring(c.sampleRate, 1.6, rnd), 1.0, 1.05, 0.12);
      // 넓은 귀얄이라 가는 붓보다 느리고 낮게 네 번
      if (brushed && hair)
        for (let k = 0; k < 4; k++) {
          const at = c.currentTime + 1.25 + k * 0.46 + 0.06 * rnd(),
            { s, g } = touch(at, 0.8, k % 2 ? 0.25 : -0.25);
          g.setTargetAtTime(0.5, at, 0.05);
          g.setTargetAtTime(0, at + 0.24, 0.07);
          s.stop(at + 0.7);
        }
      cue(struck(c.sampleRate, { midi: 60, size: 0, fired: false }), 3.68, 0.3, 0.3); // 내려놓는 소리
      cue(clay(80 + 2 * rnd(), 0.3), 3.69, 0.11, 0.3);
    },
    get burning() {
      return !!burning;
    },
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
      if (v) for (const s of playing) s.stop();
      if (!ring.context) return;
      if (v) ring.context.suspend().catch(() => {});
      else if (on) ring.open();
    },
    // wheel: 물레 빠르기 0~1, fire: 불 0~1, cooling: 식는 중인지, shape: 식는 그릇
    step(dt, { wheel, fire, cooling, near }) {
      if (!parts) return;
      // 장면마다 바꾸면 소리 장치에 할 일이 쌓인다. 초당 여덟 번이면 충분히 부드럽다
      if ((wait += dt) < 0.12) return;
      dt = wait;
      wait = 0;
      const t = ring.context.currentTime,
        to = (p, v, k = 0.25) => p.setTargetAtTime(v, t, k);
      to(parts.all, on && !held ? 1 : 0, 0.4);
      if (!on) out(); // 끄면 불도 멈춘다
      if (!on || held) return;
      now.wheel += (wheel - now.wheel) * Math.min(1, dt * 3);
      now.fire += (fire - now.fire) * Math.min(1, dt * 3);
      now.near += ((near ? 1 : 0) - now.near) * Math.min(1, dt * 1.5);
      // 유약을 고를 때는 바탕 소음을 낮춰 붓는 소리와 붓질이 앞에 들리게 한다
      to(parts.air.g, (0.034 - 0.016 * now.near) * (1 - 0.6 * now.fire));
      to(parts.leaf.g, 0.012 - 0.004 * now.near);
      to(parts.wheel.g, 0.09 * now.wheel * (1 - 0.8 * now.fire) * (1 - 0.7 * now.near));
      if (now.fire > 0.02) burn(2 * now.fire ** 0.6);
      else out();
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
