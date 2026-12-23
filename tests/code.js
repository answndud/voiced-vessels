// 그릇을 주소에 담고 되살리는 계산을 검사한다. 브라우저 없이 1초 안쪽: npm test
import { cleanName, decode, encode, INKS, settleVoice, TIPS } from '../src/code.js';
import { keepWidths, random, SAMPLES, vessel, voiceFromWidths } from '../src/shape.js';

let failed = 0;
const ok = (name, value, note = '') => {
  if (!value) failed++;
  console.log(value ? '통과' : '실패', name, note);
};
const same = (a, b) =>
  JSON.stringify(a, (_, v) => (ArrayBuffer.isView(v) ? Array.from(v) : v)) ===
  JSON.stringify(b, (_, v) => (ArrayBuffer.isView(v) ? Array.from(v) : v));
const rnd = random(5);
// 실제 자료처럼 음이 없는 칸, 홈, 숨 쉰 자리가 섞인 목소리
const voices = [
  ...SAMPLES,
  ...Array.from({ length: 60 }, (_, n) => {
    const raw = Array.from({ length: 48 }, () => 0.2 + 1.6 * rnd());
    const voice = {
      ...voiceFromWidths(raw),
      seconds: 3 + 9 * rnd(),
      seed: Math.floor(rnd() * 2 ** 31),
      breath: raw.map(() => rnd()),
      wobble: raw.map(() => rnd()),
      groove: Array.from({ length: 192 }, () => rnd()),
      marks: [0.2 + 0.1 * rnd(), 0.6],
    };
    voice.pitch = voice.pitch.map(p => (rnd() < 0.2 ? null : p + 52 + 3 * rnd()));
    return n % 2 ? keepWidths(voice, raw) : voice;
  }),
];

{
  let off = 0,
    wall = 0,
    tall = 0,
    tune = 0,
    long = 0;
  for (const voice of voices) {
    const mine = settleVoice(voice),
      text = encode({ voice: mine, glaze: 1 }),
      theirs = decode(text);
    long = Math.max(long, text.length);
    if (!theirs || !same(vessel(theirs.voice), vessel(mine)) || encode({ ...theirs }) !== text) off++;
    const a = vessel(voice),
      b = vessel(mine);
    wall = Math.max(wall, ...a.R.map((r, i) => Math.abs(r - b.R[i])));
    tall = Math.max(tall, Math.abs(a.H - b.H));
    tune = Math.max(tune, ...a.tune.map((t, i) => (voice.pitch[i] === null ? 0 : Math.abs(t - b.tune[i]))));
  }
  ok('보낸 그릇과 받은 그릇의 값이 똑같음', !off, `${voices.length}개`);
  ok('줄여 담아도 원래 모양과 거의 같음', wall < 0.12 && tall < 0.3, `벽 ${(wall * 10).toFixed(1)}mm, 키 ${(tall * 10).toFixed(1)}mm`);
  ok('줄여 담아도 가락이 같음', tune < 0.26, `${tune.toFixed(2)}반음`);
  ok('그림이 없으면 300자 안쪽', long < 300, `${long}자`);
}
{
  const text = encode({ voice: SAMPLES[1], glaze: '#336699', name: '가나다라마바사아자차카타파하' }),
    gift = decode(text);
  ok('직접 고른 색과 이름이 담김', gift.glaze === '#336699' && gift.name === '가나다라마바사아자차카타', `${text.length}자`);
  let caught = 0,
    tried = 0;
  for (let i = 3; i < text.length; i++)
    for (const letter of ['A', '7', '_']) {
      if (text[i] === letter) continue;
      tried++;
      if (decode(text.slice(0, i) + letter + text.slice(i + 1)) === null) caught++;
    }
  for (let i = 0; i < text.length; i++, tried++) if (decode(text.slice(0, i)) === null) caught++;
  ok('잘리거나 고쳐진 주소를 모두 알아챔', caught === tried, `${tried}가지`);
  const odd = [
    '',
    'v1.',
    'v2.AAAA',
    '__proto__',
    'v1.%EA%B0%80',
    'v1.' + 'A'.repeat(300),
    'v1.' + 'x'.repeat(70000),
    text + 'A',
    null,
    undefined,
  ];
  ok(
    '엉뚱한 글자에도 멈추지 않음',
    odd.every(t => decode(t) === null),
  );
}
{
  const names = [
    ['<img src=x onerror=alert(1)>', '<img src=x o'],
    ['  엄마\n\t께  ', '엄마 께'],
    ['\u202e거꾸로\u200b', '거꾸로'],
    ['👩‍👩‍👧 우리', null],
    [null, ''],
  ];
  ok('이름에서 보이지 않는 글자를 빼고 열두 자로 자름', names.every(([a, b]) => (b === null ? Array.from(cleanName(a)).length <= 12 : cleanName(a) === b)), names.map(([a]) => cleanName(a)).join(' | ')); // prettier-ignore
  ok(
    '이름이 그대로 되돌아옴',
    names.every(([a]) => decode(encode({ voice: SAMPLES[0], glaze: 0, name: a })).name === cleanName(a)),
  );
}
{
  // 손으로 그은 듯한 곡선. 이음매를 넘고, 화면이 5픽셀마다 점을 찍은 것처럼 촘촘하다
  const size = { around: 40, long: 48 },
    curve = (n, u, v) => {
      const parts = [];
      let last = null;
      for (let i = 0; i < n; i++) {
        const p = [u + i * 0.004, v + 0.05 * Math.sin(i * 0.12)],
          b = Math.floor(last ? last[0] : p[0]);
        parts.push(last ? [last[0] - b, last[1], p[0] - b, p[1], 40] : [...p, ...p, 40]);
        last = p;
      }
      return parts;
    },
    strokes = [
      { hex: INKS[1], size: TIPS[1], erase: false, parts: curve(120, 0.8, 0.4) },
      { hex: '#12ab9f', size: TIPS[0], erase: false, parts: curve(1, 0.2, 0.3) },
      { hex: INKS[0], size: TIPS[2], erase: true, parts: curve(40, -3.3, 0.6) },
      { hex: INKS[2], size: TIPS[0], erase: false, parts: curve(700, 0.1, 0.5) }, // 두 바퀴 넘게 도는 줄
    ],
    text = encode({ voice: SAMPLES[2], glaze: 0, strokes, size }),
    got = decode(text).strokes;
  ok('붓질의 색, 굵기, 지우개가 그대로임', got.length === 4 && got.every((s, i) => s.size === strokes[i].size && s.erase === strokes[i].erase && (s.erase || s.hex === strokes[i].hex))); // prettier-ignore
  // 되살린 줄에서 원래 점까지 가장 먼 거리
  let far = 0;
  strokes.forEach((s, n) => {
    const line = got[n].lines[0].map(([u, v]) => [u * size.around, v * size.long]);
    let turn = null;
    for (const [, , u1, v1] of s.parts) {
      let best = 1e9;
      for (let k = -4; k <= 4; k++) {
        if (turn !== null && Math.abs(k - turn) > 1) continue;
        const x = (u1 + k) * size.around,
          y = v1 * size.long;
        for (let i = 0; i < Math.max(1, line.length - 1); i++) {
          const [ax, ay] = line[i],
            [bx, by] = line[Math.min(line.length - 1, i + 1)],
            l = (bx - ax) ** 2 + (by - ay) ** 2,
            f = l ? Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l)) : 0;
          best = Math.min(best, Math.hypot(x - ax - (bx - ax) * f, y - ay - (by - ay) * f));
        }
      }
      far = Math.max(far, best);
    }
  });
  ok(
    '그림이 제자리에 되살아남',
    got.every(s => s.lines.length === 1) && far < 0.13,
    `가장 먼 곳 ${(far * 10).toFixed(1)}mm, ${text.length}자`,
  );
  ok('성기게 담으면 더 짧아짐', encode({ voice: SAMPLES[2], glaze: 0, strokes, size, loose: 3 }).length < text.length);
}
// v2: 보낸 사람, 한마디, 빚은 방법이 담긴다
{
  const soft = [{ hex: INKS[1], size: TIPS[1], erase: false, soft: true, parts: [[0.1, 0.4, 0.2, 0.5, 40]] }];
  let off = 0;
  for (const voice of voices.filter(v => v.free)) {
    const mine = settleVoice({ ...voice, gentle: true }),
      text = encode({ voice: mine, glaze: 3, name: '지은', from: '한솔', word: '생일 축하해', spoken: true, strokes: soft }),
      got = decode(text);
    if (!text.startsWith('v2.') || !same(vessel(got.voice), vessel(mine))) off++;
    if (got.name !== '지은' || got.from !== '한솔' || got.word !== '생일 축하해' || !got.spoken || !got.strokes[0].soft) off++;
  }
  ok('v2에 보낸 사람, 한마디, 빚은 방법이 담기고 그릇이 똑같음', !off);
  const full = encode({ voice: SAMPLES[0], glaze: 0, name: '👩‍👩‍👧'.repeat(9), from: '한'.repeat(30), word: '😀'.repeat(60) }),
    got = decode(full);
  ok('긴 글은 잘라 담음', got && Array.from(got.word).length === 40 && Array.from(got.from).length === 12, `${full.length}자`);
  ok('담을 것이 없으면 v1 그대로', encode({ voice: SAMPLES[0], glaze: 0, name: '지은' }).startsWith('v1.'));
  let caught = 0;
  for (let i = 0; i < full.length; i++) if (decode(full.slice(0, i)) === null) caught++;
  ok('잘린 v2 주소를 알아챔', caught === full.length && decode(full.replace('v2.', 'v1.')) === null);
}
// 이미 보낸 선물은 앞으로도 같은 그릇으로 열려야 한다. 이 값이 달라지면 v1을 고치지 말고 v2를 만든다
{
  const FIXED = [
    [
      'v1.AtACUAUJ8-dNmSpMiNFhwoD967dOG7VoyYr1y1YrVKVCdMlSI0SFAfPnjx06cOLK6xNDe7v0NGys9TV9xgY-dqbW_ydPb4-nt8_X5-_3______________________pJJJJJJJJJJJJJJJJJJJJJJJAAAAAAAAAAAAAAAAAAAAAAAAJJNttttttttttuSSSSSSSSS222222223bbbbbbbbbbbbbf__________________________________________________ggAxHX8',
      412912613,
    ],
    [
      'v1.ekACkPmS5UkPGjBYoWMHkzJ9KrYNXL6DEjyZc2dPoUKNGlSpUaNCdNlyIsB44az1PZ4WftcPN1dfRwaeDXTMM4LCCWjokFgwGAAAAAAAAAAAAAAACCBAaKDZOaIScrkkkkkkkkkkkkkkkkkkkkkkkkgAAAAAAAAAAAAAAAAAAAAAAASSS222227bbbbbbbbbbbbbbbbbW222ySSRtttpJJEkkkkgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAkkkkkklJJJJJJD4H-ZjdsrOdkNKA8jcD',
      1820057730,
    ],
    [
      'v1.KqADUARIkOFCgwID98-evXjx48ePHjx48ePHjx48evnz-BAgwocOJEiQ4cKDAgQEFCxMdJS01O0NJT1VbXWFjZWdnZ2VjYV9bVVFLQzszKSMbFQ8JBQEBAQUJDxUbHkkkkkkkkkkkkkkkkkkkkkkkkyW3bbf_________7bbbbbbbbSSSSSSSSSSSSSSSSSSSSSW222222222222222222222222222222222222SSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSSCH9kvCddPEEBMQdkrCddzQQCJARDNZnxmxm8ZjrkAQQAmYRJ3F',
      1504137704,
    ],
  ];
  const sum = text => {
    const g = decode(text),
      v = vessel(g.voice),
      round = list => [...list].map(x => +x.toFixed(6));
    const strokes = g.strokes.map(s => [s.hex, s.size, s.erase, s.lines.map(l => l.map(round))]);
    let h = 0;
    for (const c of JSON.stringify([g.glaze, g.name, strokes, +v.H.toFixed(6), round(v.R), round(v.W), round(v.T)]))
      h = (h * 31 + c.codePointAt(0)) >>> 0;
    return h;
  };
  FIXED.forEach(([text, value], i) => ok(`이미 보낸 v1 주소 ${i + 1}이 같은 그릇으로 열림`, sum(text) === value));
}
console.log(failed ? `${failed}개 실패` : '모두 통과');
process.exitCode = failed ? 1 : 0;
