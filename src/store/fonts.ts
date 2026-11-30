import { create } from 'zustand';
import { FONT_OPTIONS, type FontOption, registerFontData } from '../core/fonts';
import { getAsset, putAsset } from './assets';

/** 用户上传的字体：文件存 IndexedDB，列表存 localStorage；启动时重新注册 */
export interface UserFont {
  /** 资源 id（内容哈希） */
  id: string;
  /** 显示名（文件名） */
  name: string;
  /** 注册到 FontFaceSet 的内部 family 名 */
  family: string;
}

const LS_KEY = 'pwm.fonts.v1';
const FONT_EXT = /\.(ttf|otf|woff2?)$/i;

function loadList(): UserFont[] {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((f) => f?.id && f?.family) : [];
  } catch {
    return [];
  }
}

interface FontsState {
  fonts: UserFont[];
  add(file: Blob, name: string): Promise<UserFont>;
  remove(id: string): void;
}

export const useFonts = create<FontsState>((set, get) => ({
  fonts: loadList(),

  async add(file, name) {
    if (name && !FONT_EXT.test(name) && !/font/.test(file.type)) throw new Error('请选择 TTF / OTF / WOFF / WOFF2 字体文件');
    const buf = await file.arrayBuffer();
    try {
      // 先验证字体能被浏览器解析
      await new FontFace('pwm-font-check', buf).load();
    } catch {
      throw new Error('无法读取该字体文件（文件损坏或格式不受支持）');
    }
    const rec = await putAsset('font', name, file);
    const family = `UF-${rec.id.slice(5, 17)}`;
    await registerFontData(family, buf);
    const existing = get().fonts.find((f) => f.id === rec.id);
    if (existing) return existing;
    const font: UserFont = { id: rec.id, name: name.replace(FONT_EXT, '') || '上传字体', family };
    const fonts = [...get().fonts, font];
    localStorage.setItem(LS_KEY, JSON.stringify(fonts));
    set({ fonts });
    return font;
  },

  remove(id) {
    const fonts = get().fonts.filter((f) => f.id !== id);
    localStorage.setItem(LS_KEY, JSON.stringify(fonts));
    set({ fonts });
  },
}));

/** 启动时把已上传的字体注册到主线程的 FontFaceSet */
export async function registerSavedFonts(): Promise<void> {
  for (const f of useFonts.getState().fonts) {
    const rec = await getAsset(f.id);
    if (rec) await registerFontData(f.family, await rec.blob.arrayBuffer()).catch(() => undefined);
  }
}

/** 字体下拉框的全部选项：内置 + 系统 + 上传 */
export function useFontOptions(): FontOption[] {
  const fonts = useFonts((s) => s.fonts);
  return [
    ...FONT_OPTIONS,
    ...fonts.map((f) => ({ label: `${f.name}（上传）`, ref: { source: 'upload' as const, family: f.family, assetId: f.id } })),
  ];
}
