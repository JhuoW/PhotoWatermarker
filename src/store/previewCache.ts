import { SupersededError, loadPreview } from '../image/decoder';
import type { ImageItem } from './images';

/** 预览图（最长边 ≤ PREVIEW_MAX）缓存：最近使用的几张，避免来回切换时重复解码 */
export const PREVIEW_MAX = 2048;
const LIMIT = 5;
const cache = new Map<string, ImageBitmap>();
const inflight = new Map<string, Promise<ImageBitmap>>();

function request(item: ImageItem): Promise<ImageBitmap> {
  let p = inflight.get(item.id);
  if (!p) {
    p = loadPreview(item.file, PREVIEW_MAX, item.exif?.orientation)
      .then((r) => {
        cache.set(item.id, r.bitmap);
        while (cache.size > LIMIT) {
          const [oldId, old] = cache.entries().next().value as [string, ImageBitmap];
          cache.delete(oldId);
          old.close();
        }
        return r.bitmap;
      })
      .finally(() => inflight.delete(item.id));
    inflight.set(item.id, p);
  }
  return p;
}

/**
 * 取预览图。解码 Worker 只处理"最新"的预览请求，旧请求会被取代（SupersededError）；
 * 若调用方仍需要这张图（alive() 为真，例如用户 A→B→A 快速切回），就重新请求，而不是卡在"载入中"。
 */
export async function getPreview(item: ImageItem, alive: () => boolean = () => true): Promise<ImageBitmap> {
  for (;;) {
    const hit = cache.get(item.id);
    if (hit) {
      cache.delete(item.id);
      cache.set(item.id, hit);
      return hit;
    }
    try {
      return await request(item);
    } catch (e) {
      if (e instanceof SupersededError && alive()) continue;
      throw e;
    }
  }
}

export function dropPreview(id: string): void {
  cache.get(id)?.close();
  cache.delete(id);
}

export function dropAllPreviews(): void {
  for (const b of cache.values()) b.close();
  cache.clear();
}

export { SupersededError };
