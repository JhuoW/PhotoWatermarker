import { getStyleOrDefault } from '../styles/registry';
import type { AnyStyle, Frame } from '../styles/types';
import { type AnyCanvas, type ImageSource, createCanvas, ctx2d, releaseCanvas, sourceSize } from './canvas';
import { applyMaskToLayer, compositeLayer, lumaMask } from './composite';
import { ensureFonts } from './fonts';
import { createRng } from './rng';
import { type ParamSchema, sanitizeParams } from './schema';
import type { CommonParams, ImageMeta, WatermarkConfig } from './types';
import { type UnitOptions, type UnitPainter, createUnitPainter } from './unit';
import { resolveLines } from './variables';

export interface RenderEnv {
  meta: ImageMeta;
  logo?: ImageBitmap | null;
  now?: Date;
  /** 预览时缓存亮度遮罩；key 需能区分不同图片 */
  maskCache?: Map<string, Uint8Array>;
  maskKey?: string;
  /** 透明区域的底色：导出 JPG 时为白色，否则透明 PNG 的透明处会变黑 */
  matte?: string;
}

/** 样式声明不使用的通用参数组 → 回到中性值 */
export function effectiveCommon(style: AnyStyle, c: CommonParams): CommonParams {
  const un = new Set(style.unused ?? []);
  if (un.size === 0) return c;
  return {
    ...c,
    opacity: un.has('opacity') ? 1 : c.opacity,
    blendMode: un.has('blend') ? 'normal' : c.blendMode,
    layer: un.has('layer') ? { ...c.layer, mode: 'over' } : c.layer,
    fill: un.has('fill') ? 'solid' : c.fill,
    stroke: un.has('stroke') ? { ...c.stroke, enabled: false } : c.stroke,
    shadow: un.has('shadow') ? { ...c.shadow, enabled: false } : c.shadow,
    effect: un.has('effect') ? { ...c.effect, kind: 'none' } : c.effect,
    jitter: un.has('jitter') ? { ...c.jitter, enabled: false } : c.jitter,
  };
}

/** 样式的 text 类参数也要参与字体加载（如印章中心文字） */
function extraTexts(style: AnyStyle, params: Record<string, unknown>): string {
  return Object.entries(style.schema as ParamSchema)
    .filter(([, d]) => d.type === 'text')
    .map(([k]) => String(params[k] ?? ''))
    .join('\n');
}

/**
 * 预览与导出唯一调用的渲染入口。
 * 预览传入缩小后的图、导出传入原图；所有尺寸按"%短边"换算，因此视觉比例一致。
 */
export async function renderImage(out: AnyCanvas, src: ImageSource, cfg: WatermarkConfig, env: RenderEnv): Promise<void> {
  const style = getStyleOrDefault(cfg.style.id);
  const params = sanitizeParams(style.schema, cfg.style.params);
  const common = effectiveCommon(style, cfg.common);
  const config: WatermarkConfig = { ...cfg, style: { id: style.id, params }, common };
  const { width: iw, height: ih } = sourceSize(src);
  const short = Math.min(iw, ih);
  const px = (v: number) => (v / 100) * short;
  const lines = resolveLines(cfg.content.text, env.meta, env.now);

  await ensureFonts(cfg.content, `${lines.join('\n')}\n${extraTexts(style, params)}`);

  // ---- 以下全部同步执行，画布上不会出现半成品 ----
  const frame: Frame = style.frame?.({ width: iw, height: ih }, params, px) ?? {
    width: iw,
    height: ih,
    imageRect: { x: 0, y: 0, w: iw, h: ih },
  };
  const W = Math.round(frame.width);
  const H = Math.round(frame.height);
  if (out.width !== W) out.width = W;
  if (out.height !== H) out.height = H;
  const base = ctx2d(out);
  base.setTransform(1, 0, 0, 1, 0, 0);
  base.globalAlpha = 1;
  base.globalCompositeOperation = 'source-over';
  base.imageSmoothingEnabled = true;
  base.imageSmoothingQuality = 'high';
  if (frame.background || env.matte) {
    base.clearRect(0, 0, W, H);
    if (env.matte) {
      base.fillStyle = env.matte;
      base.fillRect(0, 0, W, H);
    }
    if (frame.background) {
      base.fillStyle = frame.background;
      base.fillRect(0, 0, W, H);
    }
  } else {
    base.clearRect(0, 0, W, H);
  }
  const r = frame.imageRect;
  base.drawImage(src, r.x, r.y, r.w, r.h);

  const layer = createCanvas(W, H);
  const lctx = ctx2d(layer);
  const rng = createRng(common.jitter.seed, env.meta.fileName);
  const painters: UnitPainter[] = [];
  const logo = env.logo ?? null;
  const makeUnit = (ls: string[], opts?: UnitOptions) => {
    const p = createUnitPainter(ls, config.content, common, px, opts);
    painters.push(p);
    return p;
  };
  // 主单元：文字（按内容设置组合 Logo）；Logo 单元：Logo 类样式使用
  const unit = makeUnit(lines, { logo, mode: 'text' });
  const logoUnit = logo ? makeUnit([], { logo, mode: 'logo' }) : null;
  try {
    style.render({
      ctx: lctx,
      base,
      image: src,
      size: { width: W, height: H },
      imageRect: r,
      config,
      params,
      px,
      lines,
      unit,
      rng,
      jitter: common.jitter.enabled ? { angle: common.jitter.angle, offset: px(common.jitter.offset), rng } : undefined,
      logo,
      logoUnit,
      makeUnit,
    });

    if (common.layer.mode === 'under' && common.layer.method === 'luma-mask') {
      const { threshold, softness, feather } = common.layer;
      // 遮罩取自输出画布（含信息条等样式绘制的底座），所以键里要包含样式参数
      const key = env.maskKey
        ? `${env.maskKey}|${W}x${H}|${threshold}|${softness}|${feather}|${style.id}|${JSON.stringify(params)}|${env.matte ?? ''}`
        : '';
      let mask = key ? env.maskCache?.get(key) : undefined;
      if (!mask) {
        const data = base.getImageData(0, 0, W, H).data;
        mask = lumaMask(data, W, H, threshold, softness, px(feather));
        if (key && env.maskCache) {
          if (env.maskCache.size > 6) env.maskCache.clear();
          env.maskCache.set(key, mask);
        }
      }
      applyMaskToLayer(lctx, mask, W, H);
    }
    compositeLayer(base, layer, common);
  } finally {
    for (const p of painters) p.dispose();
    releaseCanvas(layer);
  }
}
