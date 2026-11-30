/// 在 Worker 中验证：字体能加载、中文不出方块、renderImage 可在 OffscreenCanvas 上运行
import { createCanvas } from '../core/canvas';
import { createDefaultConfig } from '../core/config';
import { renderImage } from '../core/render';
import { renderSample } from '../image/samples';
import { type GlyphResult, builtinRef, glyphCheck } from './checks';

export type CheckReply = { glyphs: GlyphResult[]; sample: Blob } | { error: string };

const scope = self as unknown as { postMessage(m: CheckReply): void; onmessage: ((e: MessageEvent<{ text: string }>) => void) | null };

scope.onmessage = async (e) => {
  try {
    const glyphs = [await glyphCheck(builtinRef()), await glyphCheck({ source: 'system', family: 'Arial' })];
    const cfg = createDefaultConfig();
    cfg.content.text = e.data.text;
    cfg.common.opacity = 0.5;
    const src = renderSample({ name: 'w', width: 900, height: 600, kind: 'photo' });
    const out = createCanvas(1, 1);
    await renderImage(out, src, cfg, { meta: { fileName: 'worker-test.jpg', index: 1 } });
    const sample = await out.convertToBlob({ type: 'image/png' });
    scope.postMessage({ glyphs, sample });
  } catch (err) {
    scope.postMessage({ error: err instanceof Error ? err.message : String(err) });
  }
};
