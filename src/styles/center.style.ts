import { jitterOf, toCanvasAngle } from '../core/layout';
import { defineStyle } from './types';

/** 居中大字（可选边框）；描边空心字 / 阴影字 / 浮雕 / 雕刻 也是它的预设 */
export default defineStyle({
  id: 'center',
  name: '居中大字',
  category: 'single',
  order: 40,
  schema: {
    fontSize: { type: 'number', label: '字号', unit: 'short%', min: 1, max: 40, step: 0.1, default: 9, group: '文字' },
    maxWidth: {
      type: 'number',
      label: '最大宽度',
      unit: '%',
      min: 0.2,
      max: 1,
      step: 0.01,
      default: 0.9,
      group: '文字',
      help: '文字（含边框）超过图片宽度的这个比例时自动缩小字号',
    },
    rotation: { type: 'number', label: '旋转', unit: '°', min: -90, max: 90, step: 1, default: 0, group: '布局' },
    offsetX: { type: 'number', label: '水平偏移', unit: 'short%', min: -60, max: 60, step: 0.5, default: 0, group: '布局' },
    offsetY: { type: 'number', label: '垂直偏移', unit: 'short%', min: -60, max: 60, step: 0.5, default: 0, group: '布局' },
    frame: {
      type: 'select',
      label: '边框',
      default: 'none',
      group: '边框',
      options: [
        { value: 'none', label: '无' },
        { value: 'rect', label: '矩形' },
        { value: 'rounded', label: '圆角' },
        { value: 'double', label: '双线' },
      ],
    },
    framePadding: {
      type: 'number',
      label: '内边距',
      unit: '×',
      min: 0,
      max: 2,
      step: 0.05,
      default: 0.45,
      group: '边框',
      help: '相对字号',
      when: { key: 'frame', is: ['rect', 'rounded', 'double'] },
    },
    frameWidth: {
      type: 'number',
      label: '线宽',
      unit: 'short%',
      min: 0.05,
      max: 3,
      step: 0.05,
      default: 0.45,
      group: '边框',
      when: { key: 'frame', is: ['rect', 'rounded', 'double'] },
    },
  },
  presets: [
    { id: 'default', name: '居中大字', common: { color: '#ffffff', opacity: 0.45 } },
    { id: 'framed', name: '居中加框', params: { frame: 'double', fontSize: 7 }, common: { color: '#c62828', opacity: 0.6 } },
    {
      id: 'hollow',
      name: '描边空心字',
      params: { fontSize: 12 },
      common: { color: '#ffffff', opacity: 0.85, fill: 'hollow', stroke: { enabled: true, width: 0.18 } },
    },
    {
      id: 'shadow',
      name: '阴影字',
      common: { color: '#ffffff', opacity: 0.9, shadow: { enabled: true, color: '#000000', opacity: 0.55, blur: 0.8, offsetX: 0.25, offsetY: 0.25 } },
    },
    {
      id: 'emboss',
      name: '浮雕',
      params: { fontSize: 12 },
      // 中性灰 + 叠加混合：主体不改变原图，只留下亮边与暗边
      common: { color: '#808080', opacity: 1, blendMode: 'overlay', effect: { kind: 'emboss', depth: 0.22, strength: 0.85 } },
    },
    {
      id: 'engrave',
      name: '雕刻',
      params: { fontSize: 12 },
      common: { color: '#808080', opacity: 1, blendMode: 'overlay', effect: { kind: 'engrave', depth: 0.22, strength: 0.85 } },
    },
  ],
  render({ ctx, params: p, px, unit, imageRect: r, config, jitter }) {
    const th = toCanvasAngle(p.rotation);
    // 自动缩小：文字块（含边框内边距与线宽）不超过可用宽度；旋转超过 45° 时以图片高度为准
    const hasFrame = p.frame !== 'none';
    const avail = (Math.abs(p.rotation) > 45 ? r.h : r.w) * p.maxWidth - (hasFrame ? px(p.frameWidth) * 4 : 0);
    const perPx = unit.measure(1).w + (hasFrame ? p.framePadding * 2 : 0);
    const fontPx = Math.min(px(p.fontSize), perPx > 0 ? avail / perPx : Infinity);
    const s = unit.sprite(fontPx, { baseAngle: th });
    if (s.w === 0) return;
    const j = jitterOf(jitter);
    const cx = r.x + r.w / 2 + px(p.offsetX) + j.dx;
    const cy = r.y + r.h / 2 + px(p.offsetY) + j.dy;
    s.draw(ctx, cx, cy, th + j.angle);

    if (p.frame === 'none') return;
    const lw = px(p.frameWidth);
    const pad = fontPx * p.framePadding;
    const w = s.w + pad * 2;
    const h = s.h + pad * 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(th + j.angle);
    ctx.strokeStyle = config.common.color;
    ctx.lineJoin = 'round';
    const box = (bw: number, bh: number, radius: number) => {
      ctx.beginPath();
      ctx.roundRect(-bw / 2, -bh / 2, bw, bh, radius);
      ctx.stroke();
    };
    if (p.frame === 'double') {
      ctx.lineWidth = lw;
      box(w + lw * 3, h + lw * 3, 0);
      ctx.lineWidth = lw * 0.45;
      box(w, h, 0);
    } else {
      ctx.lineWidth = lw;
      box(w, h, p.frame === 'rounded' ? Math.min(w, h) * 0.22 : 0);
    }
    ctx.restore();
  },
});
