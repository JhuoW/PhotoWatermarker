import type { ExportFormat } from '../core/types';

export type InputKind = 'jpeg' | 'png' | 'webp' | 'heic' | 'unknown';

export const IMAGE_EXT = /\.(jpe?g|jfif|png|webp|heic|heif)$/i;

/** 拖入/选择的文件是否值得尝试（按扩展名或 MIME） */
export function isCandidateFile(f: File): boolean {
  return IMAGE_EXT.test(f.name) || /^image\//.test(f.type);
}

/** 按文件头识别真实格式 */
export async function sniffKind(blob: Blob): Promise<InputKind> {
  const b = new Uint8Array(await blob.slice(0, 16).arrayBuffer());
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png';
  const ascii = (s: number, e: number) => String.fromCharCode(...b.slice(s, e));
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  if (ascii(4, 8) === 'ftyp' && /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(ascii(8, 12))) return 'heic';
  return 'unknown';
}

export const HEIC_HINT =
  'HEIC/HEIF 格式暂不支持（浏览器无法解码）。请先转换为 JPG：iPhone 可在 设置 → 相机 → 格式 中选择"兼容性最佳"，或在 Windows 照片 / macOS 预览中另存为 JPG。';

export interface OutputType {
  mime: string;
  ext: string;
}

export function outputType(format: ExportFormat, input: InputKind): OutputType {
  const f = format === 'original' ? (input === 'png' ? 'png' : input === 'webp' ? 'webp' : 'jpeg') : format;
  if (f === 'png') return { mime: 'image/png', ext: 'png' };
  if (f === 'webp') return { mime: 'image/webp', ext: 'webp' };
  return { mime: 'image/jpeg', ext: 'jpg' };
}

export function extOfMime(mime: string): string {
  return mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
}

export function outputName(inputName: string, suffix: string, ext: string): string {
  const i = inputName.lastIndexOf('.');
  const stem = i > 0 ? inputName.slice(0, i) : inputName;
  return `${stem}${suffix}.${ext}`;
}

/** 同名文件加 (2)、(3)… */
export function dedupeName(name: string, used: Set<string>): string {
  let n = name;
  let k = 2;
  const i = name.lastIndexOf('.');
  while (used.has(n.toLowerCase())) {
    n = i > 0 ? `${name.slice(0, i)} (${k})${name.slice(i)}` : `${name} (${k})`;
    k++;
  }
  used.add(n.toLowerCase());
  return n;
}
