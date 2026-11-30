import { type Ctx2D, createCanvas, ctx2d, releaseCanvas, resizeTo } from '../core/canvas';
import { BUILTIN_FAMILY, fontStack } from '../core/fonts';
import { anchorCenter, jitterOf, toCanvasAngle } from '../core/layout';
import { defineStyle } from './types';

/** 印章字体：宋体 / 楷体 / 跟随水印内容；都以内置思源黑体兜底 */
function sealFont(kind: string, contentStack: string): string {
  const fallback = `"${BUILTIN_FAMILY}", serif`;
  if (kind === 'song') return `"SimSun", "Songti SC", "STSong", "Noto Serif CJK SC", "Source Han Serif SC", ${fallback}`;
  if (kind === 'kai') return `"KaiTi", "STKaiti", "Kaiti SC", ${fallback}`;
  return contentStack;
}

function star(x: Ctx2D, r: number) {
  x.beginPath();
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 === 0 ? r : r * 0.382;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    x.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  x.closePath();
  x.fill();
}

/**
 * 圆形 / 椭圆印章：第 1 行文字沿圆环排列，第 2 行（可选）为底部横排文字，中心为五角星 / 文字 / Logo。
 */
export default defineStyle({
  id: 'seal',
  name: '圆形印章',
  category: 'decor',
  order: 60,
  unused: ['fill', 'stroke', 'shadow', 'effect'],
  schema: {
    diameter: { type: 'number', label: '直径', unit: 'short%', min: 6, max: 80, step: 0.5, default: 24, group: '布局' },
    shape: {
      type: 'select',
      label: '形状',
      default: 'circle',
      group: '布局',
      options: [
        { value: 'circle', label: '圆形' },
        { value: 'ellipse', label: '椭圆' },
      ],
    },
    position: { type: 'anchor', label: '位置', default: 'br', group: '布局' },
    marginX: { type: 'number', label: '水平边距', unit: 'short%', min: 0, max: 40, step: 0.25, default: 5, group: '布局' },
    marginY: { type: 'number', label: '垂直边距', unit: 'short%', min: 0, max: 40, step: 0.25, default: 5, group: '布局' },
    rotation: { type: 'number', label: '旋转', unit: '°', min: -60, max: 60, step: 1, default: -8, group: '布局' },
    center: {
      type: 'select',
      label: '中心',
      default: 'star',
      group: '内容',
      options: [
        { value: 'star', label: '五角星' },
        { value: 'text', label: '文字' },
        { value: 'logo', label: 'Logo' },
        { value: 'none', label: '无' },
      ],
    },
    centerText: { type: 'text', label: '中心文字', default: '印', group: '内容', when: { key: 'center', is: 'text' } },
    subText: { type: 'boolean', label: '第 2 行作为底部横排文字', default: true, group: '内容' },
    font: {
      type: 'select',
      label: '字体',
      default: 'song',
      group: '内容',
      options: [
        { value: 'song', label: '宋体' },
        { value: 'kai', label: '楷体' },
        { value: 'content', label: '跟随内容' },
      ],
    },
    bold: { type: 'boolean', label: '加粗', default: true, group: '内容' },
    ringSize: { type: 'number', label: '环形文字大小', unit: '%', min: 0.06, max: 0.22, step: 0.005, default: 0.13, group: '细节', help: '相对直径' },
    arcSpan: { type: 'number', label: '文字弧度', unit: '°', min: 90, max: 330, step: 5, default: 240, group: '细节' },
    borderWidth: { type: 'number', label: '外圈线宽', unit: '%', min: 0.01, max: 0.08, step: 0.002, default: 0.035, group: '细节', help: '相对直径' },
    innerRing: { type: 'boolean', label: '内圈细线', default: false, group: '细节' },
    distress: { type: 'number', label: '做旧', unit: '%', min: 0, max: 1, step: 0.05, default: 0.3, group: '细节' },
  },
  presets: [
    { id: 'default', name: '圆形印章', common: { color: '#d0021b', opacity: 0.85, blendMode: 'multiply' } },
    {
      id: 'ellipse',
      name: '椭圆印章',
      params: { shape: 'ellipse', center: 'none', diameter: 28, arcSpan: 220, innerRing: true },
      common: { color: '#d0021b', opacity: 0.85, blendMode: 'multiply' },
    },
  ],
  render({ ctx, params: p, px, lines, imageRect, config, logo, rng, jitter }) {
    const D = px(p.diameter);
    const a = D / 2;
    const b = p.shape === 'ellipse' ? a * 0.68 : a;
    const color = config.common.color;
    const content = config.content;
    const weight = p.bold ? 700 : content.weight;
    const family = sealFont(p.font, fontStack(content.font));

    const pad = Math.ceil(D * 0.04);
    const tc = createCanvas(a * 2 + pad * 2, b * 2 + pad * 2);
    const x = ctx2d(tc);
    x.translate(pad + a, pad + b);
    x.strokeStyle = color;
    x.fillStyle = color;
    x.textAlign = 'center';
    x.textBaseline = 'middle';

    // 外圈 / 内圈
    const bw = D * p.borderWidth;
    x.lineWidth = bw;
    x.beginPath();
    x.ellipse(0, 0, a - bw / 2, b - bw / 2, 0, 0, Math.PI * 2);
    x.stroke();
    let inset = bw;
    if (p.innerRing) {
      const g = bw * 1.6;
      x.lineWidth = bw * 0.35;
      x.beginPath();
      x.ellipse(0, 0, a - bw - g, b - bw - g, 0, 0, Math.PI * 2);
      x.stroke();
      inset = bw + g + bw * 0.35;
    }

    // 环形文字：均匀分布在顶部弧上，字头朝外
    const ring = Array.from(lines[0] ?? '').filter((ch) => ch.trim() !== '');
    const fs = D * p.ringSize;
    if (ring.length) {
      const ra = a - inset - fs * 0.72;
      const rb = b - inset - fs * 0.72;
      const span = (p.arcSpan * Math.PI) / 180;
      const start = -Math.PI / 2 - span / 2;
      // 字太挤时横向压缩
      const arcPer = (span * (ra + rb)) / 2 / ring.length;
      const squeeze = Math.min(1, arcPer / (fs * 0.98));
      x.font = `${weight} ${fs}px ${family}`;
      ring.forEach((ch, i) => {
        const t = start + (span * (i + 0.5)) / ring.length;
        const nx = Math.cos(t) / ra;
        const ny = Math.sin(t) / rb;
        x.save();
        x.translate(ra * Math.cos(t), rb * Math.sin(t));
        x.rotate(Math.atan2(ny, nx) + Math.PI / 2);
        x.scale(squeeze, 1);
        x.fillText(ch, 0, 0);
        x.restore();
      });
    }

    // 底部横排文字
    const sub = p.subText ? (lines[1] ?? '').trim() : '';
    if (sub) {
      const sfs = fs * 0.85;
      x.font = `${weight} ${sfs}px ${family}`;
      const maxW = a * 1.15;
      const w = x.measureText(sub).width;
      x.save();
      x.translate(0, b * 0.52);
      if (w > maxW) x.scale(maxW / w, 1);
      x.fillText(sub, 0, 0);
      x.restore();
    }

    // 中心
    const cy = sub ? -b * 0.06 : 0;
    const cr = Math.min(a, b) * 0.3;
    if (p.center === 'star') {
      x.save();
      x.translate(0, cy);
      star(x, cr);
      x.restore();
    } else if (p.center === 'text' && p.centerText.trim()) {
      const t = p.centerText.trim();
      x.font = `${weight} ${cr * 1.5}px ${family}`;
      const w = x.measureText(t).width;
      x.save();
      x.translate(0, cy);
      const maxW = a * 0.9;
      if (w > maxW) x.scale(maxW / w, 1);
      x.fillText(t, 0, 0);
      x.restore();
    } else if (p.center === 'logo' && logo) {
      const k = Math.min((cr * 2.1) / logo.width, (cr * 2.1) / logo.height);
      const lw = logo.width * k;
      const lh = logo.height * k;
      const img = resizeTo(logo, lw, lh);
      const ic = ctx2d(img);
      ic.globalCompositeOperation = 'source-in';
      ic.fillStyle = color;
      ic.fillRect(0, 0, img.width, img.height);
      x.drawImage(img, -lw / 2, cy - lh / 2, lw, lh);
      releaseCanvas(img);
    }

    // 做旧：随机擦除细小斑点与几处淡化（大小与直径成比例，不同分辨率外观一致）
    if (p.distress > 0) {
      x.globalCompositeOperation = 'destination-out';
      const specks = Math.round(p.distress * 700);
      for (let i = 0; i < specks; i++) {
        const t = rng() * Math.PI * 2;
        const rr = Math.sqrt(rng());
        const r = D * (0.002 + rng() * 0.006);
        x.globalAlpha = 0.5 + rng() * 0.5;
        x.beginPath();
        x.arc(Math.cos(t) * a * rr, Math.sin(t) * b * rr, r, 0, Math.PI * 2);
        x.fill();
      }
      const blots = Math.round(p.distress * 10);
      for (let i = 0; i < blots; i++) {
        const t = rng() * Math.PI * 2;
        const rr = 0.5 + rng() * 0.5;
        x.globalAlpha = 0.15 + rng() * 0.3;
        x.beginPath();
        x.arc(Math.cos(t) * a * rr, Math.sin(t) * b * rr, D * (0.04 + rng() * 0.08), 0, Math.PI * 2);
        x.fill();
      }
      x.globalAlpha = 1;
      x.globalCompositeOperation = 'source-over';
    }

    const c = anchorCenter(p.position, imageRect, a * 2, b * 2, px(p.marginX), px(p.marginY));
    const j = jitterOf(jitter);
    ctx.save();
    ctx.translate(c.x + j.dx, c.y + j.dy);
    ctx.rotate(toCanvasAngle(p.rotation) + j.angle);
    ctx.drawImage(tc, -tc.width / 2, -tc.height / 2);
    ctx.restore();
    releaseCanvas(tc);
  },
});
