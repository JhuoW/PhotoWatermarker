import type { FontRef, WatermarkContent } from './types';

/**
 * 字体：系统字体 + 内置 Noto Sans SC（思源黑体，按 unicode-range 分片按需加载）+ 上传字体（阶段 3）。
 * 内置字体被追加到每个字体栈的末尾作为兜底：即便选了纯英文字体、或系统里没有中文字体，中文也不会变成方块，
 * 而且预览（主线程）和导出（Worker）用的是完全相同的字形。
 */

export const BUILTIN_FAMILY = 'Noto Sans SC Variable';

const GENERIC = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui']);

export interface FontOption {
  label: string;
  ref: FontRef;
}

export const FONT_OPTIONS: FontOption[] = [
  { label: '思源黑体（内置）', ref: { source: 'builtin', family: BUILTIN_FAMILY } },
  { label: '系统无衬线', ref: { source: 'system', family: 'sans-serif' } },
  { label: '系统衬线', ref: { source: 'system', family: 'serif' } },
  { label: '微软雅黑', ref: { source: 'system', family: 'Microsoft YaHei' } },
  { label: '苹方', ref: { source: 'system', family: 'PingFang SC' } },
  { label: '黑体', ref: { source: 'system', family: 'SimHei' } },
  { label: '宋体', ref: { source: 'system', family: 'SimSun' } },
  { label: '楷体', ref: { source: 'system', family: 'KaiTi' } },
  { label: '仿宋', ref: { source: 'system', family: 'FangSong' } },
  { label: 'Arial', ref: { source: 'system', family: 'Arial' } },
  { label: 'Helvetica', ref: { source: 'system', family: 'Helvetica' } },
  { label: 'Times New Roman', ref: { source: 'system', family: 'Times New Roman' } },
  { label: 'Georgia', ref: { source: 'system', family: 'Georgia' } },
  { label: 'Impact', ref: { source: 'system', family: 'Impact' } },
  { label: 'Courier New', ref: { source: 'system', family: 'Courier New' } },
];

const quote = (f: string) => (GENERIC.has(f) ? f : `"${f.replace(/"/g, '')}"`);

export function fontStack(ref: FontRef): string {
  const parts = [quote(ref.family)];
  if (ref.family !== BUILTIN_FAMILY) parts.push(quote(BUILTIN_FAMILY));
  if (!GENERIC.has(ref.family)) parts.push('sans-serif');
  return parts.join(', ');
}

export function cssFont(c: Pick<WatermarkContent, 'font' | 'weight' | 'italic'>, px: number): string {
  return `${c.italic ? 'italic ' : ''}${Math.round(c.weight)} ${px}px ${fontStack(c.font)}`;
}

// ---- 加载 ----

let epoch = 0;
let watching = false;

/** 每当有字体加载完成就递增；文字度量缓存以它为键的一部分，避免缓存到回退字体的宽度 */
export function fontEpoch(): number {
  return epoch;
}

function fontSet(): FontFaceSet | undefined {
  const g = globalThis as unknown as { document?: Document; fonts?: FontFaceSet };
  const set = g.document?.fonts ?? g.fonts;
  if (set && !watching) {
    watching = true;
    set.addEventListener?.('loadingdone', () => {
      epoch++;
    });
  }
  return set;
}

let builtinReady: Promise<void> | null = null;

/** 注册内置字体的所有分片（不下载；下载在 ensureFonts 里按需发生） */
export function registerBuiltinFont(): Promise<void> {
  if (builtinReady) return builtinReady;
  builtinReady = (async () => {
    const set = fontSet();
    if (!set || typeof FontFace === 'undefined') return;
    const base = new URL(`${import.meta.env.BASE_URL}fonts/noto-sans-sc/`, location.href);
    const res = await fetch(new URL('manifest.json', base));
    if (!res.ok) throw new Error(`内置字体清单加载失败：${res.status}`);
    const m = (await res.json()) as { family: string; weight: string; faces: { file: string; range: string }[] };
    for (const f of m.faces) {
      const face = new FontFace(m.family, `url(${new URL(f.file, base).href}) format('woff2')`, {
        weight: m.weight,
        style: 'normal',
        unicodeRange: f.range,
        display: 'block',
      });
      set.add(face);
    }
  })().catch((e) => {
    builtinReady = null;
    throw e;
  });
  return builtinReady;
}

const uploaded = new Map<string, Promise<void>>();

/** 注册上传的字体文件（主线程与 Worker 各自调用一次） */
export function registerFontData(family: string, data: ArrayBuffer): Promise<void> {
  let p = uploaded.get(family);
  if (!p) {
    p = (async () => {
      const set = fontSet();
      if (!set) return;
      const face = new FontFace(family, data);
      await face.load();
      set.add(face);
      epoch++;
    })();
    uploaded.set(family, p);
  }
  return p;
}

const timeout = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** 确保渲染 text 所需的字形都已加载（字体只在加载完成后才参与度量与绘制） */
export async function ensureFonts(c: Pick<WatermarkContent, 'font' | 'weight' | 'italic'>, text: string): Promise<void> {
  const set = fontSet();
  if (!set) return;
  try {
    await registerBuiltinFont();
  } catch (e) {
    console.warn(e);
  }
  const sample = text.trim() ? text : 'A';
  // 超时保护：字体服务异常时不至于卡死渲染（会退回系统字体）
  await Promise.race([set.load(cssFont(c, 100), sample).then(() => undefined), timeout(15000)]);
}
