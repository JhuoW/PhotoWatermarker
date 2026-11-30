import { describe, expect, it } from 'vitest';
import { commonForCard, createDefaultConfig, deepMerge, DEFAULT_COMMON, diffConfig, isEmptyPatch, mergeOverride } from './config';
import { anchorCenter, tileGrid } from './layout';
import { getPath, sanitizeParams, setPath } from './schema';
import type { WatermarkConfig } from './types';
import { resolveLines, resolveVariables } from './variables';

describe('schema', () => {
  const schema = {
    size: { type: 'number', label: '', unit: 'short%', min: 1, max: 10, step: 1, default: 3 },
    pos: { type: 'anchor', label: '', default: 'br' },
    mode: { type: 'select', label: '', default: 'a', options: [{ value: 'a', label: '' }, { value: 'b', label: '' }] },
  } as const;

  it('补默认值、裁剪范围、丢弃未知键', () => {
    expect(sanitizeParams(schema, { size: 99, pos: 'xx', mode: 'b', extra: 1 })).toEqual({ size: 10, pos: 'br', mode: 'b' });
    expect(sanitizeParams(schema, undefined)).toEqual({ size: 3, pos: 'br', mode: 'a' });
  });

  it('点路径读写不修改原对象', () => {
    const a = { layer: { mode: 'over', t: 1 } };
    const b = setPath(a, 'layer.mode', 'under');
    expect(getPath(b, 'layer.mode')).toBe('under');
    expect(a.layer.mode).toBe('over');
    expect(b.layer.t).toBe(1);
  });
});

describe('variables', () => {
  const meta = { fileName: 'IMG_0001.JPG', index: 7, exif: { dateTimeOriginal: new Date(2024, 4, 3, 9, 8).toISOString() } };
  const now = new Date(2026, 10, 30);

  it('替换变量与格式', () => {
    expect(resolveVariables('{filename}-{index:3}-{date}', meta, now)).toBe('IMG_0001-007-2026-11-30');
    expect(resolveVariables('{exif_date:YYYY年MM月DD日} {exif_time}', meta, now)).toBe('2024年05月03日 09:08');
    expect(resolveVariables('{unknown}', meta, now)).toBe('{unknown}');
  });

  it('读不到 EXIF 时为空，且仅含空变量的行被移除', () => {
    expect(resolveLines('标题\n{exif_date}\n', { fileName: 'a.png', index: 1 }, now)).toEqual(['标题']);
  });
});

describe('config', () => {
  it('切换样式：改过的通用参数保留，没改过的跟随推荐外观', () => {
    const current = { ...DEFAULT_COMMON, color: '#123456', opacity: 0.5 };
    const next = commonForCard(current, ['color'], { color: '#ff0000', opacity: 0.9 });
    expect(next.color).toBe('#123456');
    expect(next.opacity).toBe(0.9);
  });

  it('深合并：null 替换、对象递归', () => {
    expect(deepMerge({ a: { b: 1, c: 2 }, d: { x: 1 } as { x: number } | null }, { a: { b: 5 }, d: null })).toEqual({
      a: { b: 5, c: 2 },
      d: null,
    });
  });

  it('单图覆盖改了样式 id 时不混入全局样式参数', () => {
    const g = { version: 1, content: {}, common: {}, style: { id: 'diagonal-tile', params: { angle: 45 } } } as unknown as WatermarkConfig;
    const m = mergeOverride(g, { style: { id: 'corner', params: { position: 'tl' } } });
    expect(m.style.id).toBe('corner');
    expect(m.style.params.position).toBe('tl');
    expect(m.style.params.angle).toBeUndefined();
  });
});

describe('单图覆盖 diff', () => {
  it('只记录差异，合并后与修改后的配置一致', () => {
    const g = createDefaultConfig();
    const next = structuredClone(g);
    next.common.opacity = 0.5;
    next.style.params.angle = 45;
    next.content.font = { source: 'system', family: 'Arial' };
    const patch = diffConfig(g, next);
    expect(patch).toEqual({ common: { opacity: 0.5 }, style: { params: { angle: 45 } }, content: { font: { source: 'system', family: 'Arial' } } });
    expect(mergeOverride(g, patch)).toEqual(next);
  });

  it('没有改动时为空；改了样式时记录完整样式', () => {
    const g = createDefaultConfig();
    expect(isEmptyPatch(diffConfig(g, structuredClone(g)))).toBe(true);
    const next = { ...structuredClone(g), style: { id: 'corner', params: { position: 'tl' } } };
    const patch = diffConfig(g, next);
    expect(patch.style).toEqual({ id: 'corner', params: { position: 'tl' } });
  });

  it('之后修改全局，未覆盖的字段继续跟随全局', () => {
    const g = createDefaultConfig();
    const patch = diffConfig(g, { ...g, common: { ...g.common, opacity: 0.9 } });
    const g2 = { ...g, common: { ...g.common, color: '#ff0000' } };
    const m = mergeOverride(g2, patch);
    expect(m.common.opacity).toBe(0.9);
    expect(m.common.color).toBe('#ff0000');
  });
});

describe('layout', () => {
  it('平铺网格按比例缩放：尺寸放大 8 倍，单元数不变', () => {
    const a = tileGrid({ x: 0, y: 0, w: 800, h: 533 }, { angle: 30, cellW: 120, cellH: 60, stagger: 0.5, radius: 70 });
    const b = tileGrid({ x: 0, y: 0, w: 6400, h: 4264 }, { angle: 30, cellW: 960, cellH: 480, stagger: 0.5, radius: 560 });
    expect(b.length).toBe(a.length);
    expect(b[3].x / 8).toBeCloseTo(a[3].x, 6);
  });

  it('九宫格定位', () => {
    expect(anchorCenter('br', { x: 0, y: 0, w: 100, h: 50 }, 20, 10, 5, 5)).toEqual({ x: 85, y: 40 });
    expect(anchorCenter('mc', { x: 0, y: 0, w: 100, h: 50 }, 20, 10, 5, 5)).toEqual({ x: 50, y: 25 });
  });
});
