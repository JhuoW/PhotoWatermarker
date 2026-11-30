/// 在 Worker 中打包 ZIP。图片本身已压缩，用 STORE 不再重复压缩，速度快且不占主线程。
import JSZip from 'jszip';

export type ZipRequest = { files: { name: string; blob: Blob }[] };
export type ZipMessage = { type: 'progress'; percent: number } | { type: 'done'; blob: Blob } | { type: 'error'; error: string };

const scope = self as unknown as {
  postMessage(msg: ZipMessage): void;
  onmessage: ((e: MessageEvent<ZipRequest>) => void) | null;
};

scope.onmessage = async (e) => {
  try {
    const zip = new JSZip();
    for (const f of e.data.files) zip.file(f.name, f.blob, { binary: true });
    let last = -1;
    const blob = await zip.generateAsync({ type: 'blob', compression: 'STORE', streamFiles: true }, (m) => {
      const p = Math.floor(m.percent);
      if (p !== last) {
        last = p;
        scope.postMessage({ type: 'progress', percent: p });
      }
    });
    scope.postMessage({ type: 'done', blob });
  } catch (err) {
    scope.postMessage({ type: 'error', error: err instanceof Error ? err.message : String(err) });
  }
};
