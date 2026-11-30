import { create } from 'zustand';
import { effectiveConfig } from '../core/config';
import type { ExportOptions } from '../core/types';
import { formatDate } from '../core/variables';
import { downloadBlob, pickDirectory, writeToDirectory, zipFiles } from '../export/package';
import { CancelledError, type JobInput, runExport } from '../export/pool';
import { dedupeName, outputName } from '../image/formats';
import { getAsset } from './assets';
import { useImages } from './images';
import { useProject } from './project';
import { toast } from './ui';

const LS_KEY = 'pwm.export.v1';

export const DEFAULT_EXPORT: ExportOptions = {
  format: 'original',
  quality: 0.92,
  suffix: '_wm',
  maxEdge: null,
  keepExif: false,
  stripGps: true,
  target: 'zip',
  concurrency: 2,
};

function loadOptions(): ExportOptions {
  try {
    return { ...DEFAULT_EXPORT, ...JSON.parse(localStorage.getItem(LS_KEY) ?? '{}') };
  } catch {
    return DEFAULT_EXPORT;
  }
}

export interface ExportRun {
  phase: 'render' | 'zip' | 'done' | 'cancelled' | 'error';
  done: number;
  failed: number;
  total: number;
  active: string[];
  zipPercent: number;
  errors: { name: string; error: string }[];
  warnings: string[];
  message?: string;
}

interface ExporterState {
  options: ExportOptions;
  dialogOpen: boolean;
  run: ExportRun | null;
  setOptions(p: Partial<ExportOptions>): void;
  openDialog(open: boolean): void;
  start(): Promise<void>;
  cancel(): void;
  dismissRun(): void;
}

let controller: AbortController | null = null;

export const useExporter = create<ExporterState>((set, get) => ({
  options: loadOptions(),
  dialogOpen: false,
  run: null,

  setOptions(p) {
    const options = { ...get().options, ...p };
    localStorage.setItem(LS_KEY, JSON.stringify(options));
    set({ options });
  },

  openDialog(open) {
    set({ dialogOpen: open });
  },

  cancel() {
    controller?.abort();
  },

  dismissRun() {
    set({ run: null });
  },

  async start() {
    const { options, run: current } = get();
    // 防止连点"开始导出"启动两次
    if (controller || (current && (current.phase === 'render' || current.phase === 'zip'))) return;
    const all = useImages.getState().items;
    const items = all.filter((i) => i.status === 'ready');
    if (!items.length) {
      toast('没有可导出的图片', 'warn');
      return;
    }
    // 选择文件夹必须在用户点击后立刻进行（浏览器要求用户手势）
    let dir: FileSystemDirectoryHandle | null = null;
    if (options.target === 'folder') {
      dir = await pickDirectory();
      if (!dir) return;
    }

    controller = new AbortController();
    const signal = controller.signal;
    const doc = useProject.getState().doc;
    const used = new Set<string>();
    const collected: { name: string; blob: Blob }[] = new Array(items.length);
    const run: ExportRun = { phase: 'render', done: 0, failed: 0, total: items.length, active: [], zipPercent: 0, errors: [], warnings: [] };
    set({ run: { ...run }, dialogOpen: false });
    const update = (p: Partial<ExportRun>) => set((s) => ({ run: s.run ? { ...s.run, ...p } : s.run }));

    const jobs = items.map((it) => async (): Promise<JobInput> => {
      const config = effectiveConfig(doc, it.id);
      const logoId = config.content.logo?.assetId;
      const rec = logoId ? await getAsset(logoId) : undefined;
      const f = config.content.font;
      const fontRec = f.source === 'upload' && f.assetId ? await getAsset(f.assetId) : undefined;
      return {
        file: it.file,
        input: it.input ?? 'unknown',
        config,
        meta: { fileName: it.name, index: all.indexOf(it) + 1, exif: it.exif },
        options,
        logo: rec ? { id: rec.id, blob: rec.blob } : null,
        font: fontRec ? { family: f.family, blob: fontRec.blob } : null,
      };
    });

    try {
      await runExport(
        jobs,
        items.map((i) => i.name),
        options.concurrency,
        {
          onProgress: (p) => update({ done: p.done, failed: p.failed, active: p.active }),
          async onResult(index, r) {
            const it = items[index];
            if (r.type === 'error') {
              run.errors.push({ name: it.name, error: r.error });
              update({ errors: [...run.errors] });
              return;
            }
            if (r.warning && !run.warnings.includes(r.warning)) {
              run.warnings.push(r.warning);
              update({ warnings: [...run.warnings] });
            }
            const name = dedupeName(outputName(it.name, options.suffix, r.ext), used);
            if (dir) await writeToDirectory(dir, name, r.blob);
            else collected[index] = { name, blob: r.blob };
          },
        },
        signal,
      );

      const files = collected.filter(Boolean);
      if (!dir && files.length === 1) downloadBlob(files[0].blob, files[0].name);
      else if (!dir && files.length > 1) {
        update({ phase: 'zip', zipPercent: 0 });
        const zip = await zipFiles(files, (zipPercent) => update({ zipPercent }), signal);
        downloadBlob(zip, `watermarked_${formatDate(new Date(), 'YYYYMMDD_HHmmss')}.zip`);
      }
      const ok = items.length - run.errors.length;
      update({
        phase: 'done',
        active: [],
        message: dir ? `已写入文件夹「${dir.name}」：成功 ${ok} 张` : `导出完成：成功 ${ok} 张`,
      });
    } catch (err) {
      if (err instanceof CancelledError) update({ phase: 'cancelled', active: [], message: '已取消导出' });
      else update({ phase: 'error', active: [], message: err instanceof Error ? err.message : String(err) });
    } finally {
      controller = null;
    }
  },
}));
