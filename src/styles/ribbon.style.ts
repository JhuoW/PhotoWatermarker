import { hexToRgba } from '../core/canvas';
import { defineStyle } from './types';

const CORNERS = {
  tl: [0, 0, 1, 1],
  tr: [1, 0, -1, 1],
  bl: [0, 1, 1, -1],
  br: [1, 1, -1, -1],
} as const;

/** 角标斜带：45° 色带斜跨图片一角，带内放第一行文字（类似 "SAMPLE" 角标） */
export default defineStyle({
  id: 'ribbon',
  name: '角标斜带',
  category: 'decor',
  order: 100,
  unused: ['color', 'jitter'],
  schema: {
    corner: {
      type: 'select',
      label: '角落',
      default: 'tr',
      group: '布局',
      options: [
        { value: 'tl', label: '左上' },
        { value: 'tr', label: '右上' },
        { value: 'bl', label: '左下' },
        { value: 'br', label: '右下' },
      ],
    },
    bandWidth: { type: 'number', label: '色带宽度', unit: 'short%', min: 2, max: 25, step: 0.25, default: 8, group: '布局' },
    distance: { type: 'number', label: '距角落', unit: 'short%', min: 5, max: 60, step: 0.5, default: 20, group: '布局' },
    bandColor: { type: 'color', label: '色带颜色', default: '#d32f2f', group: '颜色' },
    textColor: { type: 'color', label: '文字颜色', default: '#ffffff', group: '颜色' },
    textScale: { type: 'number', label: '文字大小', unit: '%', min: 0.25, max: 0.9, step: 0.01, default: 0.5, group: '颜色', help: '相对色带宽度' },
    bandShadow: { type: 'boolean', label: '色带投影', default: true, group: '颜色' },
  },
  presets: [{ id: 'default', name: '角标斜带', common: { opacity: 1 } }],
  render({ ctx, params: p, px, lines, makeUnit, imageRect: r }) {
    // 色带只有一行高：使用第一行非空文字
    const unit = makeUnit([lines.find((l) => l.trim()) ?? '']);
    const [fx, fy, sx, sy] = CORNERS[p.corner as keyof typeof CORNERS] ?? CORNERS.tr;
    const d = px(p.distance);
    const bw = px(p.bandWidth);
    const u = { x: sx / Math.SQRT2, y: sy / Math.SQRT2 };
    const P = { x: r.x + fx * r.w + u.x * d, y: r.y + fy * r.h + u.y * d };
    // 色带方向与对角线垂直，取从左到右的那个方向，文字不倒置
    let v = { x: -u.y, y: u.x };
    if (v.x < 0) v = { x: -v.x, y: -v.y };
    const angle = Math.atan2(v.y, v.x);
    const len = d * 2 + bw * 2;

    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();
    ctx.translate(P.x, P.y);
    ctx.rotate(angle);
    if (p.bandShadow) {
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = bw * 0.25;
      ctx.shadowOffsetY = bw * 0.06;
    }
    ctx.fillStyle = hexToRgba(p.bandColor, 1);
    ctx.fillRect(-len / 2, -bw / 2, len, bw);
    ctx.restore();

    // 文字：受色带高度和弦长双重限制
    const fontPx = Math.min(unit.fontPxForHeight(bw * p.textScale), unit.fontPxForWidth(d * 2 - bw * 1.2));
    const s = unit.sprite(fontPx, { color: p.textColor, baseAngle: angle });
    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();
    s.draw(ctx, P.x, P.y, angle);
    ctx.restore();
  },
});
