// 画像・JS を 1 つの HTML にまとめる:  npm run build  →  dist/index.html
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = dirname(fileURLToPath(import.meta.url));
const res = await build({
  entryPoints: [join(dir, 'src', 'main.ts')], bundle: true, write: false, format: 'iife', minify: true, target: 'es2020',
  loader: { '.png': 'dataurl', '.jpg': 'dataurl' }, legalComments: 'none',
});
const js = res.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
const html = readFileSync(join(dir, 'src', 'template.html'), 'utf8').replace('/*__SCRIPT__*/', () => js);
mkdirSync(join(dir, 'dist'), { recursive: true });
writeFileSync(join(dir, 'dist', 'index.html'), html);
console.log('dist/index.html', (html.length / 1024).toFixed(0), 'KB');
