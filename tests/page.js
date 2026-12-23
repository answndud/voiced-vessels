// 화면 검사. 브라우저는 하나만 띄우고 그 안에서 여러 쪽을 함께 연다: npm run test:page
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { getPriority, setPriority, tmpdir } from 'node:os';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

// 올릴 것 그대로 검사하려면: node tools/deploy.js --dry && SITE=dist node tests/page.js gift firing
const ROOT = fileURLToPath(new URL(process.env.SITE ? `../${process.env.SITE}/` : '..', import.meta.url)),
  TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
const server = createServer(async (request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname)),
    file = join(ROOT, path.endsWith('/') ? `${path}index.html` : path);
  try {
    if (!file.startsWith(ROOT)) throw 0;
    const data = await readFile(file);
    response.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(data);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const site = `http://127.0.0.1:${server.address().port}/`;
// 가짜 마이크에 넣을 소리: 1.2초 조용하다가 목소리 비슷한 소리 1.5초, 그 뒤로 조용함
const home = await mkdtemp(join(tmpdir(), 'vessels-'));
{
  const rate = 48000,
    n = rate * 14,
    b = Buffer.alloc(44 + n * 2);
  (b.write('RIFF', 0),
    b.writeUInt32LE(36 + n * 2, 4),
    b.write('WAVEfmt ', 8),
    b.writeUInt32LE(16, 16),
    b.writeUInt16LE(1, 20),
    b.writeUInt16LE(1, 22));
  (b.writeUInt32LE(rate, 24),
    b.writeUInt32LE(rate * 2, 28),
    b.writeUInt16LE(2, 32),
    b.writeUInt16LE(16, 34),
    b.write('data', 36),
    b.writeUInt32LE(n * 2, 40));
  let turn = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate - 1.2,
      on = t > 0 && t < 1.5;
    turn += (170 * 2 ** (Math.sin(t * 4) / 4)) / rate;
    let v = 0;
    if (on) for (let k = 1; k < 7; k++) v += Math.sin(6.28318 * turn * k) / k;
    b.writeInt16LE(Math.round(v * 5000 * (0.6 + 0.4 * Math.sin(t * 9)) + ((i * 7919) % 21) - 10), 44 + i * 2);
  }
  await writeFile(join(home, 'voice.wav'), b);
}
if (getPriority() < 12) setPriority(12); // 다른 일을 하는 데 지장이 없게 뒤로 물러난다. 브라우저도 이 순위를 물려받는다
const browser = await chromium.launch({
  channel: 'chrome',
  args: [
    '--enable-gpu',
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    `--use-file-for-fake-audio-capture=${join(home, 'voice.wav')}`,
    ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []),
  ],
});

let failed = 0;
const ok = (name, value, note = '') => {
  if (!value) failed++;
  console.log(value ? '통과' : '실패', name, note);
};
async function open(query, width, height, { quiet, before, ready = true } = {}) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.setDefaultTimeout(9000);
  page.outside = [];
  page.on('request', r => !r.url().startsWith(site) && !/^(data|blob):/.test(r.url()) && page.outside.push(r.url()));
  if (!quiet) {
    page.on('pageerror', e => ok(`오류 ${e.message}`, false));
    page.on('console', m => m.type() === 'error' && ok(`콘솔 ${m.text().slice(0, 300)}`, false));
  }
  await before?.(page);
  await page.goto(`${site}?still${query}`);
  if (ready) await page.waitForSelector('canvas.ready', { timeout: 30000 });
  return page;
}
// 그릇이 화면에서 차지한 네모
const potBox = () => {
  const { camera, U } = app;
  let out = [1e9, 1e9, -1e9, -1e9];
  // 상자가 놓여 있으면 상자의 여덟 모서리
  if (app.parcel()) {
    const { half: h, tall } = app.box,
      a = app.box.group.rotation.y;
    for (const x of [-h, h])
      for (const z of [-h, h])
        for (const y of [0, tall]) {
          const p = camera.position
              .clone()
              .set(x * Math.cos(a) + z * Math.sin(a), y, z * Math.cos(a) - x * Math.sin(a))
              .project(camera),
            q = [((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight];
          out = [Math.min(out[0], q[0]), Math.min(out[1], q[1]), Math.max(out[2], q[0]), Math.max(out[3], q[1])];
        }
    return out;
  }
  for (const y of [0, U.uTop.value * 0.25, U.uTop.value * 0.5, U.uTop.value * 0.75, U.uTop.value])
    for (let a = 0; a < 24; a++) {
      const r = U.uRmax.value,
        p = camera.position
          .clone()
          .set(Math.cos(a / 3.82) * r, y, Math.sin(a / 3.82) * r)
          .project(camera),
        x = ((p.x + 1) / 2) * innerWidth,
        z = ((1 - p.y) / 2) * innerHeight;
      out[0] = Math.min(out[0], x);
      out[1] = Math.min(out[1], z);
      out[2] = Math.max(out[2], x);
      out[3] = Math.max(out[3], z);
    }
  return out;
};

const PHASE = name => `app.state().phase === '${name}'`;
const texts = () =>
  [...document.querySelectorAll('main > .shown :is(h1, p, button, a, span, .card), #sound')]
    .filter(e => !e.classList.contains('away') && e.offsetWidth && (e.textContent.trim() || e.matches('.card')))
    .map(e => {
      const r = e.getBoundingClientRect();
      return {
        name: e.textContent.trim() || '입력란',
        button: e.matches('button, a'),
        box: [r.left, r.top, r.right, r.bottom],
        color: getComputedStyle(e)
          .color.match(/[\d.]+/g)
          .map(Number),
      };
    });

async function layout(width, height) {
  const page = await open('', width, height),
    size = `${width}×${height}`;
  await page.addStyleTag({ content: '*, *::after { transition: none !important }' });
  async function look(name) {
    const pot = await page.evaluate(potBox),
      list = await page.evaluate(texts);
    const hit = list.filter(({ box: b }) => b[0] < pot[2] && b[2] > pot[0] && b[1] < pot[3] && b[3] > pot[1]).map(t => t.name),
      out = list.filter(({ box: b }) => b[0] < 0 || b[1] < 0 || b[2] > width || b[3] > height).map(t => t.name),
      tiny = list.filter(({ box: b, button }) => button && (b[2] - b[0] < 43.9 || b[3] - b[1] < 43.9)).map(t => t.name);
    if (pot[0] < 0 || pot[1] < 0 || pot[2] > width || pot[3] > height) out.push('그릇');
    // 글자 뒤의 실제 화면 색으로 대비를 잰다
    await page.evaluate("document.querySelectorAll('main > div > *').forEach(d => (d.style.visibility = 'hidden'))");
    const shot = (await page.screenshot({ type: 'png' })).toString('base64');
    await page.evaluate("document.querySelectorAll('main > div > *').forEach(d => (d.style.visibility = ''))");
    const pale = await page.evaluate(
      async ([shot, list]) => {
        const image = new Image();
        image.src = `data:image/png;base64,${shot}`;
        await image.decode();
        const c = new OffscreenCanvas(image.width, image.height).getContext('2d');
        c.drawImage(image, 0, 0);
        const light = rgb =>
          [0.2126, 0.7152, 0.0722].reduce(
            (s, w, i) => s + w * (v => (v <= 0.04 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))(rgb[i] / 255),
            0,
          );
        // 소리 단추는 글자에 밝은 번짐을 둘러 배경과 떼어 놓으므로 여기서 재지 않는다
        return list.flatMap(({ name, box: [x, y, x1, y1], color }) => {
          const d = c.getImageData(x, y, x1 - x, y1 - y).data,
            all = [];
          for (let i = 0; i < d.length; i += 28) {
            const a = light([d[i], d[i + 1], d[i + 2]]),
              b = light(color);
            all.push((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05));
          }
          const worst = all.sort((a, b) => a - b)[Math.floor(all.length * 0.02)];
          return worst < 4.5 && !name.startsWith('소리') ? [`${name} ${worst.toFixed(1)}`] : [];
        });
      },
      [shot, list],
    );
    ok(`${size} ${name}: 글자가 그릇을 가리지 않고, 화면 안이고, 44px 이상이고, 잘 읽힘`, list.length && ![...hit, ...out, ...tiny, ...pale].length, [hit, out, tiny, pale].map(l => l.join()).join(' | ')); // prettier-ignore
  }
  await page.evaluate(() => app.step(4));
  await look('시작');
  await page.click('#touch');
  await page.evaluate(() => app.step(3));
  await look('손으로 빚기');
  await page.evaluate(() => (app.become(3), app.bake(false), app.step(4), document.getElementById('fire').click(), app.step(3.2)));
  await look('유약 고르기');
  await page.evaluate(() => app.renew());
  await page.evaluate(() => app.step(4));
  for (const [i, fired] of [
    [2, false],
    [3, false],
    [3, true],
    [5, true],
  ]) {
    // prettier-ignore
    await page.evaluate(([i, fired]) => (app.become(i), app.bake(fired), app.step(6)), [i, fired]);
    await look(`${fired ? '구운 뒤' : '손질'} ${i}`);
  }
  // 가장 넓은 그릇과 가장 큰 그릇의 상자
  for (const shape of [5, 3]) {
    const text = await page.evaluate(i => (app.become(i), app.step(6), document.getElementById('give').click(), app.step(6), app.pack('열두글자이름을적어봅니', true, '보낸사람이름도길게적어', '생일 축하해. 네 목소리가 듣고 싶어서 아침부터 물레 앞에 앉아 빚었어')), shape); // prettier-ignore
    await look(`선물하기 ${shape}`);
    await page.click('#keep');
    await page.evaluate(() => app.step(6));
    await page.evaluate(text => (location.hash = text), text);
    await page.waitForFunction(PHASE('gift'));
    await page.evaluate(() => app.step(5));
    await look(`받은 상자 ${shape}`);
    await page.click('#untie');
    await page.evaluate(() => app.step(18));
    await look(`받은 그릇 ${shape}`);
    await page.evaluate(() => (history.back(), 0));
    await page.waitForFunction("app.state().phase !== 'gift' && !document.body.classList.contains('got')");
    await page.evaluate(() => (app.become(5), app.bake(true), app.step(5)));
  }
  // 가장 넓은 그릇(5)과 가장 밝은 유약에서 꾸미기 메뉴의 두 면을 본다
  await page.click('#adorn');
  await page.evaluate(() => app.step(4));
  await look('꾸미기 색');
  await page.click('.tabs button:last-child');
  await look('꾸미기 그림');
  await page.click('#brushes .mine');
  await look('팔레트');
  ok(
    `${size} 팔레트: 화면 안에 있음`,
    await page.evaluate(() => {
      const b = document.querySelector('#brushes .palette').getBoundingClientRect(),
        end = document.getElementById('adorned').getBoundingClientRect();
      return b.left >= 0 && b.right <= innerWidth && b.bottom <= end.top + 1;
    }),
  );
  ok(`${size}: 밖으로 나가는 요청 없음`, !page.outside.length, page.outside.join());
  await page.close();
}

// 가짜 마이크로 처음부터 끝까지
async function byVoice() {
  const page = await open('', 900, 600, {
    before: page =>
      page.addInitScript(() => {
        const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        window.asked = 0;
        navigator.mediaDevices.getUserMedia = async want => {
          window.asked++;
          window.want = want;
          return (window.stream = await get(want));
        };
      }),
  });
  await page.waitForTimeout(500);
  ok('누르기 전에는 마이크를 요청하지 않음', (await page.evaluate('asked')) === 0);
  await page.click('#speak');
  await page.waitForFunction(PHASE('listen'), null, { timeout: 8000 });
  const want = await page.evaluate('want.audio');
  ok('소리를 고치는 세 기능을 끄고 받음', !want.echoCancellation && !want.noiseSuppression && !want.autoGainControl);
  // 장면마다 그릇과 카메라를 적어, 갑자기 튀거나 잘못된 숫자가 없는지 본다
  await page.evaluate(() => {
    window.log = { leap: 0, broken: 0, tall: 0 };
    let was = null;
    const f = () => {
      const s = [app.now.H, app.now.floor, ...app.now.R, ...app.now.T, ...app.camera.position];
      if (!s.every(Number.isFinite) || !Number.isFinite(app.U.uRmax.value)) log.broken++;
      if (was) log.leap = Math.max(log.leap, ...s.map((v, i) => Math.abs(v - was[i])));
      log.tall = Math.max(log.tall, app.now.H);
      was = s;
      requestAnimationFrame(f);
    };
    f();
  });
  await page.waitForFunction('app.state().seconds > 0.6', null, { timeout: 8000 });
  ok('소리가 나면 안내가 사라짐', await page.evaluate("document.getElementById('hint').classList.contains('away')"));
  ok('목소리로 빚을 때도 다 빚었어요가 나옴', await page.isVisible('#finish'));
  await page.waitForFunction(PHASE('tidy'), null, { timeout: 8000 });
  ok('끝나면 마이크가 완전히 꺼짐', (await page.evaluate('stream.getTracks().map(t => t.readyState).join()')) === 'ended');
  await page.waitForFunction(PHASE('done'), null, { timeout: 8000 });
  await page.waitForTimeout(400);
  const log = await page.evaluate('log');
  ok('빚는 내내 잘못된 숫자가 없음', !log.broken, `${log.broken}`);
  ok('빚는 내내 크게 튀지 않음', log.leap < 1.2, `한 장면에 최대 ${log.leap.toFixed(2)}cm`);
  ok('흙이 솟음', log.tall > 11, `${log.tall.toFixed(1)}cm`);
  await page.click('#fire');
  await page.waitForFunction(PHASE('glaze'));
  await page.evaluate(() => app.step(3));
  ok('유약을 입히기 전에는 구울 수 없음', await page.evaluate("(document.getElementById('heat').click(), app.state().phase === 'glaze')"));
  await page.click('#bowls button:nth-child(2)');
  // 단추가 밝아진 바로 그때 눌러도 구워져야 한다. 사발은 아직 돌아가는 중이다
  const lit = await page.evaluate(() => {
    const heat = document.getElementById('heat');
    for (let i = 0; i < 300 && heat.disabled; i++) app.step(1 / 60);
    const busy = app.bowls.busy;
    heat.click();
    return busy && app.state().phase;
  });
  ok('가마에 굽기는 밝아진 순간부터 눌림', lit === 'kiln', `${lit}`);
  await page.evaluate(() => app.step(16));
  ok('가마에서 나오면 감상으로', await page.evaluate("app.state().phase === 'fired' && !app.oven.visible && app.U.heat.value === 0"));
  ok('구우면 청자', await page.evaluate('app.state().glaze === 1'));
  await page.click('#anew');
  await page.evaluate(() => app.step(6));
  const fresh = await page.evaluate("app.state().phase === 'start' && app.now.H < 7 && app.state().glaze === 0");
  // 두 번째는 조용해지기를 기다리지 않고 단추로 끝낸다
  await page.click('#speak');
  await page.waitForFunction(PHASE('listen'), null, { timeout: 8000 });
  ok('소리를 내기 전에는 다 빚었어요가 없음', await page.evaluate("document.getElementById('finish').classList.contains('away')"));
  await page.waitForFunction('app.state().seconds >= 0.4', null, { timeout: 8000 });
  await page.click('#finish');
  ok(
    '다 빚었어요를 누르면 바로 손질로 가고 마이크가 꺼짐',
    await page.evaluate("app.state().phase === 'tidy' && stream.getTracks().every(t => t.readyState === 'ended')"),
  );
  ok('새로 빚기는 처음 흙덩이로', fresh);
  ok('목소리로 빚는 동안에도 밖으로 나가는 요청 없음', !page.outside.length, page.outside.join());
  await page.close();
}

// 소리가 난 순간부터 흙이 움직일 때까지
async function delay() {
  const page = await open('', 700, 450);
  const times = await page.evaluate(async () => {
    const context = new AudioContext(),
      out = context.createMediaStreamDestination(),
      tone = context.createOscillator(),
      gain = context.createGain();
    tone.type = 'sawtooth';
    tone.frequency.value = 180;
    gain.gain.value = 0;
    tone.connect(gain).connect(out);
    tone.start();
    const list = [];
    for (let n = 0; n < 4; n++) {
      navigator.mediaDevices.getUserMedia = async () => out.stream.clone();
      app.renew();
      app.step(4);
      document.getElementById('speak').click();
      while (app.state().phase !== 'listen') await new Promise(d => setTimeout(d, 20));
      await new Promise(d => setTimeout(d, 1100));
      const rest = app.now.H,
        from = performance.now();
      gain.gain.value = 0.2;
      while (app.now.H < rest + 0.12 && performance.now() - from < 2000) await new Promise(requestAnimationFrame);
      list.push(performance.now() - from);
      gain.gain.value = 0;
    }
    return list;
  });
  const usual = times.sort((a, b) => a - b)[2];
  ok('소리가 나고 150ms 안에 흙이 솟음(가짜 마이크의 지연 포함)', usual < 150, times.map(t => t.toFixed(0)).join('·') + 'ms');
  await page.close();
}

async function byHand() {
  const refuse = page =>
    page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = async () => {
        throw new DOMException('no', 'NotAllowedError');
      };
    });
  const page = await open('', 390, 700, { before: refuse });
  await page.click('#speak');
  await page.waitForFunction(PHASE('hands'));
  ok('마이크를 거절하면 손으로 이어짐', (await page.textContent('#hint')) === '마이크 없이 손으로 빚어요');
  const why = await page.textContent('#why');
  ok('마이크가 왜 안 열렸는지 알려 줌', why.length > 8, why);
  await page.mouse.move(180, 420);
  await page.mouse.down();
  for (let i = 0; i < 40; i++) {
    await page.mouse.move(180 + i * 1.3, 420 - i * 5);
    await page.waitForTimeout(12);
  }
  await page.mouse.up();
  await page.waitForTimeout(300);
  const [tall, top] = await page.evaluate('[app.now.H, app.now.R[120]]');
  ok('끌어 올리면 솟고 오른쪽으로 가면 넓어짐', tall > 11 && top > 5.9, `키 ${tall.toFixed(1)}cm, 입구 ${top.toFixed(1)}cm`);
  await page.click('#finish');
  await page.waitForFunction(PHASE('done'), null, { timeout: 8000 });
  await page.keyboard.press('Escape');
  ok('다 빚은 뒤 Esc를 눌러도 그릇이 남음', await page.evaluate(PHASE('done')));
  // 다시 빚기를 눌러도, 새로고침해도 이어서 할 수 있다
  const line = () => page.evaluate(() => (app.step(4), [...app.now.R].map(r => r.toFixed(3)).join()));
  const shaped = await line();
  await page.click('#redo');
  await page.click('#resume');
  ok('다시 빚기를 눌러도 빚던 그릇을 이어서 할 수 있음', (await page.evaluate(PHASE('done'))) && (await line()) === shaped);
  await page.reload();
  await page.waitForSelector('canvas.ready');
  await page.click('#resume');
  ok('새로고침해도 빚던 그릇을 이어서 할 수 있음', (await line()) === shaped);
  // 키보드로 누르면 자리가 다음 화면으로 옮겨 간다
  await page.focus('#fire');
  await page.keyboard.press('Enter');
  ok(
    '단추가 사라져도 키보드의 자리를 잃지 않음',
    await page.evaluate("document.activeElement.dataset.for === 'glaze'"),
    await page.evaluate("app.state().phase + ' ' + document.activeElement.outerHTML.slice(0, 60)"),
  );
  await page.evaluate(() => app.step(3));
  await page.keyboard.press('Escape');
  ok('유약을 고르다 Esc를 누르면 한 걸음만 물러남', await page.evaluate(PHASE('done')));
  await page.click('#redo');
  // 키보드만으로
  await page.focus('#touch');
  await page.keyboard.press('Enter');
  await page.waitForFunction(PHASE('hands'));
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(900);
  await page.keyboard.down('ArrowLeft');
  await page.waitForTimeout(600);
  await page.keyboard.up('ArrowLeft');
  await page.keyboard.up('ArrowUp');
  const high = await page.evaluate('app.now.H');
  await page.keyboard.press('Enter');
  await page.waitForFunction(PHASE('done'), null, { timeout: 8000 });
  ok('키보드만으로 빚기', high > 10, `${high.toFixed(1)}cm`);
  // 끌어서 돌려 보기
  await page.waitForTimeout(300);
  const before = await page.evaluate('app.U.spin.value');
  await page.mouse.move(150, 250);
  await page.mouse.down();
  await page.mouse.move(230, 250, { steps: 8 });
  const after = await page.evaluate('app.U.spin.value');
  await page.mouse.up();
  ok('다 빚은 뒤 끌면 돎', before - after > 0.4, `${(before - after).toFixed(2)}rad`);
  await page.close();
}

// 같은 거친 손동작을 두 가지 마무리로 빚어, 끝난 뒤 모양이 얼마나 달라지는지 견준다
async function freedom() {
  const page = await open('', 700, 450);
  const change = [];
  for (const name of ['다듬어 주기', '빚은 그대로']) {
    await page.click(`#free button:text-is("${name}")`);
    await page.click('#touch');
    await page.waitForFunction(PHASE('hands'));
    await page.mouse.move(300, 330);
    await page.mouse.down();
    for (let i = 0; i < 70; i++) {
      await page.mouse.move(300 + 45 * Math.sin(i / 4), 330 - i * 3);
      await page.waitForTimeout(10);
    }
    await page.mouse.up();
    await page.waitForTimeout(700);
    const before = await page.evaluate('[...app.now.R]');
    await page.click('#finish');
    await page.waitForFunction(PHASE('done'), null, { timeout: 8000 });
    await page.evaluate(() => app.step(3));
    const after = await page.evaluate('[...app.now.R]');
    change.push(before.reduce((s, r, i) => s + Math.abs(r - after[i]), 0) / before.length);
    await page.click('#redo');
    await page.evaluate(() => app.step(4));
    ok(`${name}: 다시 빚어도 고른 것이 남음`, (await page.textContent('#free [aria-pressed=true]')) === name);
  }
  ok(
    '빚은 그대로는 모양이 남고, 다듬어 주기도 윤곽은 지킴',
    change[1] < 0.2 && change[0] < 0.6 && change[0] > change[1],
    change.map(c => `${c.toFixed(2)}cm`).join(' / '),
  );
  await page.close();
}

// 구운 그릇의 색을 바꾸고 그림을 그린다
async function adorn() {
  const page = await open('?still&fired&shape=3', 900, 600);
  const at = (h, dx = 0) =>
    page.evaluate(
      ([h, dx]) => {
        const v = app.camera.position
          .clone()
          .set(0, app.U.uTop.value * h, 0)
          .project(app.camera);
        return [((v.x + 1) / 2) * innerWidth + dx, ((1 - v.y) / 2) * innerHeight];
      },
      [h, dx],
    );
  // 화면의 한 점 둘레의 평균 색
  const seen = async ([x, y]) => {
    const shot = (await page.screenshot({ clip: { x: x - 3, y: y - 3, width: 6, height: 6 } })).toString('base64');
    return page.evaluate(async shot => {
      const image = new Image();
      image.src = `data:image/png;base64,${shot}`;
      await image.decode();
      const c = new OffscreenCanvas(1, 1).getContext('2d');
      c.drawImage(image, 0, 0, 1, 1);
      return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3);
    }, shot);
  };
  const apart = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
  const settle = () => page.evaluate(() => app.step(3)).then(() => page.waitForTimeout(150));
  const drag = async (from, to, steps = 8) => {
    await page.mouse.move(...from);
    await page.mouse.down();
    await page.mouse.move(...to, { steps });
    await page.mouse.up();
  };
  await settle();
  ok(
    '구우면 처음에는 청자',
    await page.evaluate(async () => {
      const { GLAZES } = await import('./src/glazes.js');
      return GLAZES[1].name === '청자' && app.deco.glaze === GLAZES[1];
    }),
  );
  await page.click('#adorn');
  await settle();
  const here = await at(0.3),
    celadon = await seen(here);
  await page.click('#glazes button[aria-label=진사]');
  await settle();
  const red = await seen(here);
  // 모든 색 단추가 실제로 눌리는지: 화면의 그 자리에 다른 것이 덮여 있지 않아야 한다
  const covered = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('.shown .desk button')]
        .filter(b => !b.closest('[inert]'))
        .filter(b => {
          const q = b.getBoundingClientRect();
          return !b.contains(document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2));
        })
        .map(b => b.getAttribute('aria-label') || b.textContent),
    );
  const blocked = await covered();
  await page.click('#glazes .mine');
  const field = await page.locator('#glazes .field').boundingBox();
  ok('무지개 단추를 누르면 팔레트가 화면 안에 열림', field && field.x > 0 && field.x + field.width < 900 && field.y + field.height < 600);
  await page.locator('#glazes .palette input').fill('100');
  await page.mouse.click(field.x + field.width * 0.77, field.y + field.height * 0.62);
  await settle();
  const own = await seen(here);
  // 바닥 끝은 둘레의 빛을 많이 받으므로 아주 진한 색으로 본다
  await page.evaluate(async () => (app.deco.glaze = (await import('./src/glazes.js')).glazeFrom('#6e28a0')));
  await settle();
  const foot = await seen(await at(0.035, 0).then(([x, y]) => [x, y + 4]));
  // 맨흙은 파랑이 초록보다 작다. 그림자 경계라 값이 조금씩 흔들린다
  ok('유약이 바닥 끝까지 입혀짐', foot[2] > foot[1] * 1.1, `${foot}`);
  ok('고른 유약 색이 그릇에 나타남', red[0] - red[1] > celadon[0] - celadon[1] + 25 && apart(red, celadon) > 40, `${celadon} → ${red}`);
  ok('직접 고른 색도 나타남', own[2] > own[1] * 1.25 && own[0] > own[1] * 1.1, `${own}`);
  await page.click('#glazes button[aria-label=백자]');
  await settle();
  ok(
    '다른 색을 누르면 팔레트가 닫힘',
    await page
      .locator('#glazes .field')
      .waitFor({ state: 'hidden', timeout: 2000 })
      .then(
        () => true,
        () => false,
      ),
  );
  await page.click('.tabs button:last-child');
  await page.waitForTimeout(100);
  blocked.push(...(await covered()));
  ok('색과 도구 단추가 모두 가려지지 않고 눌림', !blocked.length, blocked.join());
  // 그림 색도 팔레트에서 고른다
  await page.click('#brushes .mine');
  await page.waitForTimeout(400);
  const inks = await page.locator('#brushes .field').boundingBox();
  await page.mouse.click(inks.x + inks.width * 0.34, inks.y + inks.height * 0.5);
  const green = (await page.evaluate('app.deco.ink')).match(/\w\w/g).map(v => parseInt(v, 16) / 255);
  ok('그림 색을 팔레트에서 고름', green[1] > green[0] * 1.5 && green[1] > green[2] * 1.5, green.map(v => v.toFixed(2)).join());
  await settle();
  const white = await seen(here); // 지운 뒤와 견줄 색은 그리기 바로 전에 잰다
  await page.click('#brushes button[aria-label=먹]');
  await drag(await at(0.3, -30), await at(0.3, 30));
  await settle();
  let now;
  const drawn = await seen(here);
  ok('그릇 위를 끌면 그 자리에 그려짐', apart(drawn, white) > 60, `${white} → ${drawn}`);
  // 바깥을 끌면 그림도 함께 돈다
  const [bx, by] = await at(0.3, 0);
  await drag([bx - 190, by - 150], [bx - 50, by - 150]);
  await settle();
  const turned = await page.evaluate('app.U.spin.value');
  ok(
    '바깥을 끌면 그려지지 않고 그림이 그릇과 함께 돌아감',
    Math.abs(turned) > 0.3 && apart(await seen(here), white) < 40 && (await page.evaluate('app.paint.strokes.length')) === 1,
    `${turned.toFixed(2)}rad`,
  );
  await page.evaluate('app.U.spin.value = 0');
  await settle();
  await page.click('#rub');
  await drag(await at(0.3, -34), await at(0.3, 34));
  await settle();
  now = await seen(here);
  ok('지우개로 지워짐', apart(now, white) < 20, `${white} → ${now}`);
  await page.click('#undo');
  await settle();
  ok('되돌리면 지운 그림이 돌아옴', apart(await seen(here), drawn) < 20);
  await page.click('#clear');
  await settle();
  now = await seen(here);
  ok('비우면 모두 사라짐', apart(now, white) < 20, `${white} → ${now}`);
  // 이음매를 넘는 선: 어느 쪽에서 보아도 이어져 있다
  await page.evaluate(() => (app.U.spin.value = Math.PI / 2 - 0.35));
  await settle();
  await page.click('.tip >> nth=2');
  // 붓 소리: 소리를 켜고 긋는 동안만 난다
  ok('소리가 꺼져 있으면 그려도 조용함', !(await page.evaluate('app.sound.on || app.sound.brushing')));
  await page.click('#sound');
  await page.evaluate(() => app.sound.ready());
  await page.waitForTimeout(700);
  const [from, to] = [await at(0.12, -45), await at(0.12, 45)];
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 8 });
  const heard = await page.evaluate('app.sound.brushing');
  await page.mouse.up();
  await page.waitForTimeout(600);
  ok('그리는 동안 붓 소리가 나고 멈추면 잦아듦', heard && !(await page.evaluate('app.sound.brushing')));
  await page.click('#sound');
  await settle();
  const seam = [];
  for (const dx of [-36, -24, -12, 0, 12, 24, 36]) seam.push(await seen(await at(0.12, dx)));
  ok(
    '그릇을 편 종이의 이음매에서도 선이 끊기지 않음',
    seam.every(c => Math.max(...c) < 110),
    seam.map(c => c.join('/')).join(' '),
  );
  await page.keyboard.press('Escape');
  await settle();
  ok('Esc는 그림을 둔 채 구운 그릇으로 돌아감', await page.evaluate("app.state().phase === 'fired' && app.paint.strokes.length === 1"));
  // 사진 저장: 글자 없는 그릇 사진 한 장이 내려받아지고, 화면은 원래대로
  const size = await page.evaluate('[app.renderer.domElement.width, app.scale()].join()');
  const [saved] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.click('#photo')]);
  const bytes = await readFile(await saved.path());
  const photo = await page.evaluate(async data => {
    const image = new Image();
    image.src = `data:image/jpeg;base64,${data}`;
    await image.decode();
    const c = new OffscreenCanvas(3, 3).getContext('2d');
    c.drawImage(image, 0, 0, 3, 3);
    const d = c.getImageData(0, 0, 3, 3).data;
    return {
      w: image.width,
      h: image.height,
      spread: Math.max(...d.filter((_, i) => i % 4 < 3)) - Math.min(...d.filter((_, i) => i % 4 < 3)),
    };
  }, bytes.toString('base64'));
  ok(
    '사진 저장으로 세로 사진이 내려받아짐',
    /\.jpg$/.test(saved.suggestedFilename()) && photo.h === photo.w * 1.25 && photo.w >= 1080 && photo.spread > 40,
    `${saved.suggestedFilename()} ${photo.w}×${photo.h} ${(bytes.length / 1024) | 0}KB`,
  );
  ok('사진을 찍은 뒤 화면 크기가 그대로', (await page.evaluate('[app.renderer.domElement.width, app.scale()].join()')) === size);
  await page.click('#anew');
  await settle();
  ok('새로 빚으면 그림과 색이 처음으로 돌아감', await page.evaluate("app.paint.strokes.length === 0 && app.deco.glaze.name === '청자'"));
  await page.close();
}

// 굴곡이 급한 그릇에서도 누른 자리에만 그려진다. 보이는 겉면을 촘촘히 화면에 찍어 본 것과 견준다
async function brush() {
  const page = await open('?still&fired&shape=0', 700, 700);
  const got = await page.evaluate(async () => {
    const { vessel, CELLS } = await import('./src/shape.js');
    let hit = 0,
      wrong = 0;
    for (let seed = 1; seed <= 10; seed++) {
      let x = seed * 7919;
      const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647,
        loud = [];
      for (let i = 0, q = 0.5; i < CELLS; i++) loud.push((q = i % 5 ? q : rnd()));
      const flat = v => Array(CELLS).fill(v);
      Object.assign(app.shapes[0], vessel({ seconds: 3 + rnd() * 8, loud, pitch: flat(55), breath: flat(0.05), wobble: flat(0), marks: [], seed, free: true })); // prettier-ignore
      app.become(0);
      app.bake(true);
      app.step(6);
      const c = app.pot.mesh.contour,
        [l0, l1, l2, l3] = app.pot.mesh.lean,
        eye = app.camera.position,
        v = eye.clone(),
        seen = new Map(); // 화면 4px 칸마다 가장 가까운 겉면의 높이
      for (let i = 1; i < c.r.length; i++)
        for (let f = 0; f < 1; f += 0.25)
          for (let a = 0; a < 6.283; a += 0.012) {
            // vessel.js의 셰이더와 같은 일그러짐과 기울기
            const h = c.h[i - 1] + (c.h[i] - c.h[i - 1]) * f,
              g = Math.min(1, h / 0.3),
              r =
                (c.r[i - 1] + (c.r[i] - c.r[i - 1]) * f) *
                (1 + g * g * (3 - 2 * g) * (l0 * Math.cos(2 * a + l1) + l2 * Math.cos(3 * a + l3))),
              y = c.y[i - 1] + (c.y[i] - c.y[i - 1]) * f + h * h * (0.1 + 9 * Math.max(0, l0 - 0.007)) * Math.cos(a + l1);
            v.set(r * Math.cos(a), y, r * Math.sin(a));
            const far = v.distanceTo(eye);
            v.project(app.camera);
            const key = `${Math.floor(((v.x + 1) * innerWidth) / 8)},${Math.floor(((1 - v.y) * innerHeight) / 8)}`;
            if (!seen.has(key) || seen.get(key)[0] > far) seen.set(key, [far, c.s[i] / app.U.uLen.value]);
          }
      for (const [key, [, at]] of seen) {
        const [kx, ky] = key.split(',').map(Number);
        if ((kx * 7 + ky * 13) % 11) continue;
        // 윤곽에 걸친 칸은 앞뒤 벽이 섞이므로 뺀다
        const around = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([i, j]) => seen.get(`${kx + i},${ky + j}`)); // prettier-ignore
        if (around.some(n => !n || Math.abs(n[1] - at) > 0.05)) continue;
        const s = app.spotOn(kx * 4 + 2, ky * 4 + 2);
        hit++;
        if (!s || Math.abs(s.v - at) * app.U.uLen.value > 2.2) wrong++;
      }
    }
    return { hit, wrong };
  });
  ok('굴곡이 급한 그릇에서도 누른 자리에만 그려짐', got.hit > 500 && got.wrong < got.hit * 0.01, `${got.hit}곳 중 어긋난 곳 ${got.wrong}`);
  // 확대한 채 꾸미기를 마쳐도 단추가 남아 있고, Esc로 그림을 잃지 않는다
  await page.click('#adorn');
  await page.evaluate(() => ((app.cam.toZoom = 1.9), app.step(2)));
  await page.click('#adorned');
  await page.evaluate(() => app.step(3));
  ok('확대한 채 꾸미기를 마쳐도 단추가 보임', await page.locator('#photo').waitFor({ state: 'visible', timeout: 2000 }).then(() => true, () => false)); // prettier-ignore
  await page.keyboard.press('Escape');
  ok('구운 뒤 Esc를 눌러도 그릇이 남음', await page.evaluate(PHASE('fired')));
  await page.evaluate(() => app.step(3));
  ok('가만히 볼 때는 적게 그림', await page.evaluate('app.quiet()'));
  // 잠깐 느려져 흐려진 화면은 여유가 생기면 다시 또렷해진다
  const sizes = await page.evaluate(() => {
    const run = (ms, n) => (Array.from({ length: n }, () => app.tune(ms)), app.scale());
    return [app.scale(), run(40, 72), run(16.7, 24 * 60)];
  });
  ok(
    '느리면 해상도를 낮추고, 여유가 생기면 되돌림',
    sizes[1] < sizes[0] * 0.8 && Math.abs(sizes[2] - sizes[0]) < 0.001,
    sizes.map(v => v.toFixed(2)).join(' → '),
  );
  // 끝내기를 두 번 눌러도 탈이 없다
  await page.click('#anew');
  await page.waitForTimeout(700);
  await page.click('#touch');
  await page.keyboard.down('ArrowUp');
  await page.waitForFunction("!document.getElementById('finish').classList.contains('away')", null, { timeout: 8000 });
  await page.keyboard.up('ArrowUp');
  let broken = '';
  page.on('pageerror', e => (broken = e.message));
  await page.evaluate(() => {
    const b = document.getElementById('finish');
    b.click();
    b.click();
    app.finish();
  });
  await page.waitForFunction(PHASE('done'), null, { timeout: 8000 });
  ok('끝내기를 두 번 눌러도 오류가 없음', !broken, broken);
  await page.close();
}

// 답이 없는 허락 창, 늦게 온 허락, 조용한 사람, 탭 이동
async function waiting() {
  const page = await open('', 700, 450, {
    before: page =>
      page.addInitScript(() => {
        const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia = () =>
          new Promise(done => (window.allow = async () => done((window.stream = await get({ audio: true })))));
      }),
  });
  await page.click('#speak');
  await page.evaluate(() => app.step(9));
  const early = await page.isVisible('#instead');
  await page.evaluate(() => app.step(2));
  ok(
    '10초 동안 답이 없으면 손으로 빚기를 보여 줌',
    !early && (await page.evaluate("!document.getElementById('instead').classList.contains('away')")),
  );
  await page.click('#instead');
  await page.evaluate('allow()');
  await page.waitForTimeout(500);
  ok(
    '늦게 온 허락은 바로 끔',
    await page.evaluate("app.state().phase === 'hands' && stream.getTracks().every(t => t.readyState === 'ended')"),
  );
  await page.evaluate(() => {
    app.renew();
    const quiet = new AudioContext().createMediaStreamDestination().stream;
    window.quiet = quiet;
    navigator.mediaDevices.getUserMedia = async () => quiet;
    document.getElementById('speak').click();
  });
  await page.waitForFunction(PHASE('listen'));
  await page.evaluate(() => app.step(9));
  ok('8초 동안 조용하면 다시 권함', (await page.textContent('#hint')) === '조금 더 가까이에서 말해 보세요');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  ok(
    '다른 탭으로 가면 마이크가 꺼짐',
    await page.evaluate("quiet.getTracks().every(t => t.readyState === 'ended') && app.state().phase === 'start'"),
  );
  await page.close();
}

async function trouble() {
  const block = pattern => page => page.route(pattern, route => route.abort());
  const one = async (name, text, options) => {
    const page = await open('', 390, 700, { quiet: true, ready: false, ...options });
    await page.waitForSelector('#sorry:not([hidden]) p', { timeout: 15000 });
    ok(name, (await page.textContent('#sorry p')).includes(text));
    await page.close();
  };
  const noGL = page =>
    page.addInitScript(() => {
      const get = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...rest) {
        return /webgl/.test(kind) ? null : get.call(this, kind, ...rest);
      };
    });
  await Promise.all([
    one('핵심 파일을 못 받으면 안내', '불러오지 못했습니다', { before: block('**/vendor/three.js') }),
    one('빛 자료를 못 받으면 안내', '불러오지 못했습니다', { before: block('**/light/studio.bin') }),
    one('3D를 못 여는 기기에 안내', '3D', { before: noGL }),
  ]);
  // 90ms가 걸리는 아주 느린 기기에서도 해상도가 낮아진다
  const page = await open('', 600, 400);
  const [was, slow] = await page.evaluate(async () => {
    const { scale: currentScale, tune } = app,
      was = currentScale();
    for (let i = 0; i < 24 * 6; i++) tune(90);
    return [was, currentScale()];
  });
  ok('아주 느린 기기에서 해상도가 낮아짐', slow < was * 0.6, `${was.toFixed(2)} → ${slow.toFixed(2)}`);
  await page.close();
}

// 유약 → 가마 → 울림
async function firing(width, height) {
  const at = `${width}×${height}`,
    page = await open('&shape=0', width, height, {
      before: page =>
        page.addInitScript(() => {
          window.speakers = 0;
          const Old = window.AudioContext;
          window.AudioContext = class extends Old {
            constructor(...a) {
              super(...a);
              speakers++;
            }
          };
        }),
    });
  ok(`${at} 유약 입히기 전에는 소리 장치를 켜지 않음`, (await page.evaluate('speakers')) === 0);
  await page.click('#fire');
  const label = () => page.evaluate("[app.sound.on, document.getElementById('sound').textContent].join()");
  ok(
    `${at} 유약 입히기를 누르면 작업실 소리가 켜지고 끌 수 있음`,
    (await label()) === 'true,소리 끄기' && (await page.evaluate('speakers')) === 1,
  );
  await page.evaluate(() => app.step(3.2));
  await page.waitForTimeout(500);
  const crowd = await page.evaluate(() => {
    const box = e => e.getBoundingClientRect(),
      names = [...document.querySelectorAll('#bowls button')].map(box),
      words = [
        document.getElementById('which'),
        document.getElementById('redo2'),
        document.getElementById('heat'),
        document.getElementById('sound'),
      ].map(e => {
        const r = document.createRange();
        r.selectNodeContents(e);
        return r.getBoundingClientRect();
      }),
      hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    return {
      small: names.filter(r => r.width < 44 || r.height < 44).length,
      out: names.filter(r => r.left < -8 || r.right > innerWidth + 8 || r.bottom > innerHeight).length,
      hits: names.flatMap(n => words.filter(w => hit(n, w))).length,
    };
  });
  ok(`${at} 사발 다섯 개가 화면 안에 있고 글과 겹치지 않음`, !crowd.small && !crowd.out && !crowd.hits, JSON.stringify(crowd));
  await page.click('#bowls button:nth-child(5)');
  await page.evaluate(() => app.step(4.5));
  await page.waitForTimeout(500);
  await page.click('#bowls button:nth-child(4)');
  await page.evaluate(() => app.step(4.5));
  ok(`${at} 유약을 다시 고를 수 있음`, await page.evaluate("app.deco.glaze.name === '흑유' && app.U.coat.value.x === 1"));
  await page.click('#heat');
  // 녹음을 받아 실제로 틀기까지 기다린다
  await page.evaluate(() => app.step(3.5));
  const burns = await page
    .waitForFunction(() => (app.step(0.02), app.sound.burning), null, { timeout: 5000, polling: 60 })
    .then(() => true)
    .catch(() => false);
  ok(`${at} 가마에서 장작 타는 소리가 남`, burns);
  const run = await page.evaluate(() => {
    let was = null,
      leap = 0,
      bad = 0,
      hottest = 0;
    for (let i = 0; i < 16 * 30; i++) {
      app.step(1 / 30);
      const s = [...app.camera.position, app.U.uBell.value > 90 ? 78 : app.U.uBell.value, app.now.H];
      if (!s.every(Number.isFinite)) bad++;
      if (was) leap = Math.max(leap, ...s.map((v, k) => Math.abs(v - was[k])));
      hottest = Math.max(hottest, app.U.heat.value);
      was = s;
    }
    return { leap, bad, hottest };
  });
  ok(`${at} 가마가 오가는 동안 갑자기 튀지 않음`, run.leap < 3.4 && !run.bad && run.hottest > 0.95, JSON.stringify(run));
  // 아래와 위를 치면 서로 다른 음, 세로로 끌면 훑기, 가로로 끌면 돌리기
  await page.waitForTimeout(900);
  const [x, low, high] = await page.evaluate(() => {
    const p = y => {
      const v = app.camera.position.clone().set(0, y, 0).project(app.camera);
      return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
    };
    return [p(5)[0], p(app.now.H * 0.2)[1], p(app.now.H * 0.75)[1]];
  });
  await page.mouse.click(x, low);
  const one = await page.evaluate('app.ring.last');
  await page.mouse.click(x, high);
  const two = await page.evaluate('app.ring.last');
  ok(`${at} 치면 울리고 높이마다 음이 다름`, one?.fired && two?.h > one.h + 0.2 && one.midi !== two.midi, JSON.stringify([one, two]));
  const spin = await page.evaluate('app.U.spin.value'),
    pitch = await page.evaluate('app.cam.toPitch');
  await page.mouse.move(x, high);
  await page.mouse.down();
  for (let i = 1; i <= 20; i++) await page.mouse.move(x, high + ((low - high) * i) / 20, { steps: 1 });
  const rubbed = await page.evaluate('({ ...app.ring.last, spin: app.U.spin.value, pitch: app.cam.toPitch })');
  await page.mouse.up();
  ok(`${at} 세로로 끌면 훑고 그릇은 돌지 않음`, rubbed.h < two.h - 0.2 && Math.abs(rubbed.spin - spin) < 0.05 && rubbed.pitch === pitch);
  const from = await page.evaluate('app.U.spin.value');
  await page.mouse.move(x, high);
  await page.mouse.down();
  await page.mouse.move(x + 60, high + 4, { steps: 6 });
  await page.mouse.up();
  ok(`${at} 가로로 끌면 돎`, Math.abs((await page.evaluate('app.U.spin.value')) - from) > 0.1);
  await page.click('#sound');
  await page.evaluate(() => app.step(1));
  ok(`${at} 소리 끄기`, (await label()) === 'false,소리 켜기' && !(await page.evaluate('app.sound.burning')));
  // 건너뛰기
  await page.click('#anew');
  await page.evaluate(() => {
    app.step(6);
    app.become(1);
    document.getElementById('fire').click();
    app.step(3.2);
    app.dip(0);
    app.step(4.5);
    document.getElementById('heat').click();
    app.step(2.4);
    document.getElementById('skip').click();
    app.step(6);
  });
  ok(`${at} 가마를 건너뛸 수 있음`, await page.evaluate(PHASE('fired')));
  ok(`${at} 한 번 끄면 다시 구워도 조용함`, (await label()) === 'false,소리 켜기');
  ok(`${at} 밖으로 나가는 요청 없음`, !page.outside.length, page.outside.join());
  await page.close();
}

const guard = f => f.catch(e => ok(e.message.split('\n')[0], false));
// 창 크기가 어떻든 유약을 고를 때 사발과 글이 겹치지 않는다. 겹치면 다른 단추가 눌린다
async function places() {
  const page = await open('&shape=2', 1440, 900),
    bad = [];
  await page.evaluate(() => Object.defineProperty(document, 'hidden', { get: () => true }));
  for (const [width, height] of [
    [1440, 900],
    [1280, 600],
    [2560, 1300],
    [1000, 800],
    [900, 820],
    [768, 1024],
    [600, 900],
    [430, 932],
    [390, 664],
    [375, 667],
    [320, 568],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(80);
    for (const shape of [0, 2, 3]) {
      const hits = await page.evaluate(shape => {
        app.renew();
        app.step(2);
        app.become(shape);
        app.step(3);
        document.getElementById('fire').click();
        for (let i = 0; i < 24; i++) app.step(0.25);
        const words = e => {
            const r = document.createRange();
            r.selectNodeContents(e);
            return r.getBoundingClientRect();
          },
          hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom,
          names = [...document.querySelectorAll('#bowls button')],
          text = [
            words(document.getElementById('which')),
            ...['redo2', 'heat', 'sound'].map(id => document.getElementById(id).getBoundingClientRect()),
          ];
        return (
          names.filter(b => text.some(t => hit(t, b.getBoundingClientRect()))).length +
          names.filter(b => ((r = words(b)) => r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight)()).length +
          names.filter((a, i) => names.slice(i + 1).some(b => hit(words(a), words(b)))).length +
          (text[0].top < 0 ? 1 : 0)
        );
      }, shape);
      if (hits) bad.push(`${width}×${height} 그릇 ${shape}`);
    }
  }
  ok('어떤 창 크기에서도 유약 사발과 단추가 겹치지 않음', !bad.length, bad.join());
  await page.close();
}

// 선물: 보낸 그릇과 받은 그릇이 같은지, 주소만으로 되살아나는지
async function gift() {
  const maker = await open('&fired&shape=3', 900, 600, {
    before: async page => {
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    },
  });
  const calm = 'app.step(4); app.U.spin.value = 0; app.cam.toX = app.cam.toY = 0; app.step(5); app.U.time.value = 40; app.step(1 / 60)',
    face = async page => {
      await page.evaluate(calm);
      await page.waitForTimeout(250);
      return (await page.screenshot({ clip: { x: 200, y: 60, width: 360, height: 460 } })).toString('base64');
    };
  const bright = { content: 'canvas { transition: none !important; opacity: 1 !important }' }; // 서서히 밝아지는 도중에 찍지 않게
  await maker.addStyleTag(bright);
  await maker.click('#adorn');
  await maker.click('.tabs button:last-child');
  await maker.evaluate(() => app.step(4));
  const [l, t, r, b] = await maker.evaluate(potBox),
    at = (x, y) => [l + (r - l) * x, t + (b - t) * y];
  await maker.mouse.move(...at(0.35, 0.5));
  await maker.mouse.down();
  await maker.mouse.move(...at(0.5, 0.7), { steps: 8 });
  await maker.mouse.move(...at(0.65, 0.5), { steps: 8 });
  await maker.mouse.up();
  const drawn = await maker.evaluate(() => app.paint.strokes.length);
  await maker.click('#adorned');
  const home = await maker.evaluate(() => location.hash);
  ok('다 꾸민 그릇이 주소에 담김', drawn === 1 && /^#v2\./.test(home), `${home.length}자`);
  const made = await face(maker);

  await maker.click('#give');
  await maker.evaluate(() => app.step(5));
  await maker.fill('#name', '<b>한솔</b>&"긴이름');
  await maker.fill('#from', '지은');
  await maker.fill('#word', '<i>생일</i> 축하해');
  await maker.click('#send');
  await maker.waitForFunction("document.getElementById('send').textContent === '주소를 복사했어요'");
  const link = await maker.evaluate(() => navigator.clipboard.readText());
  ok('링크 보내기는 주소를 복사함', link.startsWith(`${site}gift/#v2.`) && link.length < 2000, `${link.length}자`);
  await maker.click('#keep');
  await maker.evaluate(() => app.step(6));
  ok('돌아가면 상자가 사라지고 그릇이 남음', await maker.evaluate(() => !app.parcel() && !app.box.group.visible && app.state().phase === 'fired')); // prettier-ignore

  const door = await browser.newPage({ viewport: { width: 700, height: 450 } });
  await door.goto(link);
  await door.waitForFunction("location.pathname === '/' && window.app?.state().phase === 'gift'", null, { timeout: 15000 });
  ok('선물 주소로 들어오면 작업실에서 상자가 열림', true);
  await door.close();
  const taker = await open(`#${link.split('#')[1]}`, 900, 600);
  await taker.addStyleTag(bright);
  const first = await taker.evaluate(() => ({ ...app.state(), sound: app.sound.on, whom: document.getElementById('whom').textContent, tags: document.querySelectorAll('#whom *').length })); // prettier-ignore
  ok('받은 주소는 묶인 상자로 열리고 조용함', first.phase === 'gift' && !first.sound, first.phase);
  ok('이름은 글자로만 들어가고 열두 자까지', first.tags === 0 && first.whom.startsWith('<b>한솔') && Array.from(first.whom).length <= 14, first.whom); // prettier-ignore
  ok('누가 보냈는지 보임', (await taker.textContent('#by')) === '지은 드림');
  await taker.click('#untie');
  await taker.evaluate(() => { for (let i = 0; i < 1200 && app.state().phase !== 'fired'; i++) app.step(1 / 60); }); // prettier-ignore
  const shown = () => taker.evaluate(() => [...document.querySelectorAll('main > .shown button')].filter(b => b.offsetWidth && getComputedStyle(b).visibility === 'visible').map(b => b.textContent).join()); // prettier-ignore
  await taker.waitForTimeout(700);
  const before = await shown(),
    line = await taker.evaluate(() => document.getElementById('knock').textContent);
  const said = await taker.evaluate(() => [document.getElementById('said').textContent, document.querySelectorAll('#said *').length, document.getElementById('how').textContent].join('|')); // prettier-ignore
  ok('한마디가 글자로만 보임', said.startsWith('<i>생일</i> 축하해|0|'), said);
  ok('다 열리면 먼저 톡 쳐 보라는 말뿐', before === '' && line === '톡 쳐 보세요', `${before} / ${line}`);
  const same = await taker.evaluate(
    ({ H, R, W }) => app.now.H === H && R.every((r, i) => r === app.now.R[i]) && W.every((w, i) => w === app.now.W[i]),
    await maker.evaluate(() => ({ H: app.now.H, R: [...app.now.R], W: [...app.now.W] })),
  );
  ok('보낸 그릇과 받은 그릇의 모양 값이 똑같음', same);
  const took = await face(taker);
  if (process.env.KEEP)
    for (const [n, p] of Object.entries({ made, took })) await writeFile(join(process.env.KEEP, `${n}.png`), Buffer.from(p, 'base64'));
  const apart = await taker.evaluate(
    async pair => {
      const [a, b] = await Promise.all(
        pair.map(async shot => {
          const image = new Image();
          image.src = `data:image/png;base64,${shot}`;
          await image.decode();
          const c = new OffscreenCanvas(image.width, image.height).getContext('2d');
          c.drawImage(image, 0, 0);
          return c.getImageData(0, 0, image.width, image.height).data;
        }),
      );
      let sum = 0;
      for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
      return sum / a.length;
    },
    [made, took],
  );
  ok('보낸 그림과 받은 그림이 화면에서도 같음', apart < 1.2, `평균 차이 ${apart.toFixed(2)}/255`);
  await taker.evaluate(() => app.step(4));
  await taker.waitForTimeout(1000);
  ok('치지 않고 있어도 나도 빚기가 나타남', (await shown()) === '사진 저장,나도 빚기', await shown());
  await taker.click('#anew');
  ok('나도 빚기는 처음부터, 주소도 비움', await taker.evaluate(() => app.state().phase === 'start' && !location.hash));
  await taker.goBack();
  await taker.waitForFunction(PHASE('gift'));
  ok('뒤로 가면 받은 상자가 다시 있음', true);
  await taker.evaluate(() => (location.hash = 'v1.abcd'));
  await taker.waitForFunction(PHASE('broken'));
  await taker.click('#afresh');
  ok('깨진 주소는 알려 주고 새로 빚게 함', await taker.evaluate(PHASE('start')));

  // 그림을 빽빽하게 그리면
  const busy = await maker.evaluate(() => {
    const strokes = Array.from({ length: 60 }, (_, n) => ({ hex: '#23408e', size: 0.24, erase: false, lines: [Array.from({ length: 40 }, (_, i) => [0.1 + n * 0.01 + Math.sin(i * 1.7 + n) * 0.05, 0.3 + i * 0.01])] })); // prettier-ignore
    const own = app.pack();
    app.paint.load(strokes, app.pot.mesh.contour);
    document.getElementById('give').click();
    app.step(5);
    const shown = !document.getElementById('plainly').hidden && document.getElementById('note').textContent;
    return { shown, own };
  });
  await maker.setViewportSize({ width: 375, height: 667 });
  await maker.evaluate(() => app.step(4));
  await maker.waitForTimeout(1200);
  if (process.env.KEEP) await maker.screenshot({ path: join(process.env.KEEP, 'busy.png') });
  await maker.click('#plainly');
  await maker.waitForFunction("document.getElementById('plainly').textContent === '주소를 복사했어요'");
  const light = await maker.evaluate(() => navigator.clipboard.readText());
  ok('그림이 너무 많으면 미리 알리고, 그림 빼고 보낼 수 있음', busy.shown && light.length < 420, `${light.length}자`);
  await maker.click('#keep');

  await maker.click('#anew');
  await maker.waitForFunction(PHASE('start'));
  await maker.goBack();
  await maker.waitForFunction(PHASE('fired'));
  ok('새로 빚은 뒤에도 뒤로 가면 내 그릇이 그림째 돌아옴', await maker.evaluate(() => app.paint.strokes.length === 1 && !app.parcel())); // prettier-ignore
  await maker.reload();
  await maker.waitForSelector('canvas.ready');
  ok('새로고침해도 내 그릇이 상자 없이 그대로', await maker.evaluate(`${PHASE('fired')} && app.paint.strokes.length === 1`));
  ok('선물하는 동안 밖으로 나간 요청이 없음', !maker.outside.length && !taker.outside.length);
  await maker.close();
  await taker.close();
}

// 빚은 흙의 색과 모양은 유약을 고르는 동안 그대로여야 한다
async function kept() {
  const page = await open('&shape=2', 900, 600);
  const look = () => ({ wet: app.U.wet.value, line: [...app.pot.mesh.contour.r].map(r => r.toFixed(3)).join() });
  await page.evaluate(() => app.step(6));
  const before = await page.evaluate(look);
  await page.click('#fire');
  await page.evaluate(() => app.step(8));
  const after = await page.evaluate(look);
  ok('유약 단계로 넘어가도 흙의 색과 모양이 그대로', before.wet === 1 && after.wet === 1 && before.line === after.line, `젖은 정도 ${before.wet} → ${after.wet}`); // prettier-ignore
  await page.close();
}

// 한 번 고친 결함이 되살아나지 않는지
async function mended() {
  const run = (page, sec) => page.evaluate(n => { for (let i = 0; i < n * 60; i++) app.step(1 / 60); }, sec); // prettier-ignore
  let page = await open('&fired&shape=2', 900, 700);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await run(page, 1);
  await page.evaluate(() => document.getElementById('after').classList.remove('away'));
  await page.click('#give');
  await run(page, 2);
  await page.click('#send');
  await page.waitForFunction("document.getElementById('send').textContent.includes('복사')");
  await page.click('#send');
  await page.waitForTimeout(2900);
  ok('거푸 복사해도 단추의 글이 돌아옴', (await page.textContent('#send')) === '링크 보내기', await page.textContent('#send'));
  await page.click('#keep');
  await run(page, 0.3);
  await page.click('#give');
  ok('상자가 물러나는 동안에도 선물하기가 눌림', await page.evaluate(PHASE('send')));
  await run(page, 6);
  ok('다시 닫은 상자가 그대로 닫혀 있음', await page.evaluate('app.parcel()?.at === 0'));
  await page.close();

  page = await open('&shape=2', 900, 700);
  await page.click('#fire');
  await run(page, 2);
  await page.evaluate(() => app.dip(4));
  await run(page, 5);
  await page.click('#heat');
  await run(page, 11.6);
  const state = await page.evaluate(() => {
    const before = app.state().phase + !!app.kiln();
    document.getElementById('anew').click();
    return [before, app.state().phase, app.kiln()];
  });
  ok('그릇이 식는 동안에도 새로 빚기가 눌림', state.join() === 'firedtrue,start,', state.join());
  await page.close();

  page = await open('&fired&shape=2', 900, 700);
  await run(page, 1);
  const drawn = await page.evaluate(() => {
    app.paint.begin('#1a1a1a', 0.3, false);
    for (let x = 400; x < 500; x += 5) app.paint.move(app.spotOn(x, 350));
    app.paint.end();
    app.renew();
    for (let i = 0; i < 12; i++) app.step(1 / 60);
    document.getElementById('touch').click();
    return app.paint.strokes.length;
  });
  await run(page, 3);
  ok('앞 그릇의 그림이 새 그릇에 따라오지 않음', drawn === 1 && (await page.evaluate('app.paint.strokes.length')) === 0);
  await page.keyboard.down('ArrowUp');
  await run(page, 0.5);
  const grown = await page.evaluate(() => (dispatchEvent(new Event('blur')), app.state().seconds));
  await run(page, 1.5);
  const later = await page.evaluate('app.state().seconds');
  ok('키를 누른 채 창을 떠나면 흙이 멈춤', later - grown < 0.2, `${grown.toFixed(2)}초 → ${later.toFixed(2)}초`);
  await page.close();

  // 보고 있지 않은 창은 절반만 그린다
  page = await open('&shape=2', 500, 400);
  const pace = away =>
    page.evaluate(async off => {
      document.hasFocus = () => !off;
      dispatchEvent(new Event('pointermove'));
      let n = 0,
        was = 0;
      for (const end = performance.now() + 1500; performance.now() < end; await new Promise(requestAnimationFrame)) {
        if (app.U.time.value !== was) n++;
        was = app.U.time.value;
      }
      return n / 1.5;
    }, away);
  const here = await pace(false),
    gone = await pace(true);
  ok('다른 창을 쓰는 동안에는 덜 그림', gone < 34 && gone < here * 0.75, `초당 ${here.toFixed(0)}장 → ${gone.toFixed(0)}장`);
  await page.close();
}

// 이름을 적으면 그것만: node tests/page.js firing layout
const only = process.argv.slice(2),
  group = async list => {
    // 한 번에 한 쪽만 열어 CPU를 몰아 쓰지 않는다
    for (const [f, ...size] of list) if (!only.length || only.includes(f.name)) await guard(f(...size));
  };
await group([[layout, 1440, 900], [layout, 390, 844], [layout, 375, 667], [layout, 844, 390]]); // prettier-ignore
await group([[byVoice], [byHand]]);
await group([[firing, 1440, 900], [firing, 390, 844], [firing, 375, 667]]); // prettier-ignore
await group([[waiting], [trouble], [freedom]]);
await group([[places], [kept], [mended]]);
await group([[adorn], [brush], [gift]]);
await group([[delay]]); // 시간을 재는 것은 혼자
await browser.close();
server.close();
await rm(home, { recursive: true });
console.log(failed ? `${failed}개 실패` : '모두 통과');
process.exit(failed ? 1 : 0);
