import type { Ctx2D } from './canvas';
import type { BlendMode, CommonParams } from './types';

const BLEND_OP: Record<BlendMode, GlobalCompositeOperation> = {
  normal: 'source-over',
  multiply: 'multiply',
  screen: 'screen',
  overlay: 'overlay',
  difference: 'difference',
};

/** 把水印图层合成到输出画布：统一不透明度 + 混合模式（"衬于下方·multiply" 强制 multiply） */
export function compositeLayer(base: Ctx2D, layer: OffscreenCanvas, common: CommonParams): void {
  const under = common.layer.mode === 'under';
  const op = under && common.layer.method === 'multiply' ? 'multiply' : BLEND_OP[common.blendMode] ?? 'source-over';
  base.save();
  base.setTransform(1, 0, 0, 1, 0, 0);
  base.globalAlpha = Math.min(1, Math.max(0, common.opacity));
  base.globalCompositeOperation = op;
  base.drawImage(layer, 0, 0);
  base.restore();
}

/**
 * 亮度遮罩 m ∈ [0,255]：亮度高于阈值处为 255（显示水印），阈值附近 smoothstep 过渡，再做空间羽化。
 * 输入是输出画布（已画好原图/信息条底色）的像素。
 */
export function lumaMask(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  threshold: number,
  softness: number,
  featherPx: number,
): Uint8Array {
  const t = (threshold / 100) * 255;
  const s = (softness / 100) * 255;
  const lo = t - s;
  const hi = t + s;
  // 查表：亮度 0–255 → 遮罩值
  const lut = new Uint8Array(256);
  for (let L = 0; L < 256; L++) {
    let m: number;
    if (hi - lo < 1e-6) m = L >= t ? 1 : 0;
    else {
      const x = Math.min(1, Math.max(0, (L - lo) / (hi - lo)));
      m = x * x * (3 - 2 * x);
    }
    lut[L] = Math.round(m * 255);
  }
  const n = width * height;
  const mask = new Uint8Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    // Rec.709 亮度（整数近似）
    const L = (rgba[p] * 54 + rgba[p + 1] * 183 + rgba[p + 2] * 19) >> 8;
    mask[i] = lut[L];
  }
  const r = Math.round(featherPx);
  return r >= 1 ? boxBlur(mask, width, height, r) : mask;
}

/** 可分离盒式模糊（水平 + 垂直各一遍），不依赖 ctx.filter，各浏览器结果一致 */
export function boxBlur(src: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const tmp = new Uint8Array(src.length);
  const out = new Uint8Array(src.length);
  const win = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = 0;
    for (let k = -r; k <= r; k++) sum += src[row + Math.min(w - 1, Math.max(0, k))];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = (sum / win + 0.5) | 0;
      sum += src[row + Math.min(w - 1, x + r + 1)] - src[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let k = -r; k <= r; k++) sum += tmp[Math.min(h - 1, Math.max(0, k)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = (sum / win + 0.5) | 0;
      sum += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

/** 图层 alpha ×= 遮罩 */
export function applyMaskToLayer(layerCtx: Ctx2D, mask: Uint8Array, width: number, height: number): void {
  const img = layerCtx.getImageData(0, 0, width, height);
  const d = img.data;
  for (let i = 0, p = 3; i < mask.length; i++, p += 4) {
    if (d[p] !== 0) d[p] = (d[p] * mask[i] + 127) / 255;
  }
  layerCtx.putImageData(img, 0, 0);
}
