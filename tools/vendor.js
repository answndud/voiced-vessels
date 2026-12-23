// three.js에서 이 작품이 쓰는 것만 골라 한 파일로 줄인다. src에서 새 이름을 쓰거나 판을 올리면 다시 돌린다: npm run vendor
import { copyFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';

const root = new URL('../', import.meta.url),
  names = new Set();
for (const file of readdirSync(new URL('src/', root)))
  for (const [, name] of readFileSync(new URL(`src/${file}`, root), 'utf8').matchAll(/\bTHREE\.(\w+)/g)) names.add(name);
const { outputFiles } = await build({
  stdin: { contents: `export { ${[...names].sort().join(', ')} } from 'three';`, resolveDir: root.pathname },
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2022',
  legalComments: 'inline',
  write: false,
});
writeFileSync(new URL('vendor/three.js', root), outputFiles[0].contents);
copyFileSync(new URL('node_modules/three/LICENSE', root), new URL('vendor/three-LICENSE', root));
console.log(`${names.size}가지, 압축하면 ${(gzipSync(outputFiles[0].contents, { level: 9 }).length / 1024) | 0}KB`);
