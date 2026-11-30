import type { DecodeRequest, DecodeResponse } from './decode.worker';

type Body<K extends DecodeRequest['kind']> = Omit<Extract<DecodeRequest, { kind: K }>, 'id'>;
type Ok<K extends DecodeRequest['kind']> = Extract<DecodeResponse, { ok: true; kind: K }>;

export class SupersededError extends Error {}

class DecodeClient {
  private worker: Worker | null = null;
  private seq = 0;
  private pending = new Map<number, { resolve: (r: DecodeResponse) => void }>();

  private get w(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL('./decode.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<DecodeResponse>) => {
        const p = this.pending.get(e.data.id);
        this.pending.delete(e.data.id);
        p?.resolve(e.data);
      };
      // Worker 崩溃（如超大图片内存不足）：让所有等待中的请求失败，而不是永远"加载中"；下次请求时重建
      this.worker.onerror = (ev) => {
        ev.preventDefault();
        const msg = `解码失败：${ev.message || '解码进程异常退出（图片可能过大）'}`;
        for (const [id, p] of this.pending) p.resolve({ id, ok: false, error: msg });
        this.pending.clear();
        this.worker?.terminate();
        this.worker = null;
      };
    }
    return this.worker;
  }

  async request<K extends DecodeRequest['kind']>(body: Body<K>): Promise<Ok<K>> {
    const id = ++this.seq;
    const res = await new Promise<DecodeResponse>((resolve) => {
      this.pending.set(id, { resolve });
      this.w.postMessage({ ...body, id });
    });
    if (!res.ok) throw res.skipped ? new SupersededError(res.error) : new Error(res.error);
    return res as Ok<K>;
  }
}

/** 两个独立 Worker：导入时的缩略图队列不会阻塞点击切换时的预览 */
const infoClient = new DecodeClient();
const previewClient = new DecodeClient();

export function loadInfo(file: Blob, thumbMax = 240) {
  return infoClient.request<'info'>({ kind: 'info', file, thumbMax });
}

export function loadPreview(file: Blob, maxEdge: number, orientation?: number) {
  return previewClient.request<'preview'>({ kind: 'preview', file, maxEdge, orientation });
}
