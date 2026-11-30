import type { Anchor, ParamValue } from './types';

/**
 * 数值单位：
 *  - 'short%'：尺寸类参数，存"占图片短边的百分比"，显示为 "%短边"
 *  - '%'     ：比例，存 0–1，显示 ×100
 *  - '°' '×' ''：原样显示
 */
export type NumberUnit = 'short%' | '%' | '°' | '×' | '';

export interface Condition {
  key: string;
  is: ParamValue | readonly ParamValue[];
}

interface Base<T> {
  label: string;
  default: T;
  /** 面板分组 */
  group?: string;
  /** 条件显示（数组 = 全部满足） */
  when?: Condition | readonly Condition[];
  help?: string;
}

export interface NumberDef extends Base<number> {
  type: 'number';
  min: number;
  max: number;
  step: number;
  unit: NumberUnit;
}
export interface BooleanDef extends Base<boolean> {
  type: 'boolean';
}
export interface SelectDef<V extends string = string> extends Base<V> {
  type: 'select';
  options: readonly { value: V; label: string }[];
}
export interface ColorDef extends Base<string> {
  type: 'color';
}
export interface TextDef extends Base<string> {
  type: 'text';
  placeholder?: string;
}
export interface AnchorDef extends Base<Anchor> {
  type: 'anchor';
}

export type ParamDef = NumberDef | BooleanDef | SelectDef | ColorDef | TextDef | AnchorDef;
export type ParamSchema = Record<string, ParamDef>;

export type ValueOf<D> = D extends NumberDef
  ? number
  : D extends BooleanDef
    ? boolean
    : D extends AnchorDef
      ? Anchor
      : D extends SelectDef<infer V>
        ? V
        : string;

export type InferParams<S extends ParamSchema> = { [K in keyof S]: ValueOf<S[K]> };

const ANCHORS: readonly Anchor[] = ['tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br'];
const HEX = /^#[0-9a-f]{6}$/i;

export function schemaDefaults(schema: ParamSchema): Record<string, ParamValue> {
  const out: Record<string, ParamValue> = {};
  for (const [k, d] of Object.entries(schema)) out[k] = d.default;
  return out;
}

/** 校验并修正单个值；不合法时返回默认值 */
export function sanitizeValue(def: ParamDef, v: unknown): ParamValue {
  switch (def.type) {
    case 'number': {
      const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
      if (!Number.isFinite(n)) return def.default;
      return Math.min(def.max, Math.max(def.min, n));
    }
    case 'boolean':
      return typeof v === 'boolean' ? v : def.default;
    case 'select':
      return def.options.some((o) => o.value === v) ? (v as string) : def.default;
    case 'anchor':
      return ANCHORS.includes(v as Anchor) ? (v as Anchor) : def.default;
    case 'color':
      return typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : def.default;
    case 'text':
      return typeof v === 'string' ? v : def.default;
  }
}

/** 补默认值、裁剪范围、丢弃 schema 中没有的键 —— 导入 JSON、合并覆盖后都会过一遍 */
export function sanitizeParams(schema: ParamSchema, raw: Record<string, unknown> | undefined): Record<string, ParamValue> {
  const out: Record<string, ParamValue> = {};
  for (const [k, def] of Object.entries(schema)) out[k] = sanitizeValue(def, raw?.[k]);
  return out;
}

/** values 可以是扁平对象，也可以是嵌套对象（条件键用点路径） */
export function isVisible(def: ParamDef, values: unknown): boolean {
  if (!def.when) return true;
  const conds: readonly Condition[] = Array.isArray(def.when) ? def.when : [def.when as Condition];
  return conds.every((c) => {
    const v = getPath(values, c.key);
    return Array.isArray(c.is) ? c.is.includes(v as ParamValue) : v === c.is;
  });
}

// ---- 点路径读写（通用参数是嵌套对象，面板用 'layer.mode' 这样的键） ----

export function getPath(obj: unknown, path: string): unknown {
  let cur: unknown = obj;
  for (const k of path.split('.')) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[k];
  }
  return cur;
}

/** 不可变地设置点路径上的值 */
export function setPath<T>(obj: T, path: string, value: unknown): T {
  const [head, ...rest] = path.split('.');
  const src = (obj ?? {}) as Record<string, unknown>;
  return {
    ...src,
    [head]: rest.length ? setPath(src[head], rest.join('.'), value) : value,
  } as T;
}
