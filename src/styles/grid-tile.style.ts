import { tileGrid } from '../core/layout';
import { defineStyle } from './types';

/** 网格平铺：不旋转，整齐排列 */
export default defineStyle({
  id: 'grid-tile',
  name: '网格平铺',
  category: 'tile',
  order: 20,
  schema: {
    fontSize: { type: 'number', label: '字号', unit: 'short%', min: 0.5, max: 20, step: 0.1, default: 3, group: '文字' },
    rowGap: { type: 'number', label: '行距', unit: 'short%', min: 0, max: 60, step: 0.5, default: 10, group: '布局' },
    colGap: { type: 'number', label: '列距', unit: 'short%', min: 0, max: 60, step: 0.5, default: 9, group: '布局' },
    stagger: { type: 'number', label: '每行交错', unit: '%', min: 0, max: 1, step: 0.05, default: 0, group: '布局' },
  },
  presets: [{ id: 'default', name: '网格平铺', common: { color: '#808080', opacity: 0.16 } }],
  render({ ctx, params: p, px, unit, imageRect, jitter }) {
    const fontPx = px(p.fontSize);
    const s = unit.sprite(fontPx);
    if (s.w === 0) return;
    const cells = tileGrid(imageRect, {
      angle: 0,
      cellW: s.w + px(p.colGap),
      cellH: s.h + px(p.rowGap),
      stagger: p.stagger,
      radius: Math.hypot(s.w, s.h) / 2 + fontPx,
      jitter,
    });
    for (const c of cells) s.draw(ctx, c.x, c.y, c.angle);
  },
});
