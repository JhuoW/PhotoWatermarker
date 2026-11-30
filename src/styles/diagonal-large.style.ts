import { DEG } from '../core/layout';
import { defineStyle } from './types';

/** 类似 IEEE 期刊 proof 稿：单个超大浅灰文字沿对角线贯穿全图，字号按对角线长度自动适配 */
export default defineStyle({
  id: 'diagonal-large',
  name: '大号对角',
  category: 'single',
  order: 30,
  schema: {
    span: { type: 'number', label: '占对角线长度', unit: '%', min: 0.2, max: 1.2, step: 0.01, default: 0.82, group: '布局' },
    direction: {
      type: 'select',
      label: '方向',
      default: 'up',
      group: '布局',
      options: [
        { value: 'up', label: '↗ 左下到右上' },
        { value: 'down', label: '↘ 左上到右下' },
      ],
    },
    cross: { type: 'boolean', label: '双对角交叉（X）', default: false, group: '布局' },
    maxHeight: {
      type: 'number',
      label: '文字块最大高度',
      unit: 'short%',
      min: 5,
      max: 100,
      step: 1,
      default: 45,
      group: '布局',
      help: '文字很短时避免字号过大',
    },
  },
  presets: [
    { id: 'default', name: '大号对角', common: { color: '#9a9a9a', opacity: 0.3 } },
    { id: 'cross', name: '对角交叉', params: { cross: true, span: 0.75 }, common: { color: '#9a9a9a', opacity: 0.22 } },
  ],
  render({ ctx, params: p, px, unit, imageRect: r, jitter }) {
    const diag = Math.hypot(r.w, r.h);
    const fontPx = Math.min(unit.fontPxForWidth(diag * p.span), unit.fontPxForHeight(px(p.maxHeight)));
    const a = Math.atan2(r.h, r.w);
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const dirs = p.cross ? [-a, a] : [p.direction === 'up' ? -a : a];
    for (const th of dirs) {
      const s = unit.sprite(fontPx, { baseAngle: th });
      const ja = jitter ? (jitter.rng() * 2 - 1) * jitter.angle * DEG : 0;
      const jx = jitter ? (jitter.rng() * 2 - 1) * jitter.offset : 0;
      const jy = jitter ? (jitter.rng() * 2 - 1) * jitter.offset : 0;
      s.draw(ctx, cx + jx, cy + jy, th + ja);
    }
  },
});
