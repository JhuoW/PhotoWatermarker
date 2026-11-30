import type { ImageMeta } from './types';

/**
 * 变量替换。语法：{name} 或 {name:format}
 *  {filename}            文件名（不含扩展名）
 *  {date[:fmt]}          今天，默认 YYYY-MM-DD
 *  {index[:width]}       序号（1 起），可补零：{index:3} → 007
 *  {exif_date[:fmt]}     拍摄日期，读不到时为空
 *  {exif_time}           拍摄时间 HH:mm
 *  {camera} {lens} {focal} {aperture} {shutter} {iso}   相机参数（信息条样式用），读不到为空
 * 未知变量原样保留。
 */

export const VARIABLES: { token: string; label: string }[] = [
  { token: '{filename}', label: '文件名' },
  { token: '{date}', label: '今天日期' },
  { token: '{index}', label: '序号' },
  { token: '{exif_date}', label: '拍摄日期' },
  { token: '{exif_time}', label: '拍摄时间' },
  { token: '{camera}', label: '相机型号' },
  { token: '{lens}', label: '镜头' },
  { token: '{focal}', label: '焦距' },
  { token: '{aperture}', label: '光圈' },
  { token: '{shutter}', label: '快门' },
  { token: '{iso}', label: 'ISO' },
];

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export function formatDate(d: Date, fmt = 'YYYY-MM-DD'): string {
  return fmt.replace(/YYYY|MM|DD|HH|mm|ss/g, (t) => {
    switch (t) {
      case 'YYYY':
        return String(d.getFullYear());
      case 'MM':
        return pad(d.getMonth() + 1);
      case 'DD':
        return pad(d.getDate());
      case 'HH':
        return pad(d.getHours());
      case 'mm':
        return pad(d.getMinutes());
      default:
        return pad(d.getSeconds());
    }
  });
}

export function stripExtension(name: string): string {
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(0, i) : name;
}

function shutterText(t?: number): string {
  if (!t) return '';
  return t >= 1 ? `${+t.toFixed(1)}s` : `1/${Math.round(1 / t)}s`;
}

export function resolveVariables(text: string, meta: ImageMeta, now: Date = new Date()): string {
  const exif = meta.exif ?? {};
  const shot = exif.dateTimeOriginal ? new Date(exif.dateTimeOriginal) : null;
  const shotOk = shot && !Number.isNaN(shot.getTime());
  return text.replace(/\{([a-z_]+)(?::([^}]*))?\}/gi, (whole, rawName: string, fmt?: string) => {
    const name = rawName.toLowerCase();
    switch (name) {
      case 'filename':
        return stripExtension(meta.fileName);
      case 'date':
        return formatDate(now, fmt || undefined);
      case 'index': {
        const w = Number(fmt);
        return Number.isInteger(w) && w > 0 ? pad(meta.index, w) : String(meta.index);
      }
      case 'exif_date':
        return shotOk ? formatDate(shot, fmt || undefined) : '';
      case 'exif_time':
        return shotOk ? formatDate(shot, fmt || 'HH:mm') : '';
      case 'camera':
        return [exif.make, exif.model]
          .filter(Boolean)
          .join(' ')
          .replace(/^(\S+) \1 /i, '$1 ')
          .trim();
      case 'lens':
        return exif.lens ?? '';
      case 'focal':
        return exif.focalLength ? `${Math.round(exif.focalLength)}mm` : '';
      case 'aperture':
        return exif.fNumber ? `f/${+exif.fNumber.toFixed(1)}` : '';
      case 'shutter':
        return shutterText(exif.exposureTime);
      case 'iso':
        return exif.iso ? `ISO${exif.iso}` : '';
      default:
        return whole;
    }
  });
}

/** 替换变量并拆行；去掉末尾空行，以及"只含变量且变量为空"的行 */
export function resolveLines(text: string, meta: ImageMeta, now?: Date): string[] {
  const srcLines = text.split(/\r?\n/);
  const out: string[] = [];
  for (const line of srcLines) {
    const resolved = resolveVariables(line, meta, now);
    const hadVars = /\{[a-z_]+(?::[^}]*)?\}/i.test(line);
    if (hadVars && resolved.trim() === '') continue;
    out.push(resolved);
  }
  while (out.length && out[out.length - 1].trim() === '') out.pop();
  return out;
}
