import { defineStyle } from './types';

/** 四边环绕文字：小字沿图片四边循环排列（类似证书 / 票据的微缩边框） */
export default defineStyle({
  id: 'edge-text',
  name: '四边环绕文字',
  category: 'decor',
  order: 120,
  unused: ['jitter'],
  schema: {
    fontSize: { type: 'number', label: '字号', unit: 'short%', min: 0.4, max: 5, step: 0.05, default: 1.1, group: '文字' },
    margin: { type: 'number', label: '距边缘', unit: 'short%', min: 0, max: 15, step: 0.1, default: 2.2, group: '布局' },
    gap: { type: 'number', label: '重复间距', unit: 'short%', min: 0, max: 10, step: 0.1, default: 1.5, group: '布局' },
    border: { type: 'boolean', label: '内外细线', default: true, group: '线条' },
    lineWidth: {
      type: 'number',
      label: '线宽',
      unit: 'short%',
      min: 0.02,
      max: 0.5,
      step: 0.01,
      default: 0.08,
      group: '线条',
      when: { key: 'border', is: true },
    },
  },
  presets: [{ id: 'default', name: '四边环绕文字', common: { color: '#9c7c38', opacity: 0.65 } }],
  render({ ctx, params: p, px, lines, imageRect: r, config, makeUnit }) {
    const text = lines.filter((l) => l.trim()).join('   ');
    if (!text) return;
    const unit = makeUnit([text]);
    const fs = px(p.fontSize);
    const m = px(p.margin);
    const gap = px(p.gap);
    const s = unit.sprite(fs, { align: 'center' });
    if (s.w === 0) return;
    const th = s.h;

    /** 沿一条边均匀排列：from→to 为文字中心线上的起止点 */
    const edge = (x0: number, y0: number, x1: number, y1: number, angle: number) => {
      const len = Math.hypot(x1 - x0, y1 - y0);
      const n = Math.max(1, Math.floor((len + gap) / (s.w + gap)));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        s.draw(ctx, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, angle);
      }
    };
    const L = r.x + m;
    const T = r.y + m;
    const R = r.x + r.w - m;
    const B = r.y + r.h - m;
    // 四角各留出一个字高的方块，文字按顺时针方向阅读
    edge(L + th, T + th / 2, R - th, T + th / 2, 0);
    edge(R - th / 2, T + th, R - th / 2, B - th, Math.PI / 2);
    edge(R - th, B - th / 2, L + th, B - th / 2, Math.PI);
    edge(L + th / 2, B - th, L + th / 2, T + th, -Math.PI / 2);

    if (p.border) {
      const lw = Math.max(0.05, px(p.lineWidth));
      const g = th * 0.25;
      ctx.save();
      ctx.strokeStyle = config.common.color;
      ctx.lineWidth = lw;
      ctx.strokeRect(L - g, T - g, R - L + g * 2, B - T + g * 2);
      ctx.strokeRect(L + th + g, T + th + g, R - L - (th + g) * 2, B - T - (th + g) * 2);
      ctx.restore();
    }
  },
});
