export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
/** 有宽高的图像源 */
export type ImageSource = ImageBitmap | HTMLCanvasElement | OffscreenCanvas | HTMLImageElement;

export function createCanvas(w: number, h: number): OffscreenCanvas {
  return new OffscreenCanvas(Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h)));
}

export function ctx2d(c: AnyCanvas): Ctx2D {
  const ctx = c.getContext('2d') as Ctx2D | null;
  if (!ctx) throw new Error('无法创建 Canvas 2D 上下文（图片可能超出浏览器画布尺寸上限）');
  return ctx;
}

/** 立即释放画布占用的像素内存 */
export function releaseCanvas(c: AnyCanvas | null | undefined): void {
  if (!c) return;
  c.width = 0;
  c.height = 0;
}

export function sourceSize(src: ImageSource): { width: number; height: number } {
  if ('naturalWidth' in src) return { width: src.naturalWidth, height: src.naturalHeight };
  return { width: src.width, height: src.height };
}

/**
 * 高质量缩放到 tw×th。大比例缩小时逐级减半：浏览器单步 drawImage 缩小几十倍会混叠（出现噪点、细线消失）。
 */
export function resizeTo(src: ImageSource, tw: number, th: number): OffscreenCanvas {
  tw = Math.max(1, Math.round(tw));
  th = Math.max(1, Math.round(th));
  const { width: w, height: h } = sourceSize(src);
  let cur: ImageSource = src;
  let cw = w;
  let ch = h;
  const temps: OffscreenCanvas[] = [];
  while (cw / 2 >= tw && ch / 2 >= th) {
    const nw = Math.ceil(cw / 2);
    const nh = Math.ceil(ch / 2);
    const c = createCanvas(nw, nh);
    const x = ctx2d(c);
    x.imageSmoothingQuality = 'high';
    x.drawImage(cur, 0, 0, nw, nh);
    temps.push(c);
    cur = c;
    cw = nw;
    ch = nh;
  }
  const out = createCanvas(tw, th);
  const x = ctx2d(out);
  x.imageSmoothingQuality = 'high';
  x.drawImage(cur, 0, 0, tw, th);
  for (const t of temps) releaseCanvas(t);
  return out;
}

export function hexToRgba(hex: string, alpha = 1): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  const n = m ? parseInt(m[1], 16) : 0;
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}
