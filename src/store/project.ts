import { useMemo } from 'react';
import { create } from 'zustand';
import {
  applyCard,
  createDefaultDoc,
  defaultCard,
  diffConfig,
  effectiveConfig,
  isEmptyPatch,
  leafPaths,
  normalizeConfig,
} from '../core/config';
import { sanitizeValue, setPath } from '../core/schema';
import type { ParamValue, ProjectDoc, WatermarkConfig, WatermarkContent } from '../core/types';
import { getCard, getStyleOrDefault } from '../styles/registry';
import { useImages } from './images';

/** global：修改作用于所有图片；image：只作用于当前选中的图片（记录为单图覆盖） */
export type EditScope = 'global' | 'image';

interface Snapshot {
  doc: ProjectDoc;
  activeCard: string;
}

interface ProjectState {
  doc: ProjectDoc;
  /** 最近一次应用的样式卡片 */
  activeCard: string;
  scope: EditScope;
  past: Snapshot[];
  future: Snapshot[];
  setScope(scope: EditScope): void;
  setContent(patch: Partial<WatermarkContent>, key?: string): void;
  setStyleParam(key: string, value: ParamValue): void;
  setCommon(path: string, value: unknown): void;
  applyCard(key: string): void;
  /** 应用一份完整配置（如自定义预设） */
  loadConfig(cfg: WatermarkConfig): void;
  resetOverride(imageId: string): void;
  undo(): void;
  redo(): void;
}

const HISTORY_LIMIT = 200;
/** 同一控件在这段时间内的连续修改合并为一步撤销（拖动滑块、连续打字） */
const COALESCE_MS = 1000;
let lastKey = '';
let lastTime = 0;

const LS_KEY = 'pwm.project.v1';

function loadSaved(): Snapshot | null {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) ?? 'null');
    if (!raw?.global) return null;
    const touched = Array.isArray(raw.touchedCommon) ? raw.touchedCommon.filter((t: unknown) => typeof t === 'string') : [];
    return {
      doc: { global: normalizeConfig(raw.global), overrides: {}, touchedCommon: touched },
      activeCard: typeof raw.activeCard === 'string' && getCard(raw.activeCard) ? raw.activeCard : defaultCard().key,
    };
  } catch {
    return null;
  }
}

const initial = loadSaved() ?? { doc: createDefaultDoc(), activeCard: defaultCard().key };

export const useProject = create<ProjectState>((set, get) => {
  /** 当前编辑目标：null = 全局 */
  const target = (): string | null => (get().scope === 'image' ? useImages.getState().selectedId : null);

  /** 对编辑目标应用 fn；单图模式下把结果记录为相对全局的差异 */
  const edit = (fn: (c: WatermarkConfig) => WatermarkConfig, touched?: string): ProjectDoc => {
    const { doc } = get();
    const touchedCommon = touched && !doc.touchedCommon.includes(touched) ? [...doc.touchedCommon, touched] : doc.touchedCommon;
    const id = target();
    if (!id) return { ...doc, global: fn(doc.global), touchedCommon };
    const next = fn(effectiveConfig(doc, id));
    const patch = diffConfig(doc.global, next);
    const overrides = { ...doc.overrides };
    if (isEmptyPatch(patch)) delete overrides[id];
    else overrides[id] = patch;
    return { ...doc, overrides, touchedCommon };
  };

  /** 提交一次修改并记录历史；key 相同且间隔很短的修改合并为一步 */
  const commit = (doc: ProjectDoc, key: string, activeCard?: string) => {
    const s = get();
    const now = Date.now();
    const coalesce = key !== '' && key === lastKey && now - lastTime < COALESCE_MS;
    lastKey = key;
    lastTime = now;
    set({
      doc,
      activeCard: activeCard ?? s.activeCard,
      past: coalesce ? s.past : [...s.past, { doc: s.doc, activeCard: s.activeCard }].slice(-HISTORY_LIMIT),
      future: [],
    });
  };

  return {
    doc: initial.doc,
    activeCard: initial.activeCard,
    scope: 'global',
    past: [],
    future: [],

    setScope(scope) {
      lastKey = '';
      set({ scope });
    },

    setContent(patch, key) {
      commit(
        edit((c) => ({ ...c, content: { ...c.content, ...patch } })),
        `content.${key ?? Object.keys(patch).join(',')}@${target() ?? 'g'}`,
      );
    },

    setStyleParam(key, value) {
      commit(
        edit((c) => {
          const def = getStyleOrDefault(c.style.id).schema[key];
          if (!def) return c;
          return { ...c, style: { ...c.style, params: { ...c.style.params, [key]: sanitizeValue(def, value) } } };
        }),
        `style.${key}@${target() ?? 'g'}`,
      );
    },

    setCommon(path, value) {
      commit(edit((c) => ({ ...c, common: setPath(c.common, path, value) }), path), `common.${path}@${target() ?? 'g'}`);
    },

    applyCard(key) {
      const card = getCard(key);
      if (!card) return;
      lastKey = '';
      commit(
        edit((c) => applyCard(c, get().doc.touchedCommon, card)),
        '',
        key,
      );
    },

    loadConfig(cfg) {
      lastKey = '';
      const n = normalizeConfig(cfg);
      // 预设是用户明确选择的外观：所有通用参数都视为"已改过"，切换样式时保留
      const doc = edit(() => n);
      commit({ ...doc, touchedCommon: leafPaths(n.common) }, '');
    },

    resetOverride(imageId) {
      const { doc } = get();
      if (!doc.overrides[imageId]) return;
      const overrides = { ...doc.overrides };
      delete overrides[imageId];
      lastKey = '';
      commit({ ...doc, overrides }, '');
    },

    undo() {
      const s = get();
      const prev = s.past[s.past.length - 1];
      if (!prev) return;
      lastKey = '';
      set({ ...prev, past: s.past.slice(0, -1), future: [{ doc: s.doc, activeCard: s.activeCard }, ...s.future] });
    },

    redo() {
      const s = get();
      const next = s.future[0];
      if (!next) return;
      lastKey = '';
      set({ ...next, past: [...s.past, { doc: s.doc, activeCard: s.activeCard }], future: s.future.slice(1) });
    },
  };
});

/** 单图生效配置（合并覆盖后的新对象要缓存，否则每次渲染都是新引用） */
export function useEffectiveConfig(imageId: string | null): WatermarkConfig {
  const doc = useProject((s) => s.doc);
  return useMemo(() => effectiveConfig(doc, imageId), [doc, imageId]);
}

/** 编辑面板显示的配置：单图模式下是当前图片的生效配置，否则是全局配置 */
export function useEditingConfig(): WatermarkConfig {
  const scope = useProject((s) => s.scope);
  const selectedId = useImages((s) => s.selectedId);
  return useEffectiveConfig(scope === 'image' ? selectedId : null);
}

// ---- 持久化：刷新页面后保留上次的设置（图片本身不保存） ----
let saveTimer: ReturnType<typeof setTimeout> | undefined;
useProject.subscribe((s, prev) => {
  if (s.doc.global === prev.doc.global && s.activeCard === prev.activeCard && s.doc.touchedCommon === prev.doc.touchedCommon) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({ global: s.doc.global, touchedCommon: s.doc.touchedCommon, activeCard: s.activeCard }));
    } catch {
      /* 存储已满等：忽略 */
    }
  }, 400);
});

// 图片被移除时清理它的单图覆盖；没有图片时退回全局模式
useImages.subscribe((s, prev) => {
  if (s.items === prev.items) return;
  const ids = new Set(s.items.map((i) => i.id));
  const { doc, scope } = useProject.getState();
  const stale = Object.keys(doc.overrides).filter((id) => !ids.has(id));
  if (stale.length) {
    const overrides = { ...doc.overrides };
    for (const id of stale) delete overrides[id];
    useProject.setState({ doc: { ...doc, overrides } });
  }
  if (scope === 'image' && s.items.length === 0) useProject.setState({ scope: 'global' });
});
