import { get as idbGet, set as idbSet } from 'idb-keyval';
import { useEffect, useState } from 'react';
import { createCanvas, ctx2d, resizeTo } from '../core/canvas';

/**
 * Logo / 字体等二进制资源：存 IndexedDB（不受 localStorage 5MB 限制），以内容 SHA-256 为 id 去重。
 * 配置里只保存 assetId。
 */

export interface AssetRecord {
  id: string;
  kind: 'logo' | 'font';
  name: string;
  blob: Blob;
}

const records = new Map<string, AssetRecord>();
const bitmaps = new Map<string, Promise<ImageBitmap | null>>();

async function sha256(blob: Blob): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(buf)]
    .slice(0, 16)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function putAsset(kind: AssetRecord['kind'], name: string, blob: Blob): Promise<AssetRecord> {
  const id = `${kind}-${await sha256(blob)}`;
  const rec: AssetRecord = { id, kind, name, blob };
  records.set(id, rec);
  try {
    await idbSet(`asset:${id}`, rec);
  } catch (e) {
    console.warn('资源写入 IndexedDB 失败（仅本次会话可用）', e);
  }
  return rec;
}

export async function getAsset(id: string): Promise<AssetRecord | undefined> {
  const hit = records.get(id);
  if (hit) return hit;
  try {
    const rec = (await idbGet(`asset:${id}`)) as AssetRecord | undefined;
    if (rec) records.set(id, rec);
    return rec;
  } catch {
    return undefined;
  }
}

/** 解码后的资源位图（缓存） */
export function getAssetBitmap(id: string): Promise<ImageBitmap | null> {
  let p = bitmaps.get(id);
  if (!p) {
    p = getAsset(id).then((r) => (r ? createImageBitmap(r.blob) : null)).catch(() => null);
    bitmaps.set(id, p);
  }
  return p;
}

export function useAssetBitmap(id: string | null | undefined): ImageBitmap | null {
  const [bmp, setBmp] = useState<{ id: string; bmp: ImageBitmap | null } | null>(null);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    getAssetBitmap(id).then((b) => alive && setBmp({ id, bmp: b }));
    return () => {
      alive = false;
    };
  }, [id]);
  return id && bmp?.id === id ? bmp.bmp : null;
}

// ---- Logo 导入 ----

const LOGO_MAX = 2048;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('无法读取该图片'));
    img.src = url;
  });
}

/** SVG 的固有尺寸：优先 width/height 属性，其次 viewBox */
function svgSize(text: string): { w: number; h: number } | null {
  const tag = /<svg\b[^>]*>/i.exec(text)?.[0] ?? '';
  const num = (attr: string) => {
    const m = new RegExp(`\\b${attr}\\s*=\\s*["']\\s*([\\d.]+)\\s*(px)?\\s*["']`, 'i').exec(tag);
    return m ? Number(m[1]) : NaN;
  };
  const w = num('width');
  const h = num('height');
  if (w > 0 && h > 0) return { w, h };
  const vb = /\bviewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(tag);
  return vb ? { w: Number(vb[1]), h: Number(vb[2]) } : null;
}

/**
 * 导入 Logo：SVG 在主线程栅格化为 PNG（Worker 无法解码 SVG），位图过大时缩到最长边 2048。
 */
export async function importLogo(file: File): Promise<AssetRecord> {
  const isSvg = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name);
  let png: Blob;
  if (isSvg) {
    const text = await file.text();
    const size = svgSize(text) ?? { w: 512, h: 512 };
    const k = LOGO_MAX / Math.max(size.w, size.h);
    const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
    try {
      const img = await loadImage(url);
      const c = createCanvas(size.w * k, size.h * k);
      ctx2d(c).drawImage(img, 0, 0, c.width, c.height);
      png = await c.convertToBlob({ type: 'image/png' });
    } finally {
      URL.revokeObjectURL(url);
    }
  } else {
    const bmp = await createImageBitmap(file).catch(() => {
      throw new Error('无法读取该图片，请使用 PNG / SVG / JPG / WebP');
    });
    if (Math.max(bmp.width, bmp.height) > LOGO_MAX || file.type !== 'image/png') {
      const k = Math.min(1, LOGO_MAX / Math.max(bmp.width, bmp.height));
      const c = resizeTo(bmp, bmp.width * k, bmp.height * k);
      png = await c.convertToBlob({ type: 'image/png' });
    } else {
      png = file;
    }
    bmp.close();
  }
  return putAsset('logo', file.name, png);
}
