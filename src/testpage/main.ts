import { createCanvas, ctx2d, releaseCanvas, resizeTo } from '../core/canvas';
import { applyCard, createDefaultConfig } from '../core/config';
import { registerBuiltinFont } from '../core/fonts';
import { renderImage } from '../core/render';
import type { WatermarkConfig } from '../core/types';
import { downloadBlob } from '../export/package';
import { renderSample, type SampleSpec } from '../image/samples';
import { CARDS, getCard } from '../styles/registry';
import type { CheckReply } from './check.worker';
import { type GlyphResult, builtinRef, glyphCheck, inkMap, mean, pearson } from './checks';
import { perfTest } from './perf';
import { type CheckRow, exifChecks, makeTestLogo, mattingCheck, underModeChecks } from './phase2';

const TEXT = '水印测试 Watermark\n© 2026 版权所有 · {filename}';

/** 横 / 竖 / 方（横图大于 6000px）+ 一张文档页（演示"衬于下方"） */
const SAMPLES: SampleSpec[] = [
  { name: '横图-6400x4267.jpg', width: 6400, height: 4267, kind: 'photo' },
  { name: '竖图-1080x1620.jpg', width: 1080, height: 1620, kind: 'photo' },
  { name: '方图-1200x1200.jpg', width: 1200, height: 1200, kind: 'photo' },
  { name: '文档-1240x1754.jpg', width: 1240, height: 1754, kind: 'document' },
];

interface Row {
  name: string;
  config: () => WatermarkConfig;
}

const app = document.getElementById('app')!;
app.innerHTML = `
<style>
  body { margin: 0; font: 14px system-ui, "Microsoft YaHei", sans-serif; background: #16181d; color: #e6e8ee; }
  main { padding: 20px 28px; max-width: 1400px; }
  h1 { font-size: 20px; } h2 { font-size: 16px; margin-top: 28px; }
  button { font: inherit; padding: 6px 14px; border-radius: 6px; border: 1px solid #4f8cff; background: #4f8cff; color: #fff; cursor: pointer; margin-right: 8px; }
  button:disabled { opacity: .5; }
  table { border-collapse: collapse; margin-top: 8px; }
  td, th { border: 1px solid #333845; padding: 4px 10px; text-align: left; }
  .ok { color: #5cc87a; } .bad { color: #e5534b; }
  #sheet { max-width: 100%; margin-top: 12px; background: #fff; }
  #status { color: #9aa1b2; margin-left: 8px; }
  img.sample { max-width: 450px; border: 1px solid #333845; display: block; margin-top: 8px; }
</style>
<main>
  <h1>水印验收测试页</h1>
  <p>每种样式分别渲染横图（6400×4267）、竖图、方图和一张文档页，拼成一张总览图；并自动检查比例一致性、中文字形、"衬于下方"、EXIF 写回等。</p>
  <button id="run">运行全部测试</button><button id="dl" disabled>下载总览图 PNG</button><span id="status"></span>
  <h2>1. 中文字形检查</h2><div id="glyphs">—</div>
  <h2>2. 比例一致性（同一配置渲染 800px 与 6400px，缩到同尺寸后比较）</h2><div id="ratio">—</div>
  <h2>3. 功能检查（衬于下方 / EXIF / 透明图）</h2><div id="features">—</div>
  <h2>4. 压力测试（50 张 12MP 照片，真实导出流程）</h2>
  <button id="perf">运行压力测试</button><span id="perf-status" class="muted"></span><div id="perf-result">—</div>
  <h2>5. 总览图</h2><canvas id="sheet" width="10" height="10"></canvas>
</main>`;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const status = (s: string) => ($('status').textContent = s);
const tick = () => new Promise((r) => setTimeout(r, 0));

let logo: ImageBitmap | null = null;

function base(): WatermarkConfig {
  const c = createDefaultConfig();
  c.content.text = TEXT;
  // 测试 Logo 默认不与文字组合，只给 Logo 类样式使用
  c.content.logo = { assetId: 'test-logo', combine: 'none', scale: 1.6, gap: 0.4, tint: false };
  return c;
}

const ROWS: Row[] = [
  ...CARDS.map((card) => ({ name: card.preset.name, config: () => applyCard(base(), [], card) })),
  {
    name: '文字+Logo（斜向平铺）',
    config: () => {
      const c = applyCard(base(), [], getCard('diagonal-tile:default')!);
      c.content.logo = { ...c.content.logo!, combine: 'left' };
      c.common.opacity = 0.3;
      return c;
    },
  },
  {
    name: '衬于下方·亮度遮罩',
    config: () => {
      const c = applyCard(base(), [], getCard('diagonal-large:default')!);
      c.common = { ...c.common, color: '#e53935', opacity: 0.45, layer: { ...c.common.layer, mode: 'under', method: 'luma-mask' } };
      return c;
    },
  },
  {
    name: '衬于下方·正片叠底',
    config: () => {
      const c = applyCard(base(), [], getCard('diagonal-tile:default')!);
      c.common = { ...c.common, color: '#1e5fd8', opacity: 0.35, layer: { ...c.common.layer, mode: 'under', method: 'multiply' } };
      return c;
    },
  },
];

const table = (head: string[], rows: string[][]) =>
  `<table><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;
const verdict = (ok: boolean) => `<span class="${ok ? 'ok' : 'bad'}">${ok ? '通过' : '失败'}</span>`;

async function runGlyphs() {
  const main: GlyphResult[] = [await glyphCheck(builtinRef()), await glyphCheck({ source: 'system', family: 'Arial' })];
  const w = new Worker(new URL('./check.worker.ts', import.meta.url), { type: 'module' });
  const reply = await new Promise<CheckReply>((res) => {
    w.onmessage = (e) => res(e.data);
    w.postMessage({ text: '中文水印测试 Worker\n{filename}' });
  });
  w.terminate();
  const rows = [...main.map((g) => ['主线程', g] as const), ...('glyphs' in reply ? reply.glyphs.map((g) => ['Worker', g] as const) : [])];
  $('glyphs').innerHTML =
    table(
      ['环境', '字体', '结果', '说明'],
      rows.map(([env, g]) => [env, g.font, verdict(g.ok), g.detail]),
    ) +
    ('error' in reply
      ? `<p class="bad">Worker 错误：${reply.error}</p>`
      : `<p>Worker 中用 OffscreenCanvas 渲染的中文水印：</p><img class="sample" src="${URL.createObjectURL(reply.sample)}">`);
}

async function runRatio() {
  const rows: string[][] = [];
  for (const row of ROWS) {
    status(`比例检查：${row.name}`);
    await tick();
    const cfg = row.config();
    cfg.common = { ...cfg.common, color: '#000000', opacity: 1, blendMode: 'normal', layer: { ...cfg.common.layer, mode: 'over' } };
    const maps = [];
    for (const [w, h] of [
      [800, 533],
      [6400, 4267],
    ]) {
      const src = createCanvas(w, h);
      const sx = ctx2d(src);
      sx.fillStyle = '#fff';
      sx.fillRect(0, 0, w, h);
      const out = createCanvas(1, 1);
      await renderImage(out, src, cfg, { meta: { fileName: 'ratio.jpg', index: 1 }, logo });
      maps.push(inkMap(out, 240, 160));
      releaseCanvas(out);
      releaseCanvas(src);
    }
    const r = pearson(maps[0], maps[1]);
    const m0 = mean(maps[0]);
    const m1 = mean(maps[1]);
    const inkDiff = Math.abs(m0 - m1) / Math.max(1e-6, Math.max(m0, m1));
    rows.push([row.name, r.toFixed(4), `${(m0 * 100).toFixed(2)}% / ${(m1 * 100).toFixed(2)}%`, verdict(r >= 0.95 && inkDiff <= 0.08)]);
  }
  $('ratio').innerHTML = table(['样式', '相关系数（≥0.95）', '墨量 800px / 6400px（差 ≤8%）', '结果'], rows);
}

async function runFeatures() {
  status('功能检查…');
  const rows: CheckRow[] = [...(await underModeChecks()), ...(await exifChecks()), await mattingCheck()];
  $('features').innerHTML = table(
    ['检查项', '结果', '说明'],
    rows.map((r) => [r.name, verdict(r.ok), r.detail]),
  );
}

async function runSheet() {
  const CELL_H = 220;
  const LABEL_W = 150;
  const GAP = 10;
  const widths = SAMPLES.map((s) => Math.round((CELL_H * s.width) / s.height));
  const W = LABEL_W + widths.reduce((a, b) => a + b + GAP, 0) + GAP;
  const HEAD = 34;
  // 信息条样式会加高画布，单元格按比例缩放到固定高度
  const H = HEAD + ROWS.length * (CELL_H + GAP) + GAP;
  const sheet = $('sheet') as HTMLCanvasElement;
  sheet.width = W;
  sheet.height = H;
  const sx = sheet.getContext('2d')!;
  sx.fillStyle = '#fff';
  sx.fillRect(0, 0, W, H);
  sx.fillStyle = '#222';
  sx.font = '600 14px "Noto Sans SC Variable", sans-serif';
  sx.textBaseline = 'middle';
  let x = LABEL_W + GAP;
  SAMPLES.forEach((s, j) => {
    sx.fillText(s.name, x, HEAD / 2);
    x += widths[j] + GAP;
  });

  const sources = SAMPLES.map((s) => renderSample(s));
  for (let i = 0; i < ROWS.length; i++) {
    const y = HEAD + i * (CELL_H + GAP);
    sx.fillStyle = '#222';
    sx.fillText(ROWS[i].name, 10, y + CELL_H / 2);
    let cx = LABEL_W + GAP;
    for (let j = 0; j < SAMPLES.length; j++) {
      status(`总览图：${ROWS[i].name} × ${SAMPLES[j].name}`);
      await tick();
      const out = createCanvas(1, 1);
      await renderImage(out, sources[j], ROWS[i].config(), { meta: { fileName: SAMPLES[j].name, index: j + 1 }, logo });
      // 保持比例缩放进单元格
      const k = Math.min(widths[j] / out.width, CELL_H / out.height);
      const cell = resizeTo(out, out.width * k, out.height * k);
      sx.drawImage(cell, cx + (widths[j] - cell.width) / 2, y + (CELL_H - cell.height) / 2);
      releaseCanvas(cell);
      releaseCanvas(out);
      cx += widths[j] + GAP;
    }
  }
  sources.forEach(releaseCanvas);
  ($('dl') as HTMLButtonElement).disabled = false;
}

$('run').addEventListener('click', async () => {
  const btn = $('run') as HTMLButtonElement;
  btn.disabled = true;
  const t0 = performance.now();
  try {
    await registerBuiltinFont();
    logo ??= await makeTestLogo();
    status('中文字形检查…');
    await runGlyphs();
    await runRatio();
    await runFeatures();
    await runSheet();
    status(`完成，用时 ${((performance.now() - t0) / 1000).toFixed(1)}s`);
  } catch (e) {
    status(`出错：${e instanceof Error ? e.message : String(e)}`);
    console.error(e);
  } finally {
    btn.disabled = false;
  }
});

$('perf').addEventListener('click', async () => {
  const btn = $('perf') as HTMLButtonElement;
  btn.disabled = true;
  try {
    await registerBuiltinFont();
    const rows = await perfTest(50, 2, (s) => ($('perf-status').textContent = ` ${s}`));
    $('perf-result').innerHTML = table(
      ['检查项', '结果', '说明'],
      rows.map((r) => [r.name, verdict(r.ok), r.detail]),
    );
    $('perf-status').textContent = ' 完成';
  } catch (e) {
    $('perf-status').textContent = ` 出错：${e instanceof Error ? e.message : String(e)}`;
  } finally {
    btn.disabled = false;
  }
});

$('dl').addEventListener('click', () => {
  ($('sheet') as HTMLCanvasElement).toBlob((b) => b && downloadBlob(b, 'watermark-overview.png'), 'image/png');
});
