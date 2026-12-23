// 사이트에 필요한 것만 dist/에 모아 Cloudflare Pages에 올린다: npm run deploy
// 모으기만 하고 올리지 않으려면: node tools/deploy.js --dry
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { cpSync, readdirSync, rmSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)),
  dist = join(root, 'dist');
rmSync(dist, { recursive: true, force: true });
for (const name of ['index.html', '404.html', 'styles.css', 'preview.jpg', 'cover.jpg', 'gift', 'vendor', 'light', 'sounds'])
  cpSync(join(root, name), join(dist, name), {
    recursive: true,
    filter: from => !basename(from).startsWith('.') && !from.endsWith('.md'),
  });
// 코드는 한 파일로 묶는다. 느린 회선에서 파일을 차례로 찾아 받느라 기다리지 않는다. 작업할 때는 묶지 않은 src/를 그대로 쓴다
await build({
  entryPoints: [join(root, 'src/main.js')],
  outfile: join(dist, 'src/main.js'),
  bundle: true,
  minify: true,
  format: 'esm',
  external: ['three'],
  logLevel: 'warning',
});
cpSync(join(root, 'src/worklet.js'), join(dist, 'src/worklet.js')); // 마이크를 열 때 따로 불러온다
const files = readdirSync(dist, { recursive: true }).filter(f => statSync(join(dist, f)).isFile());
console.log(files.sort().join('\n'), `\n파일 ${files.length}개`);

if (!process.argv.includes('--dry')) {
  // 가지 이름을 main으로 못 박아야 늘 같은 주소에 올라간다. 선물 링크가 이 주소를 쓴다
  const { status } = spawnSync(
    'npx',
    ['--yes', 'wrangler@4.177.0', 'pages', 'deploy', dist, '--project-name=voiced-vessels', '--branch=main', '--commit-dirty=true'],
    { cwd: root, stdio: 'inherit', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } },
  );
  process.exitCode = status ?? 1;
}
