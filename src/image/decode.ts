import { type ImageSource, createCanvas, ctx2d, releaseCanvas, resizeTo, sourceSize } from '../core/canvas';

/** 主线程与 Worker 通用的解码工具 */

/** 在 JPEG 的 SOI 之后插入一段 EXIF（APP1），只含 Orientation 标签 */
function withOrientation(jpeg: Uint8Array, orientation: number): Uint8Array {
  const tiff = [
    0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, // 大端 TIFF 头，IFD0 偏移 8
    0x00, 0x01, // 1 个条目
    0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, orientation, 0x00, 0x00, // Orientation SHORT
    0x00, 0x00, 0x00, 0x00, // 无下一个 IFD
  ];
  const payload = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00, ...tiff]; // "Exif\0\0"
  const len = payload.length + 2;
  const app1 = [0xff, 0xe1, len >> 8, len & 0xff, ...payload];
  const out = new Uint8Array(jpeg.length + app1.length);
  out.set(jpeg.subarray(0, 2), 0);
  out.set(app1, 2);
  out.set(jpeg.subarray(2), 2 + app1.length);
  return out;
}

let autoOrient: Promise<boolean> | null = null;

/** 浏览器解码时是否会自动按 EXIF 方向旋转（用一张 orientation=6 的 2×1 小图实测） */
export function browserAutoOrients(): Promise<boolean> {
  autoOrient ??= (async () => {
    try {
      const c = createCanvas(2, 1);
      const x = ctx2d(c);
      x.fillStyle = '#f00';
      x.fillRect(0, 0, 2, 1);
      const blob = await c.convertToBlob({ type: 'image/jpeg' });
      const jpg = new Uint8Array(await blob.arrayBuffer());
      const bmp = await createImageBitmap(new Blob([withOrientation(jpg, 6) as BlobPart], { type: 'image/jpeg' }));
      const ok = bmp.width === 1 && bmp.height === 2;
      bmp.close();
      return ok;
    } catch {
      return true;
    }
  })();
  return autoOrient;
}

/** 按 EXIF 方向手动矫正（仅在浏览器不自动矫正时使用） */
export function applyOrientation(src: ImageBitmap, o: number): OffscreenCanvas {
  const w = src.width;
  const h = src.height;
  const swap = o >= 5 && o <= 8;
  const c = createCanvas(swap ? h : w, swap ? w : h);
  const x = ctx2d(c);
  const T: Record<number, [number, number, number, number, number, number]> = {
    2: [-1, 0, 0, 1, w, 0],
    3: [-1, 0, 0, -1, w, h],
    4: [1, 0, 0, -1, 0, h],
    5: [0, 1, 1, 0, 0, 0],
    6: [0, 1, -1, 0, h, 0],
    7: [0, -1, -1, 0, h, w],
    8: [0, -1, 1, 0, 0, w],
  };
  const t = T[o];
  if (t) x.setTransform(...t);
  x.drawImage(src, 0, 0);
  return c;
}

/** 解码并保证方向正确（手机竖拍不会变横） */
export async function decodeOriented(blob: Blob, orientation?: number): Promise<ImageBitmap | OffscreenCanvas> {
  const bmp = await createImageBitmap(blob);
  if (orientation && orientation > 1 && orientation <= 8 && !(await browserAutoOrients())) {
    const c = applyOrientation(bmp, orientation);
    bmp.close();
    return c;
  }
  return bmp;
}

/** 高质量缩小：先逐级减半再最终缩放；不放大 */
export function resizeToMaxEdge(src: ImageSource, maxEdge: number): ImageSource {
  const { width: w, height: h } = sourceSize(src);
  const k = maxEdge / Math.max(w, h);
  if (!(k < 1)) return src;
  return resizeTo(src, Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
}

export { resizeTo };

export function closeSource(src: ImageSource | null | undefined): void {
  if (!src) return;
  if (typeof ImageBitmap !== 'undefined' && src instanceof ImageBitmap) src.close();
  else if (typeof OffscreenCanvas !== 'undefined' && src instanceof OffscreenCanvas) releaseCanvas(src);
}
