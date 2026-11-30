import { create } from 'zustand';
import { normalizeConfig } from '../core/config';
import type { WatermarkConfig } from '../core/types';
import { type AssetRecord, getAsset, putAsset } from './assets';
import { useFonts } from './fonts';

/** 自定义预设：配置存 localStorage；Logo / 字体等资源在 IndexedDB，导出 JSON 时可内嵌 */
export interface UserPreset {
  id: string;
  name: string;
  createdAt: number;
  config: WatermarkConfig;
}

const LS_KEY = 'pwm.presets.v1';
const FILE_TYPE = 'photo-watermark-presets';

interface PresetFile {
  type: typeof FILE_TYPE;
  version: 1;
  presets: { name: string; createdAt?: number; config: unknown }[];
  /** 资源 id → { kind, name, dataUrl } */
  assets?: Record<string, { kind: AssetRecord['kind']; name: string; dataUrl: string }>;
}

function loadList(): UserPreset[] {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((p) => p && typeof p.name === 'string' && p.config)
      .map((p) => ({ id: String(p.id), name: p.name, createdAt: Number(p.createdAt) || Date.now(), config: normalizeConfig(p.config) }));
  } catch {
    return [];
  }
}

function persist(presets: UserPreset[]) {
  localStorage.setItem(LS_KEY, JSON.stringify(presets));
}

const newId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const blobToDataUrl = (b: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });

/** 配置引用的资源 id（Logo、上传字体） */
function assetIds(c: WatermarkConfig): string[] {
  const ids: string[] = [];
  if (c.content.logo?.assetId) ids.push(c.content.logo.assetId);
  if (c.content.font.source === 'upload' && c.content.font.assetId) ids.push(c.content.font.assetId);
  return ids;
}

interface PresetsState {
  presets: UserPreset[];
  save(name: string, config: WatermarkConfig): UserPreset;
  rename(id: string, name: string): void;
  remove(id: string): void;
  /** 生成预设 JSON（ids 为空 = 全部）；includeAssets 时内嵌 Logo / 字体，便于在其他电脑上使用 */
  exportJson(ids?: string[], includeAssets?: boolean): Promise<Blob>;
  /** 导入预设 JSON，返回导入的数量 */
  importJson(file: Blob): Promise<number>;
}

export const usePresets = create<PresetsState>((set, get) => ({
  presets: loadList(),

  save(name, config) {
    const p: UserPreset = { id: newId(), name: name.trim() || '未命名预设', createdAt: Date.now(), config: structuredClone(config) };
    const presets = [p, ...get().presets];
    persist(presets);
    set({ presets });
    return p;
  },

  rename(id, name) {
    const presets = get().presets.map((p) => (p.id === id ? { ...p, name: name.trim() || p.name } : p));
    persist(presets);
    set({ presets });
  },

  remove(id) {
    const presets = get().presets.filter((p) => p.id !== id);
    persist(presets);
    set({ presets });
  },

  async exportJson(ids, includeAssets = true) {
    const list = ids?.length ? get().presets.filter((p) => ids.includes(p.id)) : get().presets;
    const file: PresetFile = {
      type: FILE_TYPE,
      version: 1,
      presets: list.map((p) => ({ name: p.name, createdAt: p.createdAt, config: p.config })),
    };
    if (includeAssets) {
      file.assets = {};
      for (const id of new Set(list.flatMap((p) => assetIds(p.config)))) {
        const rec = await getAsset(id);
        if (rec) file.assets[id] = { kind: rec.kind, name: rec.name, dataUrl: await blobToDataUrl(rec.blob) };
      }
    }
    return new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
  },

  async importJson(blob) {
    let data: PresetFile;
    try {
      data = JSON.parse(await blob.text());
    } catch {
      throw new Error('不是有效的 JSON 文件');
    }
    // 也接受单份配置 { config: {...} }
    const raw = data?.type === FILE_TYPE ? data.presets : (data as unknown as { config?: unknown })?.config ? [{ name: '导入的配置', config: (data as unknown as { config: unknown }).config }] : null;
    if (!Array.isArray(raw) || raw.length === 0) throw new Error('文件中没有可导入的预设');

    // 内嵌资源写回本机（内容哈希相同则复用），并记录 id 映射
    const idMap = new Map<string, string>();
    for (const [oldId, a] of Object.entries(data.assets ?? {})) {
      try {
        const b = await (await fetch(a.dataUrl)).blob();
        if (a.kind === 'font') idMap.set(oldId, (await useFonts.getState().add(b, a.name)).id);
        else idMap.set(oldId, (await putAsset(a.kind, a.name, b)).id);
      } catch {
        /* 单个资源失败不影响其它 */
      }
    }
    const fonts = useFonts.getState().fonts;
    const names = new Set(get().presets.map((p) => p.name));
    const imported: UserPreset[] = raw.map((r) => {
      const config = normalizeConfig(r.config);
      const logo = config.content.logo;
      if (logo && idMap.has(logo.assetId)) logo.assetId = idMap.get(logo.assetId)!;
      const f = config.content.font;
      if (f.source === 'upload' && f.assetId) {
        const id = idMap.get(f.assetId) ?? f.assetId;
        const uf = fonts.find((x) => x.id === id);
        config.content.font = uf ? { source: 'upload', family: uf.family, assetId: uf.id } : { ...config.content.font };
      }
      let name = String(r.name || '导入的预设');
      while (names.has(name)) name += '（导入）';
      names.add(name);
      return { id: newId(), name, createdAt: Number(r.createdAt) || Date.now(), config };
    });
    const presets = [...imported, ...get().presets];
    persist(presets);
    set({ presets });
    return imported.length;
  },
}));
