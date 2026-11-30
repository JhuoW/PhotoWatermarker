import { anchorCenter, jitterOf } from '../core/layout';
import { defineStyle } from './types';

/** 单个 Logo，九宫格定位（需要先在"水印内容"中上传 Logo） */
export default defineStyle({
  id: 'logo-single',
  name: 'Logo 单个',
  category: 'logo',
  order: 91,
  unused: ['fill', 'stroke'],
  schema: {
    position: { type: 'anchor', label: '位置', default: 'br', group: '布局' },
    size: { type: 'number', label: 'Logo 高度', unit: 'short%', min: 1, max: 80, step: 0.25, default: 10, group: '布局' },
    marginX: { type: 'number', label: '水平边距', unit: 'short%', min: 0, max: 40, step: 0.25, default: 3, group: '布局' },
    marginY: { type: 'number', label: '垂直边距', unit: 'short%', min: 0, max: 40, step: 0.25, default: 3, group: '布局' },
  },
  presets: [{ id: 'default', name: 'Logo 单个', common: { opacity: 0.85 } }],
  render({ ctx, params: p, px, logoUnit, imageRect, jitter }) {
    if (!logoUnit) return;
    const s = logoUnit.sprite(px(p.size));
    if (s.w === 0) return;
    const c = anchorCenter(p.position, imageRect, s.w, s.h, px(p.marginX), px(p.marginY));
    const j = jitterOf(jitter);
    s.draw(ctx, c.x + j.dx, c.y + j.dy, j.angle);
  },
});
