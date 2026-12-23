// 카메라와 사진. 단계마다 그릇, 글, 사발이 겹치지 않는 자리를 잡는다.
import { camera, canvas, draw, resizeTo, small } from './stage.js';
import { OPEN } from './box.js';
import { clamp, ease, mix } from './util.js';
import { U, box, calmly, dust, scene } from './world.js';
import { now } from './motion.js';
import { state } from './state.js';

export const DEG = Math.PI / 180;
export const cam = {
  pitch: 11.5,
  toPitch: 11.5,
  zoom: 1,
  toZoom: 1,
  size: 0,
  tall: 0,
  px: 0,
  py: 0,
  toX: 0,
  toY: 0,
  room: 0,
  side: 0,
  lift: 0,
  toLift: 0, // 세로 화면에서 글이 길 때 그릇이 위로 비켜 주는 정도
  gx: 0,
  gy: 0,
  gz: 1,
  d: 90,
}; // gx, gy, gz: 유약을 고를 때 비켜 주는 정도
export function frame(dt, snap) {
  const k = (rate, jump = snap) => (jump ? 1 : 1 - Math.exp(-dt * rate));
  const wide = camera.aspect > 1.05,
    making = state.phase === 'listen' || state.phase === 'hands',
    packed = state.parcel ? 1 - ease(clamp((state.parcel.at - OPEN.lift) / (OPEN.end - OPEN.lift), 0, 1)) : 0, // 상자가 그릇을 감싸고 있는 정도
    tall = state.phase === 'start' ? 19 : making ? Math.max(12, state.goal.H + 1.6) : mix(state.goal.H, box.tall + 3, packed),
    broad = mix(Math.max(...state.goal.R) * 2, box.half * 2.9, packed);
  // 작은 그릇에는 조금 다가가되, 크기의 차이는 남긴다
  cam.size += (mix(state.phase === 'start' ? 24 : 21.5, Math.max(tall, broad * 0.86), 0.58) - cam.size) * k(1.7);
  cam.tall += ((state.phase === 'start' ? 15 : tall) - cam.tall) * k(1.9);
  cam.pitch += (cam.toPitch - cam.pitch) * k(state.drag ? 7 : 2.2);
  cam.zoom += (cam.toZoom - cam.zoom) * k(6);
  const sway = calmly.matches ? 0 : 1;
  cam.px += (cam.toX * sway - cam.px) * k(2);
  cam.py += (cam.toY * sway - cam.py) * k(2);
  const half = Math.tan((camera.fov / 2) * DEG),
    share = wide ? 0.56 : 0.41;
  let d = cam.size / (2 * half * (share - cam.room * (wide ? 0.02 : 0.05) - cam.lift));
  if (!wide) d = Math.max(d, mix(19.5, Math.max(22.5, box.half * 2.15), packed) / (2 * half * camera.aspect * 0.74));
  d *= mix(1, (wide ? 1.14 : 1.2) * cam.gz, cam.side); // 유약 사발이 놓일 자리만큼 물러난다
  d /= cam.zoom;
  cam.d = d;
  const yaw = (23 + cam.px * 1.6 + Math.sin(U.time.value * 0.13) * 0.35 * sway) * DEG,
    pitch = (cam.pitch + cam.py * 0.8 + Math.sin(U.time.value * 0.17 + 1) * 0.2 * sway) * DEG,
    z = clamp((cam.zoom - 1) / 1.2, 0, 1) * (1 - cam.room),
    y = cam.tall * mix(0.47, 0.56, z);
  camera.position.set(Math.sin(yaw) * Math.cos(pitch) * d, y + Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d);
  camera.lookAt(0, y, 0);
  cam.side += ((state.phase === 'glaze' ? 1 : 0) - cam.side) * k(1.8);
  cam.lift += (cam.toLift - cam.lift) * k(2.5);
  cam.room += ((state.phase === 'deco' ? 1 : 0) - cam.room) * k(2.5); // 꾸미기 메뉴만큼 자리를 비켜 준다
  const w = innerWidth,
    h = innerHeight,
    cx = (wide ? mix(mix(0.415, 0.33, cam.side), state.phase === 'kiln' ? 0.44 : 0.5, z) : 0.5) + cam.gx * cam.side,
    short = clamp((camera.aspect - 0.46) / 0.1, 0, 1),
    cy =
      mix(wide ? 0.505 - 0.04 * cam.side : 0.42 - 0.055 * cam.room - 0.62 * cam.lift - (0.06 + 0.05 * short) * cam.side, 0.5, z) +
      cam.gy * cam.side;
  document.body.classList.toggle('close', cam.zoom > 1.18 && state.phase !== 'deco' && state.phase !== 'kiln'); // 가까이 볼 때는 글자가 비켜 준다
  camera.setViewOffset(w, h, (0.5 - cx) * w, (0.5 - cy) * h, w, h);
  camera.updateMatrixWorld();
}

/* ---------- 사진 ---------- */
// 글자 없이, 지금 보이는 면을 세로 4:5의 한가운데에 담는다
export function takePhoto(step) {
  const [w, h] = small ? [1080, 1350] : [1440, 1800],
    out = document.createElement('canvas'),
    half = Math.tan((camera.fov / 2) * DEG),
    broad = Math.max(...now.R) * 2;
  [out.width, out.height] = [w, h];
  const was = camera.position.clone(),
    d = Math.max(cam.size / (2 * half * 0.52), (broad * 1.5) / (2 * half * (w / h))),
    y = now.H * 0.47;
  resizeTo(w, h);
  camera.position.set(was.x, was.y - cam.tall * 0.47, was.z).setLength(d);
  camera.position.y += y;
  camera.lookAt(0, y, 0);
  camera.setViewOffset(w, h, 0, 0.02 * h, w, h);
  camera.updateMatrixWorld();
  dust.material.uniforms.dot_.value = h / (2 * half);
  draw(U, scene, d);
  out.getContext('2d').drawImage(canvas, 0, 0);
  resizeTo();
  step(0.001);
  return out;
}
