import piexif from 'piexifjs';
import { createCanvas, ctx2d, releaseCanvas } from '../core/canvas';
import { applyCard, createDefaultConfig } from '../core/config';
import { renderImage } from '../core/render';
import type { ExportFormat, ExportOptions, WatermarkConfig } from '../core/types';
import { runExport } from '../export/pool';
import type { ExportResult } from '../export/export.worker';
import { extractExif } from '../image/exifWrite';
import { renderSample } from '../image/samples';
import { getCard } from '../styles/registry';

export interface CheckRow {
  name: string;
  ok: boolean;
  detail: string;
}

/** 测试用 Logo：透明底的蓝色圆角块 + 白字 */
export async function makeTestLogo(): Promise<ImageBitmap> {
  const c = createCanvas(360, 160);
  const x = ctx2d(c);
  x.fillStyle = '#1e5fd8';
  x.beginPath();
  x.roundRect(0, 0, 360, 160, 36);
  x.fill();
  x.fillStyle = '#ffffff';
  x.beginPath();
  x.arc(80, 80, 44, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = '#1e5fd8';
  x.beginPath();
  x.arc(80, 80, 24, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = '#ffffff';
  x.font = '700 72px sans-serif';
  x.textBaseline = 'middle';
  x.fillText('LOGO', 140, 84);
  const b = c.transferToImageBitmap();
  return b;
}

const luma = (d: Uint8ClampedArray, p: number) => 0.2126 * d[p] + 0.7152 * d[p + 1] + 0.0722 * d[p + 2];

/**
 * "衬于下方"检查：在白底黑字的文档图上渲染醒目的红色水印，
 * 深色文字像素应几乎不变（不被盖住），浅色背景上应能看到水印。
 */
export async function underModeChecks(): Promise<CheckRow[]> {
  const rows: CheckRow[] = [];
  const src = renderSample({ name: 'doc', width: 1200, height: 1200, kind: 'document' });
  const sd = ctx2d(src).getImageData(0, 0, 1200, 1200).data;
  for (const method of ['luma-mask', 'multiply'] as const) {
    const cfg = applyCard(createDefaultConfig(), [], getCard('diagonal-large:default')!);
    cfg.content.text = '衬底测试 UNDER';
    cfg.common = { ...cfg.common, color: '#ff0000', opacity: 0.6, layer: { ...cfg.common.layer, mode: 'under', method } };
    const out = createCanvas(1, 1);
    await renderImage(out, src, cfg, { meta: { fileName: 'doc.jpg', index: 1 } });
    const od = ctx2d(out).getImageData(0, 0, 1200, 1200).data;
    let darkN = 0;
    let darkDiff = 0;
    let lightN = 0;
    let lightChanged = 0;
    for (let p = 0; p < od.length; p += 4) {
      const L = luma(sd, p);
      const diff = Math.abs(od[p] - sd[p]) + Math.abs(od[p + 1] - sd[p + 1]) + Math.abs(od[p + 2] - sd[p + 2]);
      if (L < 60) {
        darkN++;
        darkDiff += diff / 3;
      } else if (L > 230) {
        lightN++;
        if (diff > 30) lightChanged++;
      }
    }
    releaseCanvas(out);
    const meanDark = darkDiff / Math.max(1, darkN);
    const shown = lightChanged / Math.max(1, lightN);
    const ok = meanDark < 4 && shown > 0.02;
    rows.push({
      name: `衬于下方 · ${method === 'luma-mask' ? '亮度遮罩' : '正片叠底'}`,
      ok,
      detail: `深色文字平均变化 ${meanDark.toFixed(2)}（应 <4）；浅色背景上水印覆盖 ${(shown * 100).toFixed(1)}%（应 >2%）`,
    });
  }
  releaseCanvas(src);
  return rows;
}

const toBin = (u8: Uint8Array) => {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return s;
};
const fromBin = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);

/** 构造一张带完整 EXIF 的 JPEG：方向 6、拍摄时间、相机、GPS、内嵌缩略图 */
async function jpegWithExif(): Promise<File> {
  const c = createCanvas(300, 200);
  const x = ctx2d(c);
  x.fillStyle = '#8fb3d9';
  x.fillRect(0, 0, 300, 200);
  x.fillStyle = '#f00';
  x.fillRect(0, 0, 60, 40);
  const jpg = toBin(new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg' })).arrayBuffer()));
  const t = createCanvas(40, 30);
  ctx2d(t).fillRect(0, 0, 40, 30);
  const thumb = toBin(new Uint8Array(await (await t.convertToBlob({ type: 'image/jpeg' })).arrayBuffer()));
  const exif = piexif.dump({
    '0th': { 271: 'TestMake', 272: 'TestModel X', 274: 6 },
    Exif: { 36867: '2024:05:03 09:08:07', 33437: [28, 10], 40962: 300, 40963: 200 },
    GPS: { 1: 'N', 2: [
      [31, 1],
      [14, 1],
      [0, 1],
    ] },
    Interop: {},
    '1st': { 513: 1, 514: 1 },
    thumbnail: thumb,
  });
  return new File([fromBin(piexif.insert(exif, jpg)) as BlobPart], 'exif-test.jpg', { type: 'image/jpeg' });
}

/** EXIF 往返：导出 JPG / PNG / WebP 并保留 EXIF，读回检查各项 */
export async function exifChecks(): Promise<CheckRow[]> {
  const file = await jpegWithExif();
  const cfg: WatermarkConfig = createDefaultConfig();
  const rows: CheckRow[] = [];
  for (const format of ['jpeg', 'png', 'webp'] as ExportFormat[]) {
    const options: ExportOptions = {
      format,
      quality: 0.9,
      suffix: '_wm',
      maxEdge: null,
      keepExif: true,
      stripGps: true,
      target: 'zip',
      concurrency: 1,
    };
    let res: ExportResult | undefined;
    await runExport(
      [async () => ({ file, input: 'jpeg', config: cfg, meta: { fileName: file.name, index: 1, exif: { orientation: 6 } }, options, logo: null })],
      [file.name],
      1,
      { onProgress() {}, onResult: (_, r) => void (res = r) },
      new AbortController().signal,
    );
    if (!res || res.type !== 'done') {
      rows.push({ name: `EXIF → ${format.toUpperCase()}`, ok: false, detail: res?.type === 'error' ? res.error : '无结果' });
      continue;
    }
    if (res.blob.type !== `image/${format}`) {
      rows.push({ name: `EXIF → ${format.toUpperCase()}`, ok: true, detail: `浏览器不支持编码该格式（输出 ${res.blob.type}），跳过` });
      continue;
    }
    const problems: string[] = [];
    // 文件仍可被浏览器解码（块结构 / CRC 正确）
    try {
      const bmp = await createImageBitmap(res.blob);
      if (bmp.width !== 200 || bmp.height !== 300) problems.push(`尺寸 ${bmp.width}×${bmp.height}（应为 200×300）`);
      bmp.close();
    } catch {
      problems.push('写入 EXIF 后文件无法解码');
    }
    const ex = await extractExif(res.blob);
    if (!ex) problems.push('未找到 EXIF');
    else {
      const d = piexif.load(ex);
      if (d['0th'][274] !== 1) problems.push(`Orientation=${String(d['0th'][274])}（应为 1）`);
      if (d.Exif[36867] !== '2024:05:03 09:08:07') problems.push('拍摄时间丢失');
      if (d['0th'][272] !== 'TestModel X') problems.push('相机型号丢失');
      if (Object.keys(d.GPS).length) problems.push('GPS 未移除');
      if (d.thumbnail) problems.push('内嵌缩略图未删除');
      if (d.Exif[40962] !== 200 || d.Exif[40963] !== 300) problems.push(`像素尺寸 ${String(d.Exif[40962])}×${String(d.Exif[40963])}`);
    }
    rows.push({
      name: `EXIF → ${format.toUpperCase()}`,
      ok: problems.length === 0,
      detail: problems.length ? problems.join('；') : '方向=1、拍摄时间/相机保留、GPS 已移除、缩略图已删除、尺寸已更新，文件可正常解码',
    });
  }
  return rows;
}

/** 透明 PNG 导出为 JPG：透明处应为白色而不是黑色 */
export async function mattingCheck(): Promise<CheckRow> {
  const c = createCanvas(200, 120);
  ctx2d(c).fillStyle = 'rgba(0,0,0,0)';
  ctx2d(c).fillRect(0, 0, 200, 120);
  const png = new File([await c.convertToBlob({ type: 'image/png' })], 'transparent.png', { type: 'image/png' });
  const cfg = createDefaultConfig();
  cfg.content.text = '';
  let res: ExportResult | undefined;
  await runExport(
    [
      async () => ({
        file: png,
        input: 'png',
        config: cfg,
        meta: { fileName: png.name, index: 1 },
        options: { format: 'jpeg', quality: 0.9, suffix: '', maxEdge: null, keepExif: false, stripGps: true, target: 'zip', concurrency: 1 },
        logo: null,
      }),
    ],
    ['t'],
    1,
    { onProgress() {}, onResult: (_, r) => void (res = r) },
    new AbortController().signal,
  );
  if (!res || res.type !== 'done') return { name: '透明 PNG → JPG', ok: false, detail: '导出失败' };
  const bmp = await createImageBitmap(res.blob);
  const t = createCanvas(bmp.width, bmp.height);
  ctx2d(t).drawImage(bmp, 0, 0);
  const d = ctx2d(t).getImageData(100, 60, 1, 1).data;
  const ok = d[0] > 240 && d[1] > 240 && d[2] > 240;
  return { name: '透明 PNG → JPG', ok, detail: `透明处颜色 rgb(${d[0]},${d[1]},${d[2]})（应为白色）` };
}
