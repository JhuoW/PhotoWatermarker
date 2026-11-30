import { create } from 'zustand';
import type { ExifMeta } from '../core/types';
import { loadInfo } from '../image/decoder';
import { HEIC_HINT, type InputKind, isCandidateFile } from '../image/formats';
import { dropAllPreviews, dropPreview } from './previewCache';
import { toast } from './ui';

export interface ImageItem {
  id: string;
  file: File;
  name: string;
  /** 文件夹导入时的相对路径 */
  path: string;
  status: 'loading' | 'ready' | 'error';
  error?: string;
  /** 方向矫正后的尺寸 */
  width?: number;
  height?: number;
  input?: InputKind;
  exif?: ExifMeta;
  thumbUrl?: string;
}

interface ImagesState {
  items: ImageItem[];
  selectedId: string | null;
  addFiles(files: File[]): void;
  remove(id: string): void;
  clear(): void;
  select(id: string | null): void;
}

let seq = 0;

export const useImages = create<ImagesState>((set, get) => ({
  items: [],
  selectedId: null,

  addFiles(files) {
    const existing = new Set(get().items.map((i) => `${i.path}|${i.file.size}|${i.file.lastModified}`));
    const accepted: ImageItem[] = [];
    let skipped = 0;
    let heic = 0;
    for (const f of files) {
      if (!isCandidateFile(f)) {
        skipped++;
        continue;
      }
      if (/\.(heic|heif)$/i.test(f.name)) heic++;
      const path = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
      const key = `${path}|${f.size}|${f.lastModified}`;
      if (existing.has(key)) continue;
      existing.add(key);
      accepted.push({ id: `img${++seq}`, file: f, name: f.name, path, status: 'loading' });
    }
    if (skipped) toast(`已跳过 ${skipped} 个非图片文件`, 'info');
    if (heic) toast(HEIC_HINT, 'warn', 12000);
    if (!accepted.length) return;
    set((s) => ({ items: [...s.items, ...accepted], selectedId: s.selectedId ?? accepted[0].id }));

    for (const item of accepted) {
      loadInfo(item.file)
        .then((r) => {
          patch(item.id, {
            status: 'ready',
            width: r.width,
            height: r.height,
            input: r.input,
            exif: r.exif,
            thumbUrl: URL.createObjectURL(r.thumb),
          });
        })
        .catch((e: Error) => patch(item.id, { status: 'error', error: e.message }));
    }
  },

  remove(id) {
    set((s) => {
      const idx = s.items.findIndex((i) => i.id === id);
      if (idx < 0) return s;
      const it = s.items[idx];
      if (it.thumbUrl) URL.revokeObjectURL(it.thumbUrl);
      dropPreview(id);
      const items = s.items.filter((i) => i.id !== id);
      const selectedId = s.selectedId === id ? (items[idx] ?? items[idx - 1])?.id ?? null : s.selectedId;
      return { items, selectedId };
    });
  },

  clear() {
    for (const it of get().items) if (it.thumbUrl) URL.revokeObjectURL(it.thumbUrl);
    dropAllPreviews();
    set({ items: [], selectedId: null });
  },

  select(id) {
    set({ selectedId: id });
  },
}));

function patch(id: string, p: Partial<ImageItem>) {
  // 加载完成前图片已被移除：释放刚生成的缩略图 URL
  if (!useImages.getState().items.some((i) => i.id === id)) {
    if (p.thumbUrl) URL.revokeObjectURL(p.thumbUrl);
    return;
  }
  useImages.setState((s) => ({ items: s.items.map((i) => (i.id === id ? { ...i, ...p } : i)) }));
}

/** 1 起的序号（{index} 变量） */
export function indexOf(id: string): number {
  return useImages.getState().items.findIndex((i) => i.id === id) + 1;
}
