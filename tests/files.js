// 내려받는 파일이 온전한지 검사한다. 브라우저 없이 1초 안쪽: npm test
import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from '../vendor/three.js';
import { packLight, unpackLight } from '../src/light-file.js';

let failed = 0;
const ok = (name, value, note = '') => {
  if (!value) failed++;
  console.log(value ? '통과' : '실패', name, note);
};
const at = path => new URL(`../${path}`, import.meta.url);

const missing = readdirSync(at('src/')).flatMap(f =>
  [...readFileSync(at(`src/${f}`), 'utf8').matchAll(/\bTHREE\.(\w+)/g)].map(m => m[1]).filter(name => !(name in THREE)),
);
ok('쓰는 three.js 기능이 줄인 파일에 다 있음', !missing.length, missing.length ? `${missing} → npm run vendor` : '');

const values = Float32Array.from({ length: 4000 }, (_, i) => Math.abs(Math.sin(i * 0.7)) * 10 ** ((i % 9) - 5)),
  half = Uint16Array.from(values, THREE.DataUtils.toHalfFloat),
  back = Float32Array.from(unpackLight(packLight(half)), THREE.DataUtils.fromHalfFloat);
const worst = Math.max(...back.map((v, i) => (values[i] < 1e-4 ? 0 : Math.abs(v / values[i] - 1))));
ok('빛 파일을 묶었다 풀어도 그대로', worst < 0.005, `가장 큰 오차 ${(worst * 100).toFixed(2)}%`);
const light = unpackLight(gunzipSync(readFileSync(at('light/studio.bin'))));
ok('작업실의 빛 파일이 온전함', light.length > 1e5 && light.every(v => v < 0x7c00), `점 ${light.length / 4}개`);
console.log(failed ? `${failed}개 실패` : '모두 통과');
process.exitCode = failed ? 1 : 0;
