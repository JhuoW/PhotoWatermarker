import { releaseCanvas } from '../core/canvas';
import { applyCard, createDefaultConfig } from '../core/config';
import { zipFiles } from '../export/package';
import { runExport } from '../export/pool';
import { renderSample } from '../image/samples';
import { getCard } from '../styles/registry';
import type { CheckRow } from './phase2';

/**
 * 压力测试：N 张 12MP（4000×3000）照片走真实导出流程（Worker 池渲染 + 编码 + ZIP 打包），
 * 同时监测主线程：长任务（>50ms）次数与最长时长、50ms 定时器的最大延迟。
 */
export async function perfTest(n: number, concurrency: number, onStatus: (s: string) => void): Promise<CheckRow[]> {
  onStatus('生成 12MP 测试照片…');
  const src = renderSample({ name: 'perf', width: 4000, height: 3000, kind: 'photo' });
  const blob = await src.convertToBlob({ type: 'image/jpeg', quality: 0.95 });
  releaseCanvas(src);
  const files = Array.from({ length: n }, (_, i) => new File([blob], `IMG_${String(i + 1).padStart(4, '0')}.jpg`, { type: 'image/jpeg' }));
  const cfg = applyCard(createDefaultConfig(), [], getCard('diagonal-tile:default')!);
  cfg.content.text = '仅供预览 · 禁止转载\n{filename}';

  const longTasks: number[] = [];
  const po = new PerformanceObserver((l) => {
    for (const e of l.getEntries()) longTasks.push(e.duration);
  });
  try {
    po.observe({ type: 'longtask' });
  } catch {
    /* 浏览器不支持 longtask 统计 */
  }
  let maxDelay = 0;
  let last = performance.now();
  const iv = setInterval(() => {
    const now = performance.now();
    maxDelay = Math.max(maxDelay, now - last - 50);
    last = now;
  }, 50);

  const t0 = performance.now();
  const results: { name: string; blob: Blob }[] = [];
  let errors = 0;
  try {
    await runExport(
      files.map((f, i) => async () => ({
        file: f,
        input: 'jpeg' as const,
        config: cfg,
        meta: { fileName: f.name, index: i + 1 },
        options: { format: 'jpeg', quality: 0.9, suffix: '_wm', maxEdge: null, keepExif: false, stripGps: true, target: 'zip', concurrency },
        logo: null,
      })),
      files.map((f) => f.name),
      concurrency,
      {
        onProgress: (p) => onStatus(`压力测试：${p.done + p.failed} / ${p.total}`),
        onResult: (i, r) => {
          if (r.type === 'done') results.push({ name: files[i].name, blob: r.blob });
          else errors++;
        },
      },
      new AbortController().signal,
    );
    const t1 = performance.now();
    onStatus('压力测试：打包 ZIP…');
    const zip = await zipFiles(results, () => {}, new AbortController().signal);
    const t2 = performance.now();
    const maxLong = longTasks.length ? Math.max(...longTasks) : 0;
    const smooth = maxLong < 100 && maxDelay < 150;
    return [
      {
        name: `${n} 张 12MP 导出`,
        ok: errors === 0 && results.length === n,
        detail: `成功 ${results.length} / ${n}；渲染+编码 ${((t1 - t0) / 1000).toFixed(1)}s（平均 ${((t1 - t0) / n).toFixed(0)}ms/张，并行 ${concurrency}）；ZIP ${((t2 - t1) / 1000).toFixed(1)}s，${(zip.size / 1e6).toFixed(1)}MB`,
      },
      {
        name: '界面不卡死（主线程）',
        ok: smooth,
        detail: `长任务 ${longTasks.length} 次，最长 ${maxLong.toFixed(0)}ms（应 <100ms）；定时器最大延迟 ${maxDelay.toFixed(0)}ms（应 <150ms）`,
      },
    ];
  } finally {
    clearInterval(iv);
    po.disconnect();
  }
}
