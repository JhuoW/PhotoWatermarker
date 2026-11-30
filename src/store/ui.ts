import { create } from 'zustand';

export interface Toast {
  id: number;
  kind: 'info' | 'success' | 'warn' | 'error';
  text: string;
}

export type PanelTab = 'style' | 'content' | 'adjust' | 'presets';

interface UiState {
  toasts: Toast[];
  /** 右侧面板当前标签页 */
  tab: PanelTab;
  /** 鼠标悬停的样式卡片：主预览临时显示该样式的效果 */
  hoverCard: string | null;
  toast(text: string, kind?: Toast['kind'], ms?: number): void;
  dismiss(id: number): void;
  setTab(tab: PanelTab): void;
  setHoverCard(key: string | null): void;
}

let seq = 0;

export const useUi = create<UiState>((set, get) => ({
  toasts: [],
  tab: 'style',
  hoverCard: null,
  toast(text, kind = 'info', ms = 4500) {
    const id = ++seq;
    // 相同提示不重复堆叠
    if (get().toasts.some((t) => t.text === text)) return;
    set((s) => ({ toasts: [...s.toasts, { id, kind, text }] }));
    if (ms > 0) setTimeout(() => get().dismiss(id), ms);
  },
  dismiss(id) {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },
  setTab(tab) {
    set({ tab, hoverCard: null });
  },
  setHoverCard(hoverCard) {
    if (get().hoverCard !== hoverCard) set({ hoverCard });
  },
}));

export const toast = (text: string, kind?: Toast['kind'], ms?: number) => useUi.getState().toast(text, kind, ms);
