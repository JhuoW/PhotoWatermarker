import type { AnyStyle, StylePreset } from './types';

/**
 * 自动收集同目录下所有 *.style.ts。新增样式只需新建文件，主线程与 Worker 都会自动注册。
 */
const modules = import.meta.glob<{ default: AnyStyle }>('./*.style.ts', { eager: true });

export const STYLES: AnyStyle[] = Object.values(modules)
  .map((m) => m.default)
  .sort((a, b) => (a.order ?? 100) - (b.order ?? 100) || a.id.localeCompare(b.id));

const byId = new Map(STYLES.map((s) => [s.id, s]));

export function getStyle(id: string): AnyStyle | undefined {
  return byId.get(id);
}

export const DEFAULT_STYLE_ID = 'diagonal-tile';

export function getStyleOrDefault(id: string): AnyStyle {
  return byId.get(id) ?? byId.get(DEFAULT_STYLE_ID) ?? STYLES[0];
}

export interface StyleCard {
  /** `${style.id}:${preset.id}` */
  key: string;
  style: AnyStyle;
  preset: StylePreset;
}

export const CARDS: StyleCard[] = STYLES.flatMap((style) => {
  const presets: StylePreset[] = style.presets?.length ? style.presets : [{ id: 'default', name: style.name }];
  return presets.map((preset) => ({ key: `${style.id}:${preset.id}`, style, preset }));
});

export function getCard(key: string): StyleCard | undefined {
  return CARDS.find((c) => c.key === key);
}
