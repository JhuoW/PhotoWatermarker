import { type Ctx2D, createCanvas, ctx2d, hexToRgba, releaseCanvas, resizeTo } from './canvas';
import { cssFont, fontEpoch } from './fonts';
import { DEG } from './layout';
import type { CommonParams, Pct, Rect, WatermarkContent } from './types';

/**
 * "水印单元" = 多行文字块 + 可选 Logo（在文字左/右/上/下）。
 * - 度量：在固定参考字号 REF 下测量，再按字号线性缩放 → 排版与分辨率无关，
 *   同一配置在 800px 和 6000px 的图上得到完全成比例的布局。
 * - 绘制：先把单元连同描边/阴影/浮雕预渲染为精灵，平铺时只做 drawImage + 旋转。
 */

export type Align = 'left' | 'center' | 'right';

const REF = 200;
/** 精灵单边上限，超过时降分辨率绘制再放大，避免超出浏览器画布限制 */
const MAX_DIM = 12000;
/** 低于此字号的文字使用超采样渲染 */
const SMALL_TEXT_PX = 14;

let measureCtx: OffscreenCanvasRenderingContext2D | null = null;
function mctx(): OffscreenCanvasRenderingContext2D {
  measureCtx ??= new OffscreenCanvas(1, 1).getContext('2d')!;
  return measureCtx;
}
const hasLetterSpacing = (ctx: Ctx2D) => 'letterSpacing' in ctx;

const widthCache = new Map<string, number>();

function lineWidthAtRef(content: WatermarkContent, line: string): number {
  if (!line) return 0;
  const font = cssFont(content, REF);
  const ls = content.letterSpacing * REF;
  // fontEpoch：字体加载完成后缓存自动失效，避免缓存到回退字体的宽度
  const key = `${fontEpoch()}|${font}|${ls}|${line}`;
  const hit = widthCache.get(key);
  if (hit !== undefined) return hit;
  const ctx = mctx();
  ctx.font = font;
  let w: number;
  if (ls === 0) {
    if (hasLetterSpacing(ctx)) ctx.letterSpacing = '0px';
    w = ctx.measureText(line).width;
  } else if (hasLetterSpacing(ctx)) {
    ctx.letterSpacing = `${ls}px`;
    w = ctx.measureText(line).width - ls; // 末字符后的字距不计入
    ctx.letterSpacing = '0px';
  } else {
    const chars = Array.from(line);
    w = chars.reduce((s, ch) => s + ctx.measureText(ch).width, 0) + ls * (chars.length - 1);
  }
  if (widthCache.size > 4000) widthCache.clear();
  widthCache.set(key, w);
  return w;
}

function drawLine(ctx: Ctx2D, line: string, x: number, y: number, ls: number, mode: 'fill' | 'stroke'): void {
  if (!line) return;
  if (ls === 0 || hasLetterSpacing(ctx)) {
    if (hasLetterSpacing(ctx)) ctx.letterSpacing = `${ls}px`;
    if (mode === 'fill') ctx.fillText(line, x, y);
    else ctx.strokeText(line, x, y);
    return;
  }
  let cx = x;
  for (const ch of Array.from(line)) {
    if (mode === 'fill') ctx.fillText(ch, cx, y);
    else ctx.strokeText(ch, cx, y);
    cx += ctx.measureText(ch).width + ls;
  }
}

export interface SpriteOptions {
  align?: Align;
  /** 精灵最终绘制时的基础旋转（canvas 弧度），用于让阴影/浮雕光照方向在屏幕上保持一致 */
  baseAngle?: number;
  /** 覆盖通用颜色（如印章、信息条） */
  color?: string;
  /** 不应用描边/阴影/浮雕（如信息条里的说明文字） */
  plain?: boolean;
}

export interface Sprite {
  /** 单元尺寸（不含外扩） */
  w: number;
  h: number;
  /** 以 (x, y) 为中心绘制；angle 为 canvas 弧度；在当前变换之上叠加 */
  draw(ctx: Ctx2D, x: number, y: number, angle?: number): void;
}

export interface UnitPainter {
  readonly lines: string[];
  readonly empty: boolean;
  /** 单元尺寸（不含描边/阴影外扩），按字号线性缩放。Logo 模式下 size 参数为 Logo 高度 */
  measure(size: number): { w: number; h: number };
  /** 单元宽度恰为 width 时的字号 */
  fontPxForWidth(width: number): number;
  /** 单元高度恰为 height 时的字号 */
  fontPxForHeight(height: number): number;
  sprite(size: number, opts?: SpriteOptions): Sprite;
  /** 释放所有缓存的精灵画布 */
  dispose(): void;
}

export interface UnitOptions {
  logo?: ImageBitmap | null;
  /** text：文字（按内容设置组合 Logo）；logo：只有 Logo（Logo 类样式） */
  mode?: 'text' | 'logo';
}

const EMPTY_SPRITE: Sprite = { w: 0, h: 0, draw() {} };

interface UnitLayout {
  w: number;
  h: number;
  text: Rect | null;
  logo: Rect | null;
}

export function createUnitPainter(
  lines: string[],
  content: WatermarkContent,
  common: CommonParams,
  px: (v: Pct) => number,
  opts: UnitOptions = {},
): UnitPainter {
  const mode = opts.mode ?? 'text';
  const logoBmp = opts.logo ?? null;
  const logoCfg = content.logo;
  const aspect = logoBmp && logoBmp.height > 0 ? logoBmp.width / logoBmp.height : 1;
  const textLines = mode === 'logo' ? [] : lines;
  const textEmpty = textLines.every((l) => l.trim() === '');
  const combine = mode === 'text' && logoBmp && logoCfg && logoCfg.combine !== 'none' ? logoCfg.combine : null;
  const tint = !!logoCfg?.tint;

  const refWidths = textLines.map((l) => lineWidthAtRef(content, l));
  const refW = Math.max(0, ...refWidths);
  const n = Math.max(1, textLines.length);

  // ---- 每 1px 字号下的版式（之后线性缩放） ----
  const tW = textEmpty ? 0 : refW / REF;
  const tH = textEmpty ? 0 : (n - 1) * content.lineHeight + 1;
  let per: UnitLayout;
  if (mode === 'logo') {
    per = logoBmp ? { w: aspect, h: 1, text: null, logo: { x: 0, y: 0, w: aspect, h: 1 } } : { w: 0, h: 0, text: null, logo: null };
  } else if (!combine) {
    per = { w: tW, h: tH, text: textEmpty ? null : { x: 0, y: 0, w: tW, h: tH }, logo: null };
  } else {
    const lH = logoCfg!.scale;
    const lW = lH * aspect;
    const g = textEmpty ? 0 : logoCfg!.gap;
    if (textEmpty) {
      per = { w: lW, h: lH, text: null, logo: { x: 0, y: 0, w: lW, h: lH } };
    } else if (combine === 'left' || combine === 'right') {
      const W = lW + g + tW;
      const H = Math.max(lH, tH);
      const logoX = combine === 'left' ? 0 : tW + g;
      const textX = combine === 'left' ? lW + g : 0;
      per = { w: W, h: H, logo: { x: logoX, y: (H - lH) / 2, w: lW, h: lH }, text: { x: textX, y: (H - tH) / 2, w: tW, h: tH } };
    } else {
      const W = Math.max(lW, tW);
      const H = lH + g + tH;
      const ax = (w: number) => (content.align === 'left' ? 0 : content.align === 'right' ? W - w : (W - w) / 2);
      const logoY = combine === 'top' ? 0 : tH + g;
      const textY = combine === 'top' ? lH + g : 0;
      per = { w: W, h: H, logo: { x: ax(lW), y: logoY, w: lW, h: lH }, text: { x: ax(tW), y: textY, w: tW, h: tH } };
    }
  }
  const scaleRect = (r: Rect | null, k: number): Rect | null => (r ? { x: r.x * k, y: r.y * k, w: r.w * k, h: r.h * k } : null);
  const layout = (size: number): UnitLayout => ({
    w: per.w * size,
    h: per.h * size,
    text: scaleRect(per.text, size),
    logo: scaleRect(per.logo, size),
  });

  const empty = per.w <= 0 || per.h <= 0;
  const cache = new Map<string, { sprite: Sprite; canvas: OffscreenCanvas }>();
  const logoCache = new Map<string, OffscreenCanvas>();

  /** 先把 Logo 高质量缩放到目标像素尺寸（避免大比例缩小时混叠），按需单色化 */
  function logoImage(w: number, h: number, color: string | null): OffscreenCanvas | null {
    if (!logoBmp) return null;
    const key = `${Math.round(w)}x${Math.round(h)}|${color ?? ''}`;
    let c = logoCache.get(key);
    if (!c) {
      c = resizeTo(logoBmp, w, h);
      if (color) {
        const x = ctx2d(c);
        x.globalCompositeOperation = 'source-in';
        x.fillStyle = color;
        x.fillRect(0, 0, c.width, c.height);
      }
      logoCache.set(key, c);
    }
    return c;
  }

  function paintText(ctx: Ctx2D, fontPx: number, ox: number, oy: number, blockW: number, align: Align, color: string, plain: boolean) {
    const k = fontPx / REF;
    const step = fontPx * content.lineHeight;
    const ls = content.letterSpacing * fontPx;
    ctx.font = cssFont(content, fontPx);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    const each = (m: 'fill' | 'stroke') => {
      textLines.forEach((line, i) => {
        const w = refWidths[i] * k;
        const x = ox + (align === 'left' ? 0 : align === 'center' ? (blockW - w) / 2 : blockW - w);
        drawLine(ctx, line, x, oy + fontPx / 2 + i * step, ls, m);
      });
    };
    const sw = common.stroke.enabled && !plain ? px(common.stroke.width) : 0;
    if (common.fill === 'hollow' && !plain) {
      ctx.lineWidth = sw > 0 ? sw : Math.max(1, fontPx * 0.04);
      ctx.strokeStyle = color;
      each('stroke');
      return;
    }
    if (sw > 0) {
      ctx.lineWidth = sw * 2; // 外侧可见宽度 = sw
      ctx.strokeStyle = common.stroke.color;
      each('stroke');
    }
    ctx.fillStyle = color;
    each('fill');
  }

  function paintBody(ctx: Ctx2D, size: number, ox: number, oy: number, align: Align, color: string, plain: boolean, devScale: number) {
    const L = layout(size);
    if (L.logo) {
      const img = logoImage(L.logo.w * devScale, L.logo.h * devScale, tint ? color : null);
      if (img) ctx.drawImage(img, ox + L.logo.x, oy + L.logo.y, L.logo.w, L.logo.h);
    }
    if (L.text) paintText(ctx, size, ox + L.text.x, oy + L.text.y, L.text.w, align, color, plain);
  }

  /** 屏幕空间偏移 → 精灵空间偏移（抵消精灵绘制时的旋转） */
  const unrotate = (dx: number, dy: number, th: number) => ({
    x: dx * Math.cos(th) + dy * Math.sin(th),
    y: -dx * Math.sin(th) + dy * Math.cos(th),
  });

  function buildSprite(size: number, o: SpriteOptions): { sprite: Sprite; canvas: OffscreenCanvas } | null {
    const align = o.align ?? content.align;
    const color = o.color ?? common.color;
    const plain = !!o.plain;
    const th = o.baseAngle ?? 0;
    const { w, h } = layout(size);
    if (w <= 0 || h <= 0) return null;
    const fontPx = size;

    const hollow = common.fill === 'hollow' && !plain;
    const sw = common.stroke.enabled && !plain ? px(common.stroke.width) : 0;
    const shadowOn = common.shadow.enabled && !plain;
    const effectOn = common.effect.kind !== 'none' && !plain;
    const blur = shadowOn ? px(common.shadow.blur) : 0;
    const sOff = shadowOn ? unrotate(px(common.shadow.offsetX), px(common.shadow.offsetY), th) : { x: 0, y: 0 };
    const depth = effectOn ? Math.max(0.5, px(common.effect.depth)) : 0;
    const strokeExt = hollow ? (sw > 0 ? sw : fontPx * 0.04) / 2 : sw;
    const pad = Math.ceil(fontPx * 0.3 + strokeExt + blur * 1.5 + Math.hypot(sOff.x, sOff.y) + depth + 2);

    // 渲染倍率：
    //  - 超大精灵降分辨率绘制，绘制时再放大（避免超出画布上限）
    //  - 很小的字（<14px）先按 2–4 倍渲染再高质量缩小（超采样）：浏览器对小字号会做字形对齐，
    //    直接渲染会与大图上的同一水印在粗细/字形上不成比例
    const fullW = w + pad * 2;
    const fullH = h + pad * 2;
    const ss = fontPx < SMALL_TEXT_PX ? Math.min(4, SMALL_TEXT_PX / fontPx) : 1;
    const scale = Math.min(ss, MAX_DIM / Math.max(fullW, fullH));
    const cw = Math.ceil(fullW * scale);
    const ch = Math.ceil(fullH * scale);

    const body = createCanvas(cw, ch);
    const bctx = ctx2d(body);
    bctx.imageSmoothingQuality = 'high';
    bctx.scale(scale, scale);
    paintBody(bctx, size, pad, pad, align, color, plain, scale);

    let composed = body;
    if (effectOn) {
      // 浮雕：朝光一侧亮边、背光一侧暗边；雕刻则相反
      const la = common.effect.lightAngle * DEG;
      const l = unrotate(Math.cos(la) * depth, -Math.sin(la) * depth, th);
      const sign = common.effect.kind === 'emboss' ? 1 : -1;
      const a = common.effect.strength;
      const tinted = (rgba: string) => {
        const t = createCanvas(cw, ch);
        const tc = ctx2d(t);
        tc.drawImage(body, 0, 0);
        tc.globalCompositeOperation = 'source-in';
        tc.fillStyle = rgba;
        tc.fillRect(0, 0, cw, ch);
        return t;
      };
      const light = tinted(`rgba(255,255,255,${a})`);
      const dark = tinted(`rgba(0,0,0,${a})`);
      const e = createCanvas(cw, ch);
      const ec = ctx2d(e);
      ec.drawImage(dark, -sign * l.x * scale, -sign * l.y * scale);
      ec.drawImage(light, sign * l.x * scale, sign * l.y * scale);
      ec.drawImage(body, 0, 0);
      releaseCanvas(light);
      releaseCanvas(dark);
      releaseCanvas(body);
      composed = e;
    }
    let final = composed;
    if (shadowOn) {
      const s = createCanvas(cw, ch);
      const sc = ctx2d(s);
      sc.shadowColor = hexToRgba(common.shadow.color, common.shadow.opacity);
      sc.shadowBlur = blur * scale;
      sc.shadowOffsetX = sOff.x * scale;
      sc.shadowOffsetY = sOff.y * scale;
      sc.drawImage(composed, 0, 0);
      releaseCanvas(composed);
      final = s;
    }

    // 超采样的精灵缩回 1 倍（逐级减半，保证抗锯齿质量）
    let eff = scale;
    if (scale > 1) {
      const down = resizeTo(final, fullW, fullH);
      releaseCanvas(final);
      final = down;
      eff = down.width / fullW;
    }
    const inv = 1 / eff;
    // 单元中心在精灵画布中的位置（pad 取整后可能与画布中心有亚像素偏差）
    const cx = (pad + w / 2) * eff;
    const cy = (pad + h / 2) * eff;
    const sprite: Sprite = {
      w,
      h,
      draw(ctx, x, y, angle = 0) {
        const prev = ctx.getTransform();
        const c = Math.cos(angle) * inv;
        const s = Math.sin(angle) * inv;
        ctx.transform(c, s, -s, c, x, y);
        ctx.drawImage(final, -cx, -cy);
        ctx.setTransform(prev);
      },
    };
    return { sprite, canvas: final };
  }

  return {
    lines: textLines,
    empty,
    measure: (size) => ({ w: per.w * size, h: per.h * size }),
    fontPxForWidth: (width) => (per.w > 0 ? width / per.w : 0),
    fontPxForHeight: (height) => (per.h > 0 ? height / per.h : 0),
    sprite(size, o = {}) {
      if (empty || !(size > 0.5)) return EMPTY_SPRITE;
      const key = [size.toFixed(3), o.align, o.baseAngle?.toFixed(5), o.color, o.plain].join('|');
      let hit = cache.get(key);
      if (!hit) {
        const built = buildSprite(size, o);
        if (!built) return EMPTY_SPRITE;
        hit = built;
        cache.set(key, hit);
      }
      return hit.sprite;
    },
    dispose() {
      for (const { canvas } of cache.values()) releaseCanvas(canvas);
      for (const c of logoCache.values()) releaseCanvas(c);
      cache.clear();
      logoCache.clear();
    },
  };
}
