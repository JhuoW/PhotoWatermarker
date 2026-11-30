import { toCanvasAngle, tileGrid } from '../core/layout';
import { defineStyle } from './types';

export default defineStyle({
  id: 'diagonal-tile',
  name: '斜向平铺',
  category: 'tile',
  order: 10,
  description: '文字按角度重复铺满全图',
  schema: {
    fontSize: { type: 'number', label: '字号', unit: 'short%', min: 0.5, max: 20, step: 0.1, default: 3.2, group: '文字' },
    angle: { type: 'number', label: '角度', unit: '°', min: -90, max: 90, step: 1, default: 30, group: '布局' },
    rowGap: { type: 'number', label: '行距', unit: 'short%', min: 0, max: 60, step: 0.5, default: 9, group: '布局' },
    colGap: { type: 'number', label: '列距', unit: 'short%', min: 0, max: 60, step: 0.5, default: 7, group: '布局' },
    stagger: { type: 'number', label: '每行交错', unit: '%', min: 0, max: 1, step: 0.05, default: 0.5, group: '布局' },
  },
  presets: [{ id: 'default', name: '斜向平铺', common: { color: '#808080', opacity: 0.18 } }],
  render({ ctx, params: p, px, unit, imageRect, jitter }) {
    const fontPx = px(p.fontSize);
    const baseAngle = toCanvasAngle(p.angle);
    const s = unit.sprite(fontPx, { baseAngle });
    if (s.w === 0) return;
    const cells = tileGrid(imageRect, {
      angle: p.angle,
      cellW: s.w + px(p.colGap),
      cellH: s.h + px(p.rowGap),
      stagger: p.stagger,
      radius: Math.hypot(s.w, s.h) / 2 + fontPx,
      jitter,
    });
    for (const c of cells) s.draw(ctx, c.x, c.y, c.angle);
  },
});
