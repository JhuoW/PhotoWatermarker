// 把内置中文字体（Noto Sans SC 可变字体，按 unicode-range 分片）复制到 public/fonts，
// 并生成 manifest.json（文件名 + unicode-range）。主线程和 Worker 都据此用 FontFace 按需加载。
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const pkg = join(root, 'node_modules/@fontsource-variable/noto-sans-sc');
const out = join(root, 'public/fonts/noto-sans-sc');

const css = readFileSync(join(pkg, 'index.css'), 'utf8');
const faces = [];
for (const block of css.split('@font-face').slice(1)) {
  const file = /url\(\.\/files\/([^)]+\.woff2)\)/.exec(block)?.[1];
  const range = /unicode-range:\s*([^;]+);/.exec(block)?.[1];
  if (file && range) faces.push({ file, range: range.trim() });
}
if (faces.length === 0) throw new Error('copy-fonts: 没有解析到任何 @font-face');

mkdirSync(out, { recursive: true });
let copied = 0;
for (const { file } of faces) {
  const dst = join(out, file);
  if (!existsSync(dst)) {
    copyFileSync(join(pkg, 'files', file), dst);
    copied++;
  }
}
writeFileSync(
  join(out, 'manifest.json'),
  JSON.stringify({ family: 'Noto Sans SC Variable', weight: '100 900', faces }),
);
console.log(`copy-fonts: ${faces.length} 个分片（新复制 ${copied} 个）→ public/fonts/noto-sans-sc`);
