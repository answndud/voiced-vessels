// 유약 고르기와 붓기: 사발과 이름표의 자리, 붓는 동작, 굽기 단추를 켜는 때.
import * as THREE from 'three';
import { press } from './deco.js';
import { GLAZES } from './glazes.js';
import { ROWS } from './shape.js';
import { camera } from './stage.js';
import { TABLE } from './studio.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
// 카메라에서 본 오른쪽과 앞쪽으로 잰 자리(cm)
const DEG = Math.PI / 180;
export const YAW = 23 * DEG;
const onTable = (right, front) =>
  new THREE.Vector3(Math.cos(YAW) * right + Math.sin(YAW) * front, TABLE, -Math.sin(YAW) * right + Math.cos(YAW) * front);
const HOMES = {
  wide: [[21.5, -33], [33, -35], [44.5, -33], [27, -13.5], [39, -13]],
  tall: [[-10.6, 25], [0.2, 23.5], [10.8, 25.5], [-5.6, 37.5], [5.4, 38]],
}; // prettier-ignore
// room: 지금 화면의 사정. { phase, goal, frame, plain, say2, offer }
export function createPour({ U, cam, now, bowls, sound, state, frame, plain, say2, offer }) {
  const names = document.getElementById('bowls'),
    tags = GLAZES.map((g, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = g.name;
      const dot = document.createElement('i'); // 구운 뒤의 색
      dot.style.background = g.chip;
      b.append(dot);
      b.setAttribute('aria-pressed', false);
      b.onclick = () => dip(i);
      names.append(b);
      return b;
    });
  // 창과 그릇의 크기에 맞춰 그릇, 사발, 글의 자리를 함께 정한다. 다 옮겨 간 뒤의 카메라로 미리 재므로 서로 겹치지 않는다
  function lay() {
    const wide = camera.aspect > 1.05,
      homes = HOMES[wide ? 'wide' : 'tall'],
      words = document.querySelector('[data-for="glaze"]'),
      was = { ...cam },
      now_ = state.phase;
    homes.forEach(([r, f], i) => bowls.place(i, onTable(r, f), wide ? onTable(r + 46, f - 4) : onTable(r * 1.3, f + 44)));
    words.style.transform = '';
    const text = words.getBoundingClientRect(),
      p = new THREE.Vector3(),
      spot = (x, y, z) => (p.set(x, y, z).project(camera), [((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight]);
    Object.assign(cam, { gx: 0, gy: 0, gz: 1, side: 1, toPitch: wide ? 20 : 21, toZoom: 1, toX: 0, toY: 0 });
    state.phase = 'glaze';
    let top;
    for (let n = 0; n < 7; n++) {
      frame(0, true);
      const box = [1e9, 1e9, -1e9, -1e9];
      for (const [r, f] of homes) {
        const [x, y] = spot(...onTable(r, f).setY(TABLE + 2.45)),
          half = Math.max(24, (nameSize(p.set(0, 0, 0).copy(onTable(r, f))) * 0.5) | 0);
        box[0] = Math.min(box[0], x - half);
        box[1] = Math.min(box[1], y - half * 0.86);
        box[2] = Math.max(box[2], x + half);
        box[3] = Math.max(box[3], y + half * 0.8);
      }
      const broad = Math.max(...state.goal.R),
        head = spot(0, state.goal.H, 0)[1] - 10,
        left = spot(-Math.cos(YAW) * broad, state.goal.H / 2, Math.sin(YAW) * broad)[0],
        low = wide ? innerHeight - 10 : text.top - 8, // 사발의 아래 끝이 넘지 말아야 할 선
        high = wide ? text.height + 26 : 44, // 가로 화면에서는 사발 위에 글이 놓일 자리를 남긴다
        over = wide
          ? Math.max((box[3] - box[1]) / (low - high), (box[2] - left) / (innerWidth - 24))
          : Math.max((box[3] - head) / (low - high), (box[2] - box[0]) / (innerWidth - 8));
      if (over > 1) cam.gz *= over * 1.01;
      else {
        if (wide) {
          cam.gx += (Math.min(0, innerWidth - 12 - box[2]) + Math.max(0, 12 - left)) / innerWidth;
          cam.gy += (Math.max(0, high - box[1]) + Math.min(0, low - box[3])) / innerHeight;
        } else {
          cam.gx += (innerWidth / 2 - (box[0] + box[2]) / 2) / innerWidth;
          cam.gy += Math.min(0, low - box[3]) / innerHeight;
        }
      }
      top = box[1];
    }
    const { gx, gy, gz } = cam;
    Object.assign(cam, was, { gx, gy, gz });
    state.phase = now_;
    frame(0);
    if (wide)
      words.style.transform = `translate(${Math.round(Math.min(0, innerWidth - 16 - text.right))}px, ${Math.round(Math.min(top - 14, innerHeight * 0.36) - text.bottom)}px)`;
  }
  // 화면에서 사발이 차지하는 너비
  const nameSize = at => (innerHeight / (2 * Math.tan((camera.fov / 2) * DEG)) / camera.position.distanceTo(at)) * 9.2;
  function dip(i) {
    if (state.phase !== 'glaze' || bowls.busy || bowls.here < 0.9) return;
    const c = U.coat.value;
    if (c.y > 0) {
      U.rawA.value.copy(U.rawB.value);
      U.brushAB.value.x = U.brushAB.value.y;
      c.x = 1;
    }
    c.y = 0;
    c.z = 1;
    U.rawB.value.fromArray(GLAZES[i].raw);
    U.brushAB.value.y = GLAZES[i].special[0];
    const side = new THREE.Vector3(Math.cos(YAW + 0.25), 0, -Math.sin(YAW + 0.25)),
      rim = now.R[ROWS - 1] - 0.3;
    bowls.pour(i, new THREE.Vector3(side.x * rim, now.H, side.z * rim), side);
    sound.pour(GLAZES[i].special[0] > 0);
    press(tags, tags[i]);
    plain(i);
    say2('');
    offer('heat', false);
  }
  const seenAt = new THREE.Vector3();
  let chosen = null;
  function serve(dt) {
    const on = state.phase === 'glaze';
    bowls.show(on);
    const poured = bowls.step(dt),
      c = U.coat.value;
    if (poured !== null) c.y = Math.max(c.y, poured);
    if (c.y >= 1 || !bowls.busy) c.z = Math.max(0, c.z - dt / 2.4);
    if (on && c.y >= 1) offer('heat', true);
    // 붓는 동안 이름표가 잠기면 고르던 자리를 기억했다가 돌려준다
    if (names.contains(document.activeElement)) chosen = document.activeElement;
    names.inert = !on || bowls.busy;
    if (!names.inert && chosen && bowls.here > 0.9) {
      if (document.activeElement === document.body) chosen.focus({ preventScroll: true });
      chosen = null;
    }
    if (!on) chosen = null;
    names.classList.toggle('shown', on && bowls.here > 0.9 && !bowls.busy);
    if (!bowls.here) return;
    tags.forEach((b, i) => {
      bowls.middle(i, seenAt);
      const size = nameSize(seenAt);
      seenAt.project(camera);
      b.style.width = `${Math.round(Math.max(48, size) / 2) * 2}px`;
      b.style.height = `${Math.round(Math.max(48, size * 0.72) / 2) * 2}px`;
      b.style.transform = `translate(${Math.round(((seenAt.x + 1) / 2) * innerWidth)}px,${Math.round(((1 - seenAt.y) / 2) * innerHeight)}px) translate(-50%,-50%)`;
      b.style.fontSize = `${Math.round(clamp(size * 0.155, 14, 22))}px`;
    });
  }

  return { lay, dip, serve, fresh: () => (bowls.stop(), press(tags, null)) };
}
