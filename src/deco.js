// 꾸미기 메뉴: 유약의 색, 그림의 색, 붓과 지우개. 고른 것을 deco에 담아 돌려준다.
import { INKS, TIPS } from './code.js';
import { GLAZES, glazeFrom } from './glazes.js';
import { createPalette } from './palette.js';

export const press = (list, on) => list.forEach(b => b.setAttribute('aria-pressed', b === on));
// 색 사발 한 줄. 맨 끝은 아무 색이나 고르는 자리
function wells(box, colors, pick, first = 0) {
  const all = colors.map(([name, color, value = color]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-label', name);
    b.innerHTML = '<i></i>';
    b.style.setProperty('--c', color);
    b.onclick = () => (press(all, b), pick(value));
    box.append(b);
    return b;
  });
  const mine = document.createElement('button'),
    side = box.parentElement;
  mine.type = 'button';
  mine.className = 'mine';
  mine.innerHTML = '<i></i>';
  mine.setAttribute('aria-label', '직접 고르기');
  const palette = createPalette(hex => {
    mine.style.setProperty('--c', hex);
    mine.classList.add('set');
    press(all, mine);
    pick(hex);
  });
  const open = on => {
    side.classList.toggle('picking', on);
    palette.box.inert = !on;
    const tools = side.querySelector('.rest');
    if (tools) tools.inert = on;
    mine.setAttribute('aria-expanded', on);
  };
  side.shut = () => open(false);
  mine.onclick = () => {
    const on = !side.classList.contains('picking');
    open(on);
    if (on) palette.send();
  };
  for (const b of all) b.addEventListener('click', () => open(false));
  open(false);
  box.append(mine);
  box.after(palette.box);
  all.push(mine);
  all[first].onclick();
  // 인자가 없으면 처음 색, 번호면 그 색, '#…'이면 표에 없는 색
  return (i = first) => (typeof i === 'string' ? (press(all, null), pick(i)) : all[i].onclick());
}

export function createDeco(paint) {
  const deco = { drawing: false, ink: INKS[0], size: TIPS[1], rub: false, glaze: null };
  const plain = wells(document.querySelector('#glazes .wells'), [...GLAZES.map(g => [g.name, g.chip, g]), ['청화', '#2a4a96']], v => (deco.glaze = v.name ? v : glazeFrom(v)), 1); // prettier-ignore
  const tips = [...document.querySelectorAll('.tip')],
    rub = document.getElementById('rub');
  const rubbing = on => {
    deco.rub = on;
    rub.setAttribute('aria-pressed', on);
  };
  wells(
    document.querySelector('#brushes .wells'),
    ['먹', '청화', '진사', '녹', '노랑', '흰색'].map((name, i) => [name, INKS[i]]),
    v => {
      deco.ink = v;
      rubbing(false);
    },
  );
  tips.forEach((b, i) => (b.onclick = () => (press(tips, b), (deco.size = TIPS[i]))));
  rub.onclick = () => rubbing(!deco.rub);
  document.getElementById('undo').onclick = () => paint.undo();
  document.getElementById('clear').onclick = () => (paint.clear(), rubbing(false));
  const tabs = [...document.querySelectorAll('.tabs button')];
  tabs.forEach((b, i) => {
    b.onclick = () => {
      press(tabs, b);
      deco.drawing = i === 1;
      ['glazes', 'brushes'].forEach((id, k) => {
        const box = document.getElementById(id);
        box.classList.toggle('away', i !== k);
        box.inert = i !== k;
      });
      document.body.classList.toggle('drawing', deco.drawing);
    };
  });
  return { deco, plain };
}
