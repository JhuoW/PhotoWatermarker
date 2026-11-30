import type { Ctx2D } from '../core/canvas';
import { toCanvasAngle, tileGrid } from '../core/layout';
import type { Rect } from '../core/types';
import { defineStyle } from './types';

/** 一组平行直线（以区域中心为原点旋转），覆盖整个区域 */
function parallelLines(ctx: Ctx2D, r: Rect, angleDeg: number, spacing: number) {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const R = Math.hypot(r.w, r.h) / 2 + spacing;
  const th = toCanvasAngle(angleDeg);
  const n = Math.ceil(R / spacing);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(th);
  ctx.beginPath();
  for (let k = -n; k <= n; k++) {
    ctx.moveTo(-R, k * spacing);
    ctx.lineTo(R, k * spacing);
  }
  ctx.stroke();
  ctx.restore();
}

/** 两组相位相反的正弦波，交织成类似钞票的防伪波纹 */
function waves(ctx: Ctx2D, r: Rect, spacing: number) {
  const amp = spacing * 0.45;
  const lambda = spacing * 5;
  const step = lambda / 24;
  ctx.beginPath();
  for (const phase of [0, Math.PI]) {
    for (let y0 = r.y - spacing; y0 <= r.y + r.h + spacing; y0 += spacing) {
      for (let x = r.x - step; x <= r.x + r.w + step; x += step) {
        const y = y0 + amp * Math.sin(((x - r.x) / lambda) * Math.PI * 2 + phase);
        if (x <= r.x - step + 1e-6) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    }
  }
  ctx.stroke();
}

/** 密集防伪纹：小字号高密度平铺，可叠加细线网格或波纹 */
export default defineStyle({
  id: 'dense',
  name: '密集防伪纹',
  category: 'tile',
  order: 80,
  schema: {
    fontSize: { type: 'number', label: '字号', unit: 'short%', min: 0.3, max: 4, step: 0.05, default: 0.9, group: '文字' },
    angle: { type: 'number', label: '角度', unit: '°', min: -90, max: 90, step: 1, default: 30, group: '布局' },
    rowGap: { type: 'number', label: '行距', unit: 'short%', min: 0, max: 10, step: 0.05, default: 0.7, group: '布局' },
    colGap: { type: 'number', label: '列距', unit: 'short%', min: 0, max: 10, step: 0.05, default: 1.2, group: '布局' },
    stagger: { type: 'number', label: '每行交错', unit: '%', min: 0, max: 1, step: 0.05, default: 0.5, group: '布局' },
    lines: {
      type: 'select',
      label: '叠加线条',
      default: 'none',
      group: '线条',
      options: [
        { value: 'none', label: '无' },
        { value: 'diagonal', label: '斜线' },
        { value: 'cross', label: '交叉网格' },
        { value: 'wave', label: '波纹' },
      ],
    },
    lineSpacing: {
      type: 'number',
      label: '线距',
      unit: 'short%',
      min: 0.3,
      max: 10,
      step: 0.05,
      default: 1.6,
      group: '线条',
      when: { key: 'lines', is: ['diagonal', 'cross', 'wave'] },
    },
    lineWidth: {
      type: 'number',
      label: '线宽',
      unit: 'short%',
      min: 0.01,
      max: 0.5,
      step: 0.01,
      default: 0.06,
      group: '线条',
      when: { key: 'lines', is: ['diagonal', 'cross', 'wave'] },
    },
    lineAngle: {
      type: 'number',
      label: '线条角度',
      unit: '°',
      min: -90,
      max: 90,
      step: 1,
      default: -45,
      group: '线条',
      when: { key: 'lines', is: ['diagonal', 'cross'] },
    },
    lineAlpha: {
      type: 'number',
      label: '线条浓度',
      unit: '%',
      min: 0,
      max: 1,
      step: 0.05,
      default: 0.6,
      group: '线条',
      when: { key: 'lines', is: ['diagonal', 'cross', 'wave'] },
    },
  },
  presets: [
    { id: 'default', name: '密集防伪纹', common: { color: '#7a7a7a', opacity: 0.16 } },
    { id: 'grid', name: '防伪纹+斜线网格', params: { lines: 'cross' }, common: { color: '#7a7a7a', opacity: 0.16 } },
    { id: 'wave', name: '波纹防伪', params: { lines: 'wave', fontSize: 0.8, lineAlpha: 0.5 }, common: { color: '#2f6db3', opacity: 0.18 } },
  ],
  render({ ctx, params: p, px, unit, imageRect: r, config, jitter }) {
    const fontPx = px(p.fontSize);
    const s = unit.sprite(fontPx, { baseAngle: toCanvasAngle(p.angle) });
    if (s.w > 0) {
      const cells = tileGrid(r, {
        angle: p.angle,
        cellW: s.w + px(p.colGap),
        cellH: s.h + px(p.rowGap),
        stagger: p.stagger,
        radius: Math.hypot(s.w, s.h) / 2 + fontPx,
        jitter,
      });
      for (const c of cells) s.draw(ctx, c.x, c.y, c.angle);
    }
    if (p.lines === 'none') return;
    const sp = Math.max(1, px(p.lineSpacing));
    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();
    ctx.globalAlpha = p.lineAlpha;
    ctx.strokeStyle = config.common.color;
    // 不设下限：小于 1px 的线由抗锯齿体现为更淡的细线，与大图上的视觉比例一致
    ctx.lineWidth = Math.max(0.05, px(p.lineWidth));
    if (p.lines === 'wave') waves(ctx, r, sp);
    else {
      parallelLines(ctx, r, p.lineAngle, sp);
      if (p.lines === 'cross') parallelLines(ctx, r, p.lineAngle + 90, sp);
    }
    ctx.restore();
  },
});
