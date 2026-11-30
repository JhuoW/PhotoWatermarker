import { CARDS, DEFAULT_STYLE_ID, getStyleOrDefault, type StyleCard } from '../styles/registry';
import { BUILTIN_FAMILY } from './fonts';
import { getPath, sanitizeParams, schemaDefaults, setPath } from './schema';
import type { CommonParams, ConfigPatch, DeepPartial, ProjectDoc, WatermarkConfig, WatermarkContent } from './types';

export const DEFAULT_CONTENT: WatermarkContent = {
  text: '仅供预览 · 禁止转载',
  font: { source: 'builtin', family: BUILTIN_FAMILY },
  weight: 500,
  italic: false,
  lineHeight: 1.3,
  letterSpacing: 0.05,
  align: 'center',
  logo: null,
};

export const DEFAULT_COMMON: CommonParams = {
  color: '#808080',
  opacity: 0.18,
  blendMode: 'normal',
  layer: { mode: 'over', method: 'luma-mask', threshold: 60, softness: 15, feather: 0.15 },
  fill: 'solid',
  stroke: { enabled: false, color: '#ffffff', width: 0.12 },
  shadow: { enabled: false, color: '#000000', opacity: 0.5, blur: 0.3, offsetX: 0.08, offsetY: 0.08 },
  effect: { kind: 'none', depth: 0.12, lightAngle: 135, strength: 0.6 },
  jitter: { enabled: false, angle: 6, offset: 0.6, seed: 1 },
};

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** 深合并：patch 中 undefined 跳过；对象递归；其它（含 null、数组）直接替换 */
export function deepMerge<T>(base: T, patch: DeepPartial<T> | undefined | null): T {
  if (!isPlainObject(patch)) return base;
  if (!isPlainObject(base)) return patch as T;
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    out[k] = isPlainObject(v) && isPlainObject(out[k]) ? deepMerge(out[k], v as DeepPartial<unknown>) : v;
  }
  return out as T;
}

/** 列出对象的所有叶子路径，如 ['color', 'layer.mode', ...] */
export function leafPaths(obj: unknown, prefix = ''): string[] {
  if (!isPlainObject(obj)) return prefix ? [prefix] : [];
  return Object.entries(obj).flatMap(([k, v]) => leafPaths(v, prefix ? `${prefix}.${k}` : k));
}

/**
 * 切换样式时的通用参数规则：
 *   用户改过的字段（touched）保持当前值；没改过的字段 = 通用默认值 ⊕ 卡片推荐外观。
 */
export function commonForCard(current: CommonParams, touched: readonly string[], suggestion?: DeepPartial<CommonParams>): CommonParams {
  let next = deepMerge(DEFAULT_COMMON, suggestion);
  for (const path of touched) {
    const v = getPath(current, path);
    if (v !== undefined) next = setPath(next, path, v);
  }
  return next;
}

export function styleParamsForCard(card: StyleCard): WatermarkConfig['style'] {
  const schema = card.style.schema;
  return {
    id: card.style.id,
    params: sanitizeParams(schema, { ...schemaDefaults(schema), ...card.preset.params }),
  };
}

/** 应用样式卡片：保留水印内容；样式参数取卡片预设；通用参数按 commonForCard 规则 */
export function applyCard(cfg: WatermarkConfig, touched: readonly string[], card: StyleCard): WatermarkConfig {
  return {
    ...cfg,
    style: styleParamsForCard(card),
    common: commonForCard(cfg.common, touched, card.preset.common),
  };
}

export function defaultCard(): StyleCard {
  return CARDS.find((c) => c.style.id === DEFAULT_STYLE_ID) ?? CARDS[0];
}

export function createDefaultConfig(): WatermarkConfig {
  const base: WatermarkConfig = {
    version: 1,
    content: structuredClone(DEFAULT_CONTENT),
    style: { id: DEFAULT_STYLE_ID, params: {} },
    common: structuredClone(DEFAULT_COMMON),
  };
  return applyCard(base, [], defaultCard());
}

export function createDefaultDoc(): ProjectDoc {
  return { global: createDefaultConfig(), overrides: {}, touchedCommon: [] };
}

/** 把任意（可能来自导入 JSON 的）对象整理成合法配置 */
export function normalizeConfig(raw: unknown): WatermarkConfig {
  const r = isPlainObject(raw) ? raw : {};
  const content = deepMerge(DEFAULT_CONTENT, r.content as DeepPartial<WatermarkContent>);
  const common = deepMerge(DEFAULT_COMMON, r.common as DeepPartial<CommonParams>);
  const styleRaw = isPlainObject(r.style) ? r.style : {};
  const style = getStyleOrDefault(typeof styleRaw.id === 'string' ? styleRaw.id : DEFAULT_STYLE_ID);
  const params = sanitizeParams(style.schema, isPlainObject(styleRaw.params) ? styleRaw.params : undefined);
  const clamp = (v: number, lo: number, hi: number, d: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
  content.weight = clamp(content.weight, 100, 900, 500);
  content.lineHeight = clamp(content.lineHeight, 0.5, 4, 1.3);
  content.letterSpacing = clamp(content.letterSpacing, -0.5, 2, 0);
  common.opacity = clamp(common.opacity, 0, 1, 0.18);
  return { version: 1, content, style: { id: style.id, params }, common };
}

/**
 * 单图生效配置 = 全局 ⊕ 覆盖。
 * 若覆盖改了样式 id，则样式参数不与全局（另一个样式的参数）合并。
 */
export function mergeOverride(global: WatermarkConfig, patch: ConfigPatch | undefined): WatermarkConfig {
  if (!patch) return global;
  const merged = deepMerge(global, patch);
  if (patch.style?.id && patch.style.id !== global.style.id) {
    const style = getStyleOrDefault(patch.style.id);
    merged.style = { id: style.id, params: sanitizeParams(style.schema, patch.style.params as Record<string, unknown>) };
  }
  return merged;
}

export function effectiveConfig(doc: ProjectDoc, imageId: string | null | undefined): WatermarkConfig {
  return imageId ? mergeOverride(doc.global, doc.overrides[imageId]) : doc.global;
}

/** 这些字段整体比较/整体覆盖（不深入到子字段） */
const ATOMIC = new Set(['content.font', 'content.logo']);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function diffValue(base: unknown, next: unknown, path: string): unknown {
  if (ATOMIC.has(path) || !isPlainObject(base) || !isPlainObject(next)) return same(base, next) ? undefined : next;
  const out: Record<string, unknown> = {};
  let any = false;
  for (const k of Object.keys(next)) {
    const d = diffValue(base[k], next[k], path ? `${path}.${k}` : k);
    if (d !== undefined) {
      out[k] = d;
      any = true;
    }
  }
  return any ? out : undefined;
}

/**
 * 单图覆盖：只记录 next 相对 base（全局配置）的差异。
 * 样式 id 不同时记录完整的样式（参数不与全局的另一个样式合并）。
 */
export function diffConfig(base: WatermarkConfig, next: WatermarkConfig): ConfigPatch {
  const patch = (diffValue({ content: base.content, common: base.common }, { content: next.content, common: next.common }, '') ?? {}) as ConfigPatch;
  if (base.style.id !== next.style.id) patch.style = { id: next.style.id, params: { ...next.style.params } };
  else {
    const p = diffValue(base.style.params, next.style.params, 'style.params');
    if (p) patch.style = { params: p as Record<string, never> };
  }
  return patch;
}

export function isEmptyPatch(p: ConfigPatch | undefined): boolean {
  return !p || Object.keys(p).length === 0;
}
