// 화면 안의 팔레트. 브라우저의 색 창은 뜨지 않는 곳이 있어 쓰지 않는다.
// 넓은 판: 가로는 색, 세로는 밝기. 아래 막대: 진하기
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
// 흙과 유약에서 나올 법한 색만 고르게 한다. 형광색은 이 방의 빛과 어울리지 않는다
const CALM = 0.52;
const W = 66,
  H = 18;
function hsl(h, s, l) {
  const a = s * CALM * Math.min(l, 1 - l);
  return [0, 8, 4].map(n => {
    const k = (n + h * 12) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  });
}
export function createPalette(pick) {
  const box = document.createElement('div'),
    field = document.createElement('div'),
    view = document.createElement('canvas'),
    dot = document.createElement('i'),
    depth = document.createElement('input');
  box.className = 'palette';
  field.className = 'field';
  field.tabIndex = 0;
  field.setAttribute('role', 'slider');
  field.setAttribute('aria-label', '색과 밝기. 좌우 화살표로 색, 위아래 화살표로 밝기를 바꿉니다');
  [view.width, view.height] = [W, H];
  Object.assign(depth, { type: 'range', min: 0, max: 100, value: 60 });
  depth.setAttribute('aria-label', '진하기');
  field.append(view, dot);
  box.append(field, depth);
  const c = view.getContext('2d'),
    at = { x: 0.76, y: 0.5 };
  const light = y => 0.9 - 0.8 * y;
  const color = () => hsl(at.x, depth.value / 100, light(at.y));
  function paint() {
    const d = c.createImageData(W, H);
    for (let i = 0; i < W * H; i++)
      d.data.set([...hsl((i % W) / (W - 1), depth.value / 100, light(Math.floor(i / W) / (H - 1))), 255], i * 4);
    c.putImageData(d, 0, 0);
    mark();
  }
  function mark() {
    const now = color();
    dot.style.left = `${at.x * 100}%`;
    dot.style.top = `${at.y * 100}%`;
    dot.style.background = `rgb(${now})`;
    depth.style.setProperty('--from', `rgb(${hsl(at.x, 0, light(at.y))})`);
    depth.style.setProperty('--to', `rgb(${hsl(at.x, 1, light(at.y))})`);
    field.setAttribute('aria-valuenow', Math.round(at.x * 360));
    field.setAttribute('aria-valuemax', 360);
    field.setAttribute('aria-valuetext', `색 ${Math.round(at.x * 360)}, 밝기 ${Math.round(light(at.y) * 100)}`);
  }
  const send = () => (
    mark(),
    pick(
      '#' +
        color()
          .map(v => v.toString(16).padStart(2, '0'))
          .join(''),
    )
  );
  const move = e => {
    const b = field.getBoundingClientRect();
    at.x = clamp((e.clientX - b.left) / b.width, 0, 1);
    at.y = clamp((e.clientY - b.top) / b.height, 0, 1);
    send();
  };
  let held = false;
  field.addEventListener('pointerdown', e => {
    held = true;
    field.setPointerCapture(e.pointerId);
    move(e);
  });
  field.addEventListener('pointermove', e => held && move(e));
  for (const name of ['pointerup', 'pointercancel']) field.addEventListener(name, () => (held = false));
  field.addEventListener('keydown', e => {
    const by = { ArrowLeft: [-0.02, 0], ArrowRight: [0.02, 0], ArrowUp: [0, -0.05], ArrowDown: [0, 0.05] }[e.key];
    if (!by) return;
    e.preventDefault();
    at.x = clamp(at.x + by[0], 0, 1);
    at.y = clamp(at.y + by[1], 0, 1);
    send();
  });
  depth.oninput = () => (paint(), send());
  paint();
  return { box, send };
}
