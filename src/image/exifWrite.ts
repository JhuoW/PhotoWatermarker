import piexif, { type ExifDict } from 'piexifjs';

/**
 * 保留原图 EXIF：canvas 导出会丢失 EXIF，这里从原文件取出 → 用 piexifjs 修正 → 写回输出文件。
 *  - Orientation 一律置 1（像素已经转正，否则看图软件会再转一次）
 *  - 删除 EXIF 内嵌缩略图（否则缩略图里是未加水印的原图）
 *  - 更新像素尺寸；可选移除 GPS
 * 支持输出 JPG（APP1）、PNG（eXIf 块）、WebP（VP8X + EXIF 块）。
 */

const HDR = 'Exif\0\0';

function toBin(u8: Uint8Array): string {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return s;
}

function fromBin(s: string): Uint8Array {
  const u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 0xff;
  return u;
}

const ascii = (b: Uint8Array, at: number, n: number) => String.fromCharCode(...b.subarray(at, at + n));
const be32 = (b: Uint8Array, at: number) => ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0;
const le32 = (b: Uint8Array, at: number) => (b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24)) >>> 0;

/** 从原文件取出 EXIF，返回 "Exif\0\0"+TIFF 二进制字符串；没有时返回 null */
export async function extractExif(file: Blob): Promise<string | null> {
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (head[0] === 0xff && head[1] === 0xd8) {
    // JPEG：EXIF 在 APP1 段，必定位于图像数据之前，读前 1MB 足够
    const b = new Uint8Array(await file.slice(0, 1 << 20).arrayBuffer());
    let i = 2;
    while (i + 4 <= b.length) {
      if (b[i] !== 0xff) break;
      const m = b[i + 1];
      if (m === 0xff) {
        i++;
        continue;
      }
      if (m === 0xda || m === 0xd9) break;
      const len = (b[i + 2] << 8) | b[i + 3];
      if (m === 0xe1 && ascii(b, i + 4, 6) === HDR) return toBin(b.subarray(i + 4, i + 2 + len));
      i += 2 + len;
    }
    return null;
  }
  if (head[0] === 0x89 && ascii(head, 1, 3) === 'PNG') {
    const b = new Uint8Array(await file.arrayBuffer());
    let i = 8;
    while (i + 8 <= b.length) {
      const len = be32(b, i);
      const type = ascii(b, i + 4, 4);
      if (type === 'eXIf') return HDR + toBin(b.subarray(i + 8, i + 8 + len));
      if (type === 'IEND') break;
      i += 12 + len;
    }
    return null;
  }
  if (ascii(head, 0, 4) === 'RIFF' && ascii(head, 8, 4) === 'WEBP') {
    const b = new Uint8Array(await file.arrayBuffer());
    let i = 12;
    while (i + 8 <= b.length) {
      const type = ascii(b, i, 4);
      const size = le32(b, i + 4);
      if (type === 'EXIF') {
        const data = b.subarray(i + 8, i + 8 + size);
        return ascii(data, 0, 6) === HDR ? toBin(data) : HDR + toBin(data);
      }
      i += 8 + size + (size & 1);
    }
  }
  return null;
}

const ORIENTATION = 274;
const IMAGE_WIDTH = 256;
const IMAGE_LENGTH = 257;
const PIXEL_X = 40962;
const PIXEL_Y = 40963;
const MAKER_NOTE = 37500;

/** 修正 EXIF 并返回原始 TIFF 字节（不含 "Exif\0\0" 头） */
export function prepareExif(exifStr: string, o: { width: number; height: number; stripGps: boolean }): Uint8Array {
  const d: ExifDict = piexif.load(exifStr);
  d['0th'] = d['0th'] ?? {};
  d.Exif = d.Exif ?? {};
  d['0th'][ORIENTATION] = 1;
  if (IMAGE_WIDTH in d['0th']) d['0th'][IMAGE_WIDTH] = o.width;
  if (IMAGE_LENGTH in d['0th']) d['0th'][IMAGE_LENGTH] = o.height;
  if (Object.keys(d.Exif).length) {
    d.Exif[PIXEL_X] = o.width;
    d.Exif[PIXEL_Y] = o.height;
  }
  // 内嵌缩略图是未加水印的原图，必须删除
  d['1st'] = {};
  d.thumbnail = null;
  if (o.stripGps) d.GPS = {};
  let out = piexif.dump(d);
  // JPEG 的 APP1 段上限约 64KB：过大时去掉厂商私有的 MakerNote
  if (out.length > 65000 && MAKER_NOTE in d.Exif) {
    delete d.Exif[MAKER_NOTE];
    out = piexif.dump(d);
  }
  return fromBin(out.slice(HDR.length));
}

// ---- 写回 ----

let crcTable: Uint32Array | null = null;
function crc32(bytes: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

const u32be = (n: number) => new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const u32le = (n: number) => new Uint8Array([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]);
const u24le = (n: number) => new Uint8Array([n & 255, (n >>> 8) & 255, (n >>> 16) & 255]);
const str = (s: string) => new Uint8Array([...s].map((c) => c.charCodeAt(0)));

/** 把 TIFF 形式的 EXIF 写进编码好的图片（JPG / PNG / WebP） */
export async function insertExif(blob: Blob, tiff: Uint8Array, width: number, height: number): Promise<Blob> {
  const b = new Uint8Array(await blob.arrayBuffer());
  if (blob.type === 'image/jpeg') {
    const payload = concat([str(HDR), tiff]);
    const len = payload.length + 2;
    if (len > 0xffff) throw new Error('EXIF 数据过大，无法写入 JPG');
    const app1 = concat([new Uint8Array([0xff, 0xe1, len >> 8, len & 255]), payload]);
    return new Blob([concat([b.subarray(0, 2), app1, b.subarray(2)]) as BlobPart], { type: blob.type });
  }
  if (blob.type === 'image/png') {
    // eXIf 放在 IHDR 之后（PNG 签名 8 字节 + IHDR 25 字节）
    const at = 8 + 12 + be32(b, 8);
    const typeAndData = concat([str('eXIf'), tiff]);
    const chunk = concat([u32be(tiff.length), typeAndData, u32be(crc32(typeAndData))]);
    return new Blob([concat([b.subarray(0, at), chunk, b.subarray(at)]) as BlobPart], { type: blob.type });
  }
  if (blob.type === 'image/webp') {
    const chunks: Uint8Array[] = [];
    let vp8x: Uint8Array | null = null;
    let i = 12;
    let isLossless = false;
    while (i + 8 <= b.length) {
      const type = ascii(b, i, 4);
      const size = le32(b, i + 4);
      const total = 8 + size + (size & 1);
      const chunk = b.slice(i, i + total);
      if (type === 'VP8X') vp8x = chunk;
      else if (type !== 'EXIF') chunks.push(chunk);
      if (type === 'VP8L') isLossless = true;
      i += total;
    }
    if (vp8x) vp8x[8] |= 0x08;
    else {
      // 简单格式 → 扩展格式：VP8X 标志位 EXIF(0x08)，无损格式可能带透明通道(0x10)
      vp8x = concat([str('VP8X'), u32le(10), new Uint8Array([0x08 | (isLossless ? 0x10 : 0), 0, 0, 0]), u24le(width - 1), u24le(height - 1)]);
    }
    const exifChunk = concat([str('EXIF'), u32le(tiff.length), tiff, tiff.length & 1 ? new Uint8Array([0]) : new Uint8Array()]);
    const body = concat([str('WEBP'), vp8x, ...chunks, exifChunk]);
    return new Blob([concat([str('RIFF'), u32le(body.length), body]) as BlobPart], { type: blob.type });
  }
  return blob;
}
