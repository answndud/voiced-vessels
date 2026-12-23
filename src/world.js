// 작업실에 놓인 것들: 빛, 흙, 유약 사발, 가마, 상자, 소리. 한 번만 만들어 모두가 함께 쓴다.
import * as THREE from 'three';
import { renderer, small } from './stage.js';
import { noisePixels } from './light.js';
import { unpackLight } from './light-file.js';
import { createDust, createStudio } from './studio.js';
import { createVessel } from './vessel.js';
import { createDeco } from './deco.js';
import { createPaint } from './paint.js';
import { GLAZES } from './glazes.js';
import { createBowls } from './bowls.js';
import { createKiln } from './kiln.js';
import { createRing } from './ring.js';
import { createSound } from './sound.js';
import { createBox } from './box.js';

export const still = new URLSearchParams(location.search); // 검사용: ?still 이면 해상도를 바꾸지 않는다
export const calmly = matchMedia('(prefers-reduced-motion: reduce)'); // 움직임을 줄여 달라는 설정

const file = await fetch('light/studio.bin');
if (!file.ok) throw new Error('light');
const light = unpackLight(new Uint8Array(await new Response(file.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()));

export const noise = new THREE.DataTexture(
  Uint16Array.from(noisePixels(256), THREE.DataUtils.toHalfFloat),
  256,
  256,
  THREE.RGBAFormat,
  THREE.HalfFloatType,
);
noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
noise.magFilter = THREE.LinearFilter;
noise.minFilter = THREE.LinearMipmapLinearFilter;
noise.generateMipmaps = true;
noise.anisotropy = 4;
noise.needsUpdate = true;
export const U = Object.fromEntries(['tNoise', 'tWalls', 'tEnv', 'tIrr', 'tPot', 'tSun'].map(n => [n, { value: null }]));
Object.assign(U, {
  time: { value: 0 },
  uTop: { value: 1 },
  uRmax: { value: 1 },
  spin: { value: 0 },
  wet: { value: 1 },
  gloss: { value: 1 },
  sunVP: { value: new THREE.Matrix4() },
  uBell: { value: 1000 },
  uBox: { value: new THREE.Vector4(10, 0, 20, 0) },
  uBoxTurn: { value: new THREE.Vector2(1, 0) },
  heat: { value: 0 },
});
U.tNoise.value = noise;

export const scene = new THREE.Scene(),
  pot = createVessel(U, small),
  studio = createStudio(U, light);
scene.matrixWorldAutoUpdate = false;
export const paint = createPaint(U, renderer),
  bowls = createBowls(U, GLAZES),
  oven = createKiln(U),
  box = createBox(U),
  ring = createRing(),
  sound = createSound(ring);

export const { deco, plain } = createDeco(paint);
export const dust = createDust(U, small ? 60 : 110);
