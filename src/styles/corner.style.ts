import { hexToRgba } from '../core/canvas';
import { alignForAnchor, anchorCenter, jitterOf } from '../core/layout';
import { defineStyle } from './types';

/** 九宫格定位：角落或边缘的小水印，可加半透明底板 */
export default defineStyle({
  id: 'corner',
  name: '九宫格定位',
  category: 'single',
  order: 50,
  schema: {
    position: { type: 'anchor', label: '位置', default: 'br', group: '布局' },
    fontSize: { type: 'number', label: '字号', unit: 'short%', min: 0.5, max: 20, step: 0.1, default: 3, group: '文字' },
    marginX: { type: 'number', label: '水平边距', unit: 'short%', min: 0, max: 40, step: 0.25, default: 3, group: '布局' },
    marginY: { type: 'number', label: '垂直边距', unit: 'short%', min: 0, max: 40, step: 0.25, default: 3, group: '布局' },
    autoAlign: { type: 'boolean', label: '多行文字按位置对齐', default: true, group: '文字' },
    maxWidth: {
      type: 'number',
      label: '最大宽度',
      unit: '%',
      min: 0.1,
      max: 1,
      step: 0.01,
      default: 0.6,
      group: '文字',
      help: '超过图片宽度的这个比例时自动缩小字号',
    },
    plate: {
      type: 'select',
      label: '底板',
      default: 'none',
      group: '底板',
      options: [
        { value: 'none', label: '无' },
        { value: 'rect', label: '矩形' },
        { value: 'rounded', label: '圆角' },
      ],
    },
    plateColor: { type: 'color', label: '底板颜色', default: '#000000', group: '底板', when: { key: 'plate', is: ['rect', 'rounded'] } },
    plateOpacity: {
      type: 'number',
      label: '底板不透明度',
      unit: '%',
      min: 0,
      max: 1,
      step: 0.01,
      default: 0.45,
      group: '底板',
      when: { key: 'plate', is: ['rect', 'rounded'] },
    },
    platePadding: {
      type: 'number',
      label: '底板内边距',
      unit: '×',
      min: 0,
      max: 2,
      step: 0.05,
      default: 0.5,
      group: '底板',
      help: '相对字号',
      when: { key: 'plate', is: ['rect', 'rounded'] },
    },
  },
  presets: [
    {
      id: 'default',
      name: '九宫格定位',
      // 白字 + 淡阴影：深浅背景上都清晰
      common: { color: '#ffffff', opacity: 0.9, shadow: { enabled: true, opacity: 0.55, blur: 0.25, offsetX: 0.05, offsetY: 0.05 } },
    },
    {
      id: 'plate',
      name: '底板标签',
      params: { plate: 'rounded', fontSize: 2.6 },
      common: { color: '#ffffff', opacity: 1 },
    },
  ],
  render({ ctx, params: p, px, unit, imageRect, jitter }) {
    const hasPlate = p.plate !== 'none';
    const perPx = unit.measure(1).w + (hasPlate ? p.platePadding * 2 : 0);
    const fontPx = Math.min(px(p.fontSize), perPx > 0 ? (imageRect.w * p.maxWidth) / perPx : Infinity);
    const s = unit.sprite(fontPx, { align: p.autoAlign ? alignForAnchor(p.position) : undefined });
    if (s.w === 0) return;
    const pad = hasPlate ? fontPx * p.platePadding : 0;
    const bw = s.w + pad * 2;
    const bh = s.h + pad * 2;
    const c = anchorCenter(p.position, imageRect, bw, bh, px(p.marginX), px(p.marginY));
    const j = jitterOf(jitter);
    const x = c.x + j.dx;
    const y = c.y + j.dy;
    if (hasPlate) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(j.angle);
      ctx.fillStyle = hexToRgba(p.plateColor, p.plateOpacity);
      ctx.beginPath();
      ctx.roundRect(-bw / 2, -bh / 2, bw, bh, p.plate === 'rounded' ? Math.min(bh * 0.3, fontPx * 0.6) : 0);
      ctx.fill();
      ctx.restore();
    }
    s.draw(ctx, x, y, j.angle);
  },
});
