import { CancelledError } from './pool';
import type { ZipMessage, ZipRequest } from './zip.worker';

export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function zipFiles(files: ZipRequest['files'], onProgress: (percent: number) => void, signal: AbortSignal): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./zip.worker.ts', import.meta.url), { type: 'module' });
    const onAbort = () => {
      w.terminate();
      reject(new CancelledError());
    };
    signal.addEventListener('abort', onAbort, { once: true });
    w.onmessage = (e: MessageEvent<ZipMessage>) => {
      const m = e.data;
      if (m.type === 'progress') return onProgress(m.percent);
      signal.removeEventListener('abort', onAbort);
      w.terminate();
      if (m.type === 'done') resolve(m.blob);
      else reject(new Error(m.error));
    };
    w.postMessage({ files } satisfies ZipRequest);
  });
}

// ---- 直接写入文件夹（File System Access API，Chrome / Edge） ----

type DirPicker = (opts?: { mode?: 'read' | 'readwrite'; id?: string }) => Promise<FileSystemDirectoryHandle>;

export const supportsDirectoryOutput = typeof window !== 'undefined' && 'showDirectoryPicker' in window;

/** 必须在用户点击事件中调用 */
export async function pickDirectory(): Promise<FileSystemDirectoryHandle | null> {
  const picker = (window as unknown as { showDirectoryPicker?: DirPicker }).showDirectoryPicker;
  if (!picker) return null;
  try {
    return await picker({ mode: 'readwrite', id: 'watermark-export' });
  } catch {
    return null; // 用户取消
  }
}

export async function writeToDirectory(dir: FileSystemDirectoryHandle, name: string, blob: Blob): Promise<void> {
  const fh = await dir.getFileHandle(name, { create: true });
  const ws = await fh.createWritable();
  await ws.write(blob);
  await ws.close();
}
