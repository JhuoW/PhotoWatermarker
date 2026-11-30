import { type ImageSource, createCanvas, ctx2d, releaseCanvas } from '../core/canvas';
import { BUILTIN_FAMILY, ensureFonts, fontStack } from '../core/fonts';
import type { FontRef } from '../core/types';
import { resizeTo } from '../core/canvas';

/** 主线程与 Worker 通用的检查函数 */

const GLYPHS = ['中', '文', '水', '印', '测'];

export interface GlyphResult {
  font: string;
  ok: boolean;
  detail: string;
}

/**
 * 中文"方块"检测：分别绘制几个不同汉字，若任意两个的像素完全相同（同一个缺字方块）或为空白，判定失败。
 */
export async function glyphCheck(ref: FontRef): Promise<GlyphResult> {
  await ensureFonts({ font: ref, weight: 400, italic: false }, GLYPHS.join(''));
  const hashes: string[] = [];
  let blank = 0;
  for (const ch of GLYPHS) {
    const c = createCanvas(80, 80);
    const x = ctx2d(c);
    x.fillStyle = '#000';
    x.font = `400 64px ${fontStack(ref)}`;
    x.textBaseline = 'middle';
    x.textAlign = 'center';
    x.fillText(ch, 40, 40);
    const d = x.getImageData(0, 0, 80, 80).data;
    let h = 0;
    let ink = 0;
    for (let i = 3; i < d.length; i += 4) {
      ink += d[i];
      h = (Math.imul(h, 31) + d[i]) | 0;
    }
    if (ink === 0) blank++;
    hashes.push(`${h}:${ink}`);
    releaseCanvas(c);
  }
  const distinct = new Set(hashes).size;
  const ok = blank === 0 && distinct === GLYPHS.length;
  return {
    font: ref.family,
    ok,
    detail: ok ? `${GLYPHS.join('')} 字形各不相同` : blank ? `${blank} 个字为空白` : `出现重复字形（疑似方块）：${distinct}/${GLYPHS.length} 种`,
  };
}

export function builtinRef(): FontRef {
  return { source: 'builtin', family: BUILTIN_FAMILY };
}

/**
 * 把图像缩放到 w×h 并取亮度"墨量"图（0 = 白，1 = 黑）。
 * 先按缩放倍率做高斯低通再降采样：否则细线网格等周期纹理会产生摩尔纹，且源分辨率不同摩尔纹也不同，
 * 比较的就不是"视觉比例"而是采样误差了。
 */
export function inkMap(src: ImageSource, w: number, h: number): Float32Array {
  const c = createCanvas(w, h);
  const x = ctx2d(c);
  x.fillStyle = '#fff';
  x.fillRect(0, 0, w, h);
  const { width: sw, height: sh } = 'naturalWidth' in src ? { width: src.naturalWidth, height: src.naturalHeight } : src;
  const k = Math.max(sw / w, sh / h);
  let lp: OffscreenCanvas | null = null;
  if (k > 1.5) {
    lp = createCanvas(sw, sh);
    const lx = ctx2d(lp);
    lx.fillStyle = '#fff';
    lx.fillRect(0, 0, sw, sh);
    lx.filter = `blur(${(k * 0.5).toFixed(2)}px)`;
    lx.drawImage(src, 0, 0);
  }
  const small = resizeTo(lp ?? src, w, h);
  x.drawImage(small, 0, 0, w, h);
  releaseCanvas(small);
  releaseCanvas(lp);
  const d = x.getImageData(0, 0, w, h).data;
  const out = new Float32Array(w * h);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) out[i] = 1 - (0.2126 * d[p] + 0.7152 * d[p + 1] + 0.0722 * d[p + 2]) / 255;
  releaseCanvas(c);
  return out;
}

export function pearson(a: Float32Array, b: Float32Array): number {
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < a.length; i++) {
    ma += a[i];
    mb += b[i];
  }
  ma /= a.length;
  mb /= b.length;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] - ma;
    const y = b[i] - mb;
    num += x * y;
    da += x * x;
    db += y * y;
  }
  return da && db ? num / Math.sqrt(da * db) : da === db ? 1 : 0;
}

export function mean(a: Float32Array): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i];
  return s / a.length;
}
