import { toCanvasAngle, tileGrid } from '../core/layout';
import { defineStyle } from './types';

/** Logo 平铺（需要先在"水印内容"中上传 Logo） */
export default defineStyle({
  id: 'logo-tile',
  name: 'Logo 平铺',
  category: 'logo',
  order: 90,
  unused: ['fill', 'stroke'],
  schema: {
    size: { type: 'number', label: 'Logo 高度', unit: 'short%', min: 1, max: 40, step: 0.25, default: 7, group: '布局' },
    angle: { type: 'number', label: '角度', unit: '°', min: -90, max: 90, step: 1, default: 30, group: '布局' },
    rowGap: { type: 'number', label: '行距', unit: 'short%', min: 0, max: 60, step: 0.5, default: 9, group: '布局' },
    colGap: { type: 'number', label: '列距', unit: 'short%', min: 0, max: 60, step: 0.5, default: 9, group: '布局' },
    stagger: { type: 'number', label: '每行交错', unit: '%', min: 0, max: 1, step: 0.05, default: 0.5, group: '布局' },
  },
  presets: [{ id: 'default', name: 'Logo 平铺', common: { opacity: 0.2 } }],
  render({ ctx, params: p, px, logoUnit, imageRect, jitter }) {
    if (!logoUnit) return;
    const h = px(p.size);
    const s = logoUnit.sprite(h, { baseAngle: toCanvasAngle(p.angle) });
    if (s.w === 0) return;
    const cells = tileGrid(imageRect, {
      angle: p.angle,
      cellW: s.w + px(p.colGap),
      cellH: s.h + px(p.rowGap),
      stagger: p.stagger,
      radius: Math.hypot(s.w, s.h) / 2 + h * 0.3,
      jitter,
    });
    for (const c of cells) s.draw(ctx, c.x, c.y, c.angle);
  },
});
