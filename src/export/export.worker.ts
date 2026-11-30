/// 导出 Worker：解码 → 方向矫正 → 限制最长边 → renderImage（与预览同一函数）→ 编码
import { createCanvas, releaseCanvas } from '../core/canvas';
import { registerFontData } from '../core/fonts';
import { renderImage } from '../core/render';
import type { ExportOptions, ImageMeta, WatermarkConfig } from '../core/types';
import { closeSource, decodeOriented, resizeToMaxEdge } from '../image/decode';
import { extractExif, insertExif, prepareExif } from '../image/exifWrite';
import { HEIC_HINT, type InputKind, extOfMime, outputType } from '../image/formats';

export interface ExportJob {
  type: 'job';
  id: number;
  file: Blob;
  input: InputKind;
  config: WatermarkConfig;
  meta: ImageMeta;
  options: ExportOptions;
  /** Logo 以 Blob 传入（结构化克隆很便宜），Worker 内按 id 缓存解码结果 */
  logo?: { id: string; blob: Blob } | null;
  /** 上传的字体：Worker 有自己的 FontFaceSet，需要单独注册 */
  font?: { family: string; blob: Blob } | null;
}

const logoCache = new Map<string, Promise<ImageBitmap>>();
function decodeLogo(l: { id: string; blob: Blob }): Promise<ImageBitmap> {
  let p = logoCache.get(l.id);
  if (!p) {
    p = createImageBitmap(l.blob);
    logoCache.set(l.id, p);
  }
  return p;
}

export type ExportResult =
  | { type: 'done'; id: number; blob: Blob; ext: string; width: number; height: number; warning?: string }
  | { type: 'error'; id: number; error: string };

const scope = self as unknown as {
  postMessage(msg: ExportResult): void;
  onmessage: ((e: MessageEvent<ExportJob>) => void) | null;
};

scope.onmessage = async (e) => {
  const job = e.data;
  if (job.type !== 'job') return;
  try {
    scope.postMessage(await run(job));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    scope.postMessage({ type: 'error', id: job.id, error: job.input === 'heic' ? HEIC_HINT : msg });
  }
};

async function run(job: ExportJob): Promise<ExportResult> {
  const { options } = job;
  if (job.font) await registerFontData(job.font.family, await job.font.blob.arrayBuffer());
  const decoded = await decodeOriented(job.file, job.meta.exif?.orientation);
  const src = options.maxEdge ? resizeToMaxEdge(decoded, options.maxEdge) : decoded;
  if (src !== decoded) closeSource(decoded);

  const out = createCanvas(1, 1);
  try {
    const want = outputType(options.format, job.input);
    await renderImage(out, src, job.config, {
      meta: job.meta,
      logo: job.logo ? await decodeLogo(job.logo) : null,
      // JPG 没有透明通道：透明 PNG 转 JPG 时用白底，而不是变黑
      matte: want.mime === 'image/jpeg' ? '#ffffff' : undefined,
    });
    closeSource(src);
    const quality = want.mime === 'image/png' ? undefined : options.quality;
    let blob = await out.convertToBlob({ type: want.mime, quality });
    let warning: string | undefined;
    // 部分浏览器（如 Safari）不支持编码 WebP，会静默回退为 PNG
    if (blob.type !== want.mime) warning = `浏览器不支持导出 ${want.ext.toUpperCase()}，已改为 ${extOfMime(blob.type).toUpperCase()}`;
    if (options.keepExif) {
      try {
        const exif = await extractExif(job.file);
        if (exif) {
          const tiff = prepareExif(exif, { width: out.width, height: out.height, stripGps: options.stripGps });
          blob = await insertExif(blob, tiff, out.width, out.height);
        }
      } catch (e) {
        warning = `部分图片的 EXIF 无法写回（已照常导出）：${e instanceof Error ? e.message : String(e)}`;
      }
    }
    return { type: 'done', id: job.id, blob, ext: extOfMime(blob.type), width: out.width, height: out.height, warning };
  } finally {
    closeSource(src);
    releaseCanvas(out);
  }
}
