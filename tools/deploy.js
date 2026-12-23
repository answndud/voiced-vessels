// 사이트에 필요한 것만 dist/에 모아 Cloudflare Pages에 올린다: npm run deploy
// 모으기만 하고 올리지 않으려면: node tools/deploy.js --dry
import { spawnSync } from 'node:child_process';
import { cpSync, readdirSync, rmSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)),
  dist = join(root, 'dist');
rmSync(dist, { recursive: true, force: true });
for (const name of ['index.html', '404.html', 'styles.css', 'preview.jpg', 'cover.jpg', 'gift', 'src', 'vendor', 'light', 'sounds'])
  cpSync(join(root, name), join(dist, name), {
    recursive: true,
    filter: from => !basename(from).startsWith('.') && !from.endsWith('.md'),
  });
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
