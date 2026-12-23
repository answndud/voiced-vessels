// 손과 키보드로 빚기. 목소리와 같은 모양의 값(폭, 거침, 물결)을 쌓고, 끝나면 같은 자료 구조로 돌려준다.
import { cellsOf, HOP, seedOf } from './listen.js';
import { CELLS, FREE, GROOVE, keepWidths, LONGEST, LUMP, secondsFor, tallAt, voiceFromWidths } from './shape.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const FULL = LONGEST / HOP;

export function createHands(free = false) {
  const [least, most] = free ? [FREE.min, FREE.max] : [0.5, 1.6];
  const laid = [],
    held = { up: 0, side: 0 };
  let owed = 0, // 아직 올리지 않은 높이(cm)
    top = LUMP, // 지금까지 올린 높이
    want = 1, // 바라는 폭
    width = 1,
    shake = 0,
    grip = 0.3,
    last = null;
  const turns = [];
  return {
    free,
    laid,
    held,
    get seconds() {
      return Math.min(LONGEST, laid.length * HOP);
    },
    down(x, y) {
      last = { x, y, way: 0, from: x };
    },
    // x, y: 화면이 아니라 그릇 자리에서 잰 cm, t: 초
    move(x, y, t) {
      if (!last) return;
      const dx = x - last.x,
        way = Math.sign(dx);
      owed = clamp(owed + Math.max(0, last.y - y) * 0.95, 0, 5);
      want = clamp(want + dx / (free ? 5.7 : 8), least, most);
      // 빠르게 떨면 물결이 생긴다: 방향이 바뀐 때와 그 폭을 본다
      if (way && way !== last.way) {
        if (Math.abs(x - last.from) > 0.25) turns.push(t);
        last.from = x;
        last.way = way;
      }
      last.x = x;
      last.y = y;
    },
    up() {
      last = null;
      owed = Math.min(owed, 0.8); // 손을 떼면 거의 바로 멈춘다
    },
    step(dt, t) {
      if (held.up) owed = Math.min(1.5, owed + dt * 4.2);
      if (held.side) want = clamp(want + held.side * dt * 0.75, least, most);
      while (turns.length && turns[0] < t - 0.6) turns.shift();
      shake += ((turns.length >= 4 ? 1 : 0) - shake) * (1 - Math.exp(-dt * 7));
      const now = Math.min(owed, owed * (1 - Math.exp(-dt * 14)) + dt * 0.6);
      owed -= now;
      top = Math.min(tallAt(LONGEST), top + now);
      const until = Math.round(tallAt.back(top) / HOP),
        many = Math.min(FULL, until) - laid.length,
        k = 1 - Math.exp(-dt * (free ? 24 : 11));
      // 손이 바쁠수록 홈이 깊다
      grip +=
        (clamp(0.3 + Math.abs(want - width) * 2.2 + shake * 0.4 + 0.16 * Math.sin(laid.length * 0.55), 0, 1) - grip) *
        (1 - Math.exp(-dt * 18));
      width += (want - width) * k;
      for (let i = 0; i < many; i++) laid.push([width, 0, shake, grip]);
      // 손이 닿아 있는 맨 위는 올리지 않아도 넓어지고 좁아진다
      for (let i = laid.length - 1, n = 0, reach = Math.max(6, laid.length * 0.16); i >= 0 && n < reach; i--, n++)
        laid[i][0] += (width - laid[i][0]) * k * (1 - n / reach) * 0.6;
    },
    voice() {
      const widths = cellsOf(laid, 0);
      let out = {
        seconds: secondsFor(this.seconds),
        ...voiceFromWidths(widths),
        breath: Array(CELLS).fill(0.05),
        wobble: cellsOf(laid, 2),
        groove: cellsOf(laid, 3, GROOVE),
        marks: [],
      };
      out = keepWidths(out, widths);
      if (!free) out.gentle = true;
      out.seed = seedOf(out);
      return out;
    },
  };
}
