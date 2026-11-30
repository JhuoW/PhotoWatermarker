import { hexToRgba } from '../core/canvas';
import { defineStyle } from './types';

/** 横幅条带：横贯全图的半透明色条，条内放文字（可沿条带重复） */
export default defineStyle({
  id: 'band',
  name: '横幅条带',
  category: 'decor',
  order: 110,
  unused: ['jitter'],
  schema: {
    position: {
      type: 'select',
      label: '位置',
      default: 'bottom',
      group: '布局',
      options: [
        { value: 'top', label: '上' },
        { value: 'center', label: '中' },
        { value: 'bottom', label: '下' },
      ],
    },
    offset: {
      type: 'number',
      label: '距边缘',
      unit: 'short%',
      min: 0,
      max: 50,
      step: 0.5,
      default: 8,
      group: '布局',
      when: { key: 'position', is: ['top', 'bottom'] },
    },
    height: { type: 'number', label: '条带高度', unit: 'short%', min: 2, max: 40, step: 0.25, default: 9, group: '布局' },
    bandColor: { type: 'color', label: '条带颜色', default: '#000000', group: '条带' },
    bandOpacity: { type: 'number', label: '条带不透明度', unit: '%', min: 0, max: 1, step: 0.01, default: 0.42, group: '条带' },
    fontSize: { type: 'number', label: '字号', unit: 'short%', min: 0.5, max: 20, step: 0.1, default: 3.2, group: '文字' },
    repeat: { type: 'boolean', label: '沿条带重复', default: false, group: '文字' },
    repeatGap: { type: 'number', label: '重复间距', unit: 'short%', min: 0, max: 40, step: 0.5, default: 6, group: '文字', when: { key: 'repeat', is: true } },
  },
  presets: [{ id: 'default', name: '横幅条带', common: { color: '#ffffff', opacity: 1 } }],
  render({ ctx, params: p, px, unit, imageRect: r }) {
    const h = px(p.height);
    const y = p.position === 'top' ? r.y + px(p.offset) : p.position === 'bottom' ? r.y + r.h - px(p.offset) - h : r.y + (r.h - h) / 2;
    ctx.fillStyle = hexToRgba(p.bandColor, p.bandOpacity);
    ctx.fillRect(r.x, y, r.w, h);

    const fontPx = Math.min(px(p.fontSize), unit.fontPxForHeight(h * 0.85));
    const s = unit.sprite(fontPx);
    if (s.w === 0) return;
    const cy = y + h / 2;
    const cx = r.x + r.w / 2;
    if (!p.repeat) {
      s.draw(ctx, cx, cy);
      return;
    }
    const step = s.w + px(p.repeatGap);
    const n = Math.ceil(r.w / 2 / step) + 1;
    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x, y, r.w, h);
    ctx.clip();
    for (let i = -n; i <= n; i++) s.draw(ctx, cx + i * step, cy);
    ctx.restore();
  },
});
