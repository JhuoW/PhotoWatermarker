/// 解码 Worker：生成缩略图、读取 EXIF、生成预览图。主线程不解码任何全尺寸图片。
import { createCanvas, ctx2d, sourceSize } from '../core/canvas';
import type { ExifMeta } from '../core/types';
import { closeSource, decodeOriented, resizeToMaxEdge } from './decode';
import { readExif } from './exif';
import { HEIC_HINT, type InputKind, sniffKind } from './formats';

export type DecodeRequest =
  | { id: number; kind: 'info'; file: Blob; thumbMax: number }
  | { id: number; kind: 'preview'; file: Blob; maxEdge: number; orientation?: number };

export type DecodeResponse =
  | { id: number; ok: true; kind: 'info'; width: number; height: number; input: InputKind; exif: ExifMeta; thumb: Blob }
  | { id: number; ok: true; kind: 'preview'; bitmap: ImageBitmap; width: number; height: number }
  | { id: number; ok: false; error: string; skipped?: boolean };

const scope = self as unknown as {
  postMessage(msg: DecodeResponse, transfer?: Transferable[]): void;
  onmessage: ((e: MessageEvent<DecodeRequest>) => void) | null;
};

let chain: Promise<void> = Promise.resolve();
let latestPreview = -1;

scope.onmessage = (e) => {
  const req = e.data;
  if (req.kind === 'preview') latestPreview = req.id;
  // 串行处理，避免同时解码多张大图撑爆内存
  chain = chain.then(() => handle(req)).catch(() => undefined);
};

async function handle(req: DecodeRequest): Promise<void> {
  if (req.kind === 'preview' && req.id !== latestPreview) {
    scope.postMessage({ id: req.id, ok: false, error: 'superseded', skipped: true });
    return;
  }
  try {
    if (req.kind === 'info') {
      const input = await sniffKind(req.file);
      const exif = await readExif(req.file);
      let src;
      try {
        src = await decodeOriented(req.file, exif.orientation);
      } catch {
        throw new Error(input === 'heic' ? HEIC_HINT : '无法解码该图片（仅支持 JPG / PNG / WebP）');
      }
      const { width, height } = sourceSize(src);
      const small = resizeToMaxEdge(src, req.thumbMax);
      const c = createCanvas(sourceSize(small).width, sourceSize(small).height);
      const x = ctx2d(c);
      x.fillStyle = '#fff';
      x.fillRect(0, 0, c.width, c.height);
      x.drawImage(small, 0, 0);
      const thumb = await c.convertToBlob({ type: 'image/jpeg', quality: 0.82 });
      if (small !== src) closeSource(small);
      closeSource(src);
      scope.postMessage({ id: req.id, ok: true, kind: 'info', width, height, input, exif, thumb });
    } else {
      const src = await decodeOriented(req.file, req.orientation);
      const { width, height } = sourceSize(src);
      const small = resizeToMaxEdge(src, req.maxEdge);
      let bitmap: ImageBitmap;
      if (small instanceof ImageBitmap) bitmap = small;
      else if (small instanceof OffscreenCanvas) bitmap = small.transferToImageBitmap();
      else bitmap = await createImageBitmap(small);
      if (small !== src) closeSource(src);
      scope.postMessage({ id: req.id, ok: true, kind: 'preview', bitmap, width, height }, [bitmap]);
    }
  } catch (err) {
    scope.postMessage({ id: req.id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
}
