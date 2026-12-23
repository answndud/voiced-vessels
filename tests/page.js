// 화면 검사. 브라우저는 하나만 띄우고 그 안에서 여러 쪽을 함께 연다: npm run test:page
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const ROOT = fileURLToPath(new URL('..', import.meta.url)),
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
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-gpu', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])],
});

let failed = 0;
const ok = (name, value, note = '') => {
  if (!value) failed++;
  console.log(value ? '통과' : '실패', name, note);
};
async function open(query, width, height, { quiet, before, ready = true } = {}) {
  const page = await browser.newPage({ viewport: { width, height } });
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
  const { camera, U } = app,
    out = [1e9, 1e9, -1e9, -1e9];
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

async function layout(width, height) {
  const page = await open('&fired', width, height),
    size = `${width}×${height}`;
  const over = [],
    outside = [];
  for (let i = 0; i < 6; i++) {
    await page.evaluate(i => {
      app.choose(i);
      app.step(5); // 5초를 한 번에. 안에서는 잘게 나눠 계산하고 마지막 장면만 그린다
    }, i);
    const pot = await page.evaluate(potBox);
    const boxes = await page.$$eval('h1, main button', list =>
      list.map(e => e.getBoundingClientRect()).map(r => [r.left, r.top, r.right, r.bottom]),
    );
    if (boxes.some(b => b[0] < pot[2] && b[2] > pot[0] && b[1] < pot[3] && b[3] > pot[1])) over.push(i);
    if (pot[0] < 0 || pot[1] < 0 || pot[2] > width || pot[3] > height || boxes.some(b => b[0] < 0 || b[2] > width || b[3] > height))
      outside.push(i);
  }
  ok(`${size}: 글자와 단추가 어느 그릇도 가리지 않음`, !over.length, over.join());
  ok(`${size}: 그릇과 단추가 모두 화면 안`, !outside.length, outside.join());
  ok(`${size}: 누르는 곳이 44px 이상`, await page.$$eval('main button', l => l.every(b => b.offsetHeight >= 44 && b.offsetWidth >= 44)));
  // 글자 뒤의 실제 화면 색으로 대비를 잰다
  const places = await page.$$eval('h1, #state button', list =>
    list.map(e => {
      const r = e.getBoundingClientRect(),
        s = getComputedStyle(e);
      return {
        name: e.textContent.trim(),
        box: { x: r.x, y: r.y, width: r.width, height: r.height },
        color: s.color.match(/[\d.]+/g).map(Number),
        opacity: +s.opacity,
      };
    }),
  );
  await page.addStyleTag({ content: 'main > * { visibility: hidden }' });
  const shot = (await page.screenshot({ type: 'png' })).toString('base64');
  const worst = await page.evaluate(
    async ([shot, places]) => {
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
      return places.map(({ name, box, color, opacity }) => {
        const d = c.getImageData(box.x, box.y, box.width, box.height).data,
          all = [];
        for (let i = 0; i < d.length; i += 4 * 7) {
          const back = [d[i], d[i + 1], d[i + 2]],
            a = light(back),
            b = light(color.map((v, k) => v * opacity + back[k] * (1 - opacity)));
          all.push((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05));
        }
        return [name, all.sort((x, y) => x - y)[Math.floor(all.length * 0.02)]];
      });
    },
    [shot, places],
  );
  for (const [name, value] of worst) ok(`${size}: '${name}' 글자 대비 4.5 이상`, value >= 4.5, value.toFixed(1));
  ok(`${size}: 밖으로 나가는 요청 없음`, !page.outside.length, page.outside.join());
  await page.close();
}

async function motion() {
  const page = await open('&shape=0', 900, 600);
  const jump = await page.evaluate(() => {
    const at = () => [app.now.H, ...app.now.R, app.camera.position.x, app.camera.position.y, app.camera.position.z];
    let was = at(),
      most = 0;
    for (const i of [3, 2, 5, 1])
      for (let k = 0; k < (i === 5 ? 20 : 150); k++) {
        // 5번은 다 바뀌기 전에 끼어든다
        if (!k) app.choose(i);
        app.step(1 / 60);
        const now = at();
        now.forEach((v, j) => (most = Math.max(most, Math.abs(v - was[j]))));
        was = now;
      }
    return most;
  });
  ok('모양과 카메라가 한 장면에 크게 튀지 않음', jump < 0.9, `가장 큰 움직임 ${jump.toFixed(2)}cm`);
  const end = await page.evaluate(() => {
    app.step(7);
    return Math.max(...app.now.R.map((r, i) => Math.abs(r - app.shapes[1].R[i])));
  });
  ok('끝나면 고른 모양에 정확히 멈춤', end < 0.01);

  await page.evaluate(() => app.bake(true));
  await page.evaluate(() => void app.step(5));
  ok('굽기가 끝나면 청자', await page.evaluate('app.state().glaze === 1'));
  const held = await page.evaluate(() => {
    let least = 1;
    for (let k = 0; k < 60; k++) (app.step(1 / 60), (least = Math.min(least, app.state().glaze)));
    return least;
  });
  ok('다 구워진 뒤에는 색이 흔들리지 않음', held === 1);
  const spin = () => page.evaluate('app.U.spin.value');
  const before = await spin();
  await page.mouse.move(380, 300);
  await page.mouse.down();
  await page.mouse.move(460, 300, { steps: 8 });
  await page.mouse.up();
  const after = await spin();
  ok('끌면 그릇이 따라 돎', before - after > 0.5, `${(before - after).toFixed(2)}rad`);
  await page.mouse.move(380, 300);
  await page.mouse.wheel(0, -900);
  await page.waitForTimeout(700);
  ok('가까이 가면 글자가 비킴', await page.evaluate("document.body.classList.contains('close')"));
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
    one('핵심 파일을 못 받으면 안내', '불러오지 못했습니다', { before: block('**/vendor/three.core.js') }),
    one('빛 자료를 못 받으면 안내', '불러오지 못했습니다', { before: block('**/light/studio.bin') }),
    one('3D를 못 여는 기기에 안내', '3D', { before: noGL }),
  ]);
  // 90ms가 걸리는 아주 느린 기기에서도 해상도가 낮아진다
  const page = await open('', 600, 400);
  const [was, slow] = await page.evaluate(async () => {
    const { currentScale, tune } = await import('./src/stage.js'),
      was = currentScale();
    for (let i = 0; i < 24 * 6; i++) tune(90);
    return [was, currentScale()];
  });
  ok('아주 느린 기기에서 해상도가 낮아짐', slow < was * 0.6, `${was.toFixed(2)} → ${slow.toFixed(2)}`);
  await page.close();
}

const guard = f => f.catch(e => ok(e.message.split('\n')[0], false));
await Promise.all([guard(layout(1440, 900)), guard(layout(390, 844)), guard(layout(375, 667))]);
await Promise.all([guard(motion()), guard(trouble())]);
await browser.close();
server.close();
console.log(failed ? `${failed}개 실패` : '모두 통과');
process.exit(failed ? 1 : 0);
