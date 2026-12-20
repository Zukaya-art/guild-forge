// プレビューを画像込みの単一HTMLにまとめる:  node lab/tools/build_preview.mjs
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, '..', 'warrior', 'preview');
const res = await build({
  entryPoints: [join(dir, 'main.ts')], bundle: true, write: false, format: 'iife', minify: true, target: 'es2020',
  loader: { '.png': 'dataurl' },
});
const js = res.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
const html = readFileSync(join(dir, 'template.html'), 'utf8').replace('/*__SCRIPT__*/', () => js);
mkdirSync(join(dir, 'dist'), { recursive: true });
writeFileSync(join(dir, 'dist', 'index.html'), html);
console.log('preview:', (html.length / 1024).toFixed(0), 'KB');
