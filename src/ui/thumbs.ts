import { createCanvas, releaseCanvas } from '../core/canvas';
import { renderImage } from '../core/render';
import type { WatermarkConfig } from '../core/types';
import { renderSample } from '../image/samples';
import { getStyleOrDefault } from '../styles/registry';

/**
 * 样式卡片 / 预设缩略图。
 * 问题：按真实参数渲染到 200px 宽的小图上，18% 不透明度、5px 的字几乎看不见。
 * 做法：
 *  - 2 倍分辨率渲染（卡片显示约 160px 宽）
 *  - 按水印颜色自动选择明 / 暗底图，保证对比度
 *  - 不透明度至少提高到 55%（只影响缩略图；悬停卡片时主预览显示真实效果）
 */
export const THUMB_W = 336;
export const THUMB_H = 224;

let light: OffscreenCanvas | null = null;
let dark: OffscreenCanvas | null = null;

function luminance(hex: string): number {
  const n = parseInt(hex.replace('#', ''), 16) || 0;
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
}

function sceneFor(cfg: WatermarkConfig): OffscreenCanvas {
  const style = getStyleOrDefault(cfg.style.id);
  const usesColor = !style.unused?.includes('color');
  const wantDark = usesColor && cfg.common.blendMode !== 'overlay' && luminance(cfg.common.color) > 0.62;
  if (wantDark) return (dark ??= renderSample({ name: 'thumb', width: THUMB_W, height: THUMB_H, kind: 'thumb-dark' }));
  return (light ??= renderSample({ name: 'thumb', width: THUMB_W, height: THUMB_H, kind: 'thumb-light' }));
}

/** 缩略图短边 224px：1% 短边 ≈ 2.2px。浮雕深度、阴影等细节在这个尺寸下不足 1px，需要设下限才看得出效果 */
const atLeastPx = (pct: number, minPx: number) => Math.max(pct, (minPx / THUMB_H) * 100);

export function thumbConfig(cfg: WatermarkConfig): WatermarkConfig {
  const style = getStyleOrDefault(cfg.style.id);
  if (style.unused?.includes('opacity')) return cfg;
  const c = cfg.common;
  return {
    ...cfg,
    common: {
      ...c,
      opacity: Math.max(c.opacity, 0.55),
      effect: { ...c.effect, depth: atLeastPx(c.effect.depth, 1.6), strength: Math.max(c.effect.strength, 0.9) },
      shadow: { ...c.shadow, blur: atLeastPx(c.shadow.blur, 2), offsetX: Math.sign(c.shadow.offsetX) * atLeastPx(Math.abs(c.shadow.offsetX), 1.2), offsetY: Math.sign(c.shadow.offsetY) * atLeastPx(Math.abs(c.shadow.offsetY), 1.2) },
    },
  };
}

/** 渲染到可见画布；token 用于丢弃过期结果（先离屏渲染，仍是最新请求时才贴上） */
export async function renderThumb(
  canvas: HTMLCanvasElement,
  cfg: WatermarkConfig,
  logo: ImageBitmap | null,
  isLatest: () => boolean,
): Promise<void> {
  const off = createCanvas(1, 1);
  try {
    const c = thumbConfig(cfg);
    await renderImage(off, sceneFor(c), c, { meta: { fileName: 'IMG_0001.jpg', index: 1 }, logo });
    if (!isLatest()) return;
    canvas.width = off.width;
    canvas.height = off.height;
    canvas.getContext('2d')?.drawImage(off, 0, 0);
  } catch {
    /* 缩略图失败不影响主流程 */
  } finally {
    releaseCanvas(off);
  }
}
