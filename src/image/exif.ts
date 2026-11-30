import exifr from 'exifr';
import type { ExifMeta } from '../core/types';

/** 读取变量和方向矫正需要的 EXIF 字段；读不到时返回空对象 */
export async function readExif(blob: Blob): Promise<ExifMeta> {
  try {
    const t = (await exifr.parse(blob, {
      pick: ['DateTimeOriginal', 'CreateDate', 'Make', 'Model', 'LensModel', 'FNumber', 'ExposureTime', 'ISO', 'FocalLength', 'Orientation'],
      translateValues: false,
      reviveValues: true,
    })) as Record<string, unknown> | undefined;
    if (!t) return {};
    const date = (t.DateTimeOriginal ?? t.CreateDate) as Date | undefined;
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
    const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
    return {
      dateTimeOriginal: date instanceof Date && !Number.isNaN(date.getTime()) ? date.toISOString() : undefined,
      make: str(t.Make),
      model: str(t.Model),
      lens: str(t.LensModel),
      fNumber: num(t.FNumber),
      exposureTime: num(t.ExposureTime),
      iso: num(t.ISO),
      focalLength: num(t.FocalLength),
      orientation: num(t.Orientation),
    };
  } catch {
    return {};
  }
}
