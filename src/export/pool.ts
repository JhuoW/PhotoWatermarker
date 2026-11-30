import type { ExportJob, ExportResult } from './export.worker';

export type JobInput = Omit<ExportJob, 'type' | 'id'>;

export interface PoolProgress {
  done: number;
  failed: number;
  total: number;
  /** 正在处理的文件名 */
  active: string[];
}

export interface RunHandlers {
  onResult(index: number, result: ExportResult): void | Promise<void>;
  onProgress(p: PoolProgress): void;
}

export class CancelledError extends Error {
  constructor() {
    super('已取消');
  }
}

/**
 * Worker 池：每个 Worker 一次只处理一张图（大图内存占用高），并发数可配置。
 * 取消 = 直接 terminate 所有 Worker（最快、最可靠），下次运行时重新创建。
 */
export function runExport(
  jobs: (() => Promise<JobInput>)[],
  names: string[],
  concurrency: number,
  handlers: RunHandlers,
  signal: AbortSignal,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const n = Math.max(1, Math.min(concurrency, jobs.length));
    const workers: Worker[] = [];
    const active = new Map<number, string>();
    let next = 0;
    let done = 0;
    let failed = 0;
    let finished = false;

    const progress = () => handlers.onProgress({ done, failed, total: jobs.length, active: [...active.values()] });

    const cleanup = () => {
      finished = true;
      for (const w of workers) w.terminate();
      signal.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      if (finished) return;
      cleanup();
      reject(new CancelledError());
    };
    signal.addEventListener('abort', onAbort);

    const feed = async (w: Worker) => {
      if (finished) return;
      if (next >= jobs.length) {
        if (active.size === 0) {
          cleanup();
          resolve();
        }
        return;
      }
      const index = next++;
      active.set(index, names[index]);
      progress();
      try {
        const input = await jobs[index]();
        if (finished) return;
        w.postMessage({ ...input, type: 'job', id: index } satisfies ExportJob);
      } catch (err) {
        active.delete(index);
        failed++;
        await handlers.onResult(index, { type: 'error', id: index, error: err instanceof Error ? err.message : String(err) });
        progress();
        void feed(w);
      }
    };

    for (let i = 0; i < n; i++) {
      const w = new Worker(new URL('./export.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = async (e: MessageEvent<ExportResult>) => {
        if (finished) return;
        const r = e.data;
        active.delete(r.id);
        if (r.type === 'done') done++;
        else failed++;
        try {
          await handlers.onResult(r.id, r);
        } catch (err) {
          cleanup();
          reject(err);
          return;
        }
        progress();
        void feed(w);
      };
      w.onerror = (ev) => {
        if (finished) return;
        cleanup();
        reject(new Error(`导出 Worker 出错：${ev.message || '未知错误'}`));
      };
      workers.push(w);
    }
    for (const w of workers) void feed(w);
  });
}
