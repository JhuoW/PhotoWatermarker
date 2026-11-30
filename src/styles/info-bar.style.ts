import { resizeTo, releaseCanvas } from '../core/canvas';
import type { UnitPainter } from '../core/unit';
import { defineStyle } from './types';

/**
 * 底部信息条（相机水印边框）：在图片下方（或上方 / 四周）扩展纯色区域放文字。
 * 文字规则：第 1 行为主信息，其余行为次要信息；"左右分栏"时每行用 | 分隔左右两栏。
 * 例：{camera}|{focal} {aperture} {shutter} {iso}
 *     {exif_date} {exif_time}|{lens}
 */
export default defineStyle({
  id: 'info-bar',
  name: '底部信息条',
  category: 'frame',
  order: 70,
  // 全部绘制在输出画布本体上，不受水印不透明度/混合/衬底影响
  unused: ['color', 'opacity', 'blend', 'layer', 'fill', 'stroke', 'shadow', 'effect', 'jitter'],
  schema: {
    placement: {
      type: 'select',
      label: '位置',
      default: 'bottom',
      group: '布局',
      options: [
        { value: 'bottom', label: '底部' },
        { value: 'top', label: '顶部' },
        { value: 'frame', label: '四周边框' },
      ],
    },
    barHeight: { type: 'number', label: '信息条高度', unit: 'short%', min: 3, max: 40, step: 0.5, default: 10, group: '布局' },
    sideWidth: {
      type: 'number',
      label: '边框宽度',
      unit: 'short%',
      min: 0,
      max: 15,
      step: 0.25,
      default: 3.5,
      group: '布局',
      when: { key: 'placement', is: 'frame' },
    },
    barColor: { type: 'color', label: '底色', default: '#ffffff', group: '布局' },
    layout: {
      type: 'select',
      label: '文字排列',
      default: 'center',
      group: '文字',
      help: '左右分栏：每行用 | 分隔左右两栏，如 {camera}|{focal} {aperture} {shutter} {iso}',
      options: [
        { value: 'center', label: '居中' },
        { value: 'left', label: '靠左' },
        { value: 'split', label: '左右分栏' },
      ],
    },
    fontSize: { type: 'number', label: '主文字字号', unit: 'short%', min: 0.6, max: 8, step: 0.05, default: 2.4, group: '文字' },
    secondaryScale: { type: 'number', label: '次要文字比例', unit: '×', min: 0.4, max: 1, step: 0.02, default: 0.72, group: '文字' },
    primaryColor: { type: 'color', label: '主文字颜色', default: '#222222', group: '文字' },
    secondaryColor: { type: 'color', label: '次要文字颜色', default: '#8a8a8a', group: '文字' },
    padding: { type: 'number', label: '左右留白', unit: 'short%', min: 0, max: 20, step: 0.25, default: 4, group: '文字' },
    showLogo: { type: 'boolean', label: '显示 Logo（需先上传）', default: true, group: 'Logo' },
    divider: { type: 'boolean', label: 'Logo 后加分隔线', default: true, group: 'Logo', when: { key: 'layout', is: 'split' } },
  },
  presets: [
    { id: 'default', name: '底部信息条', params: { layout: 'split' } },
    { id: 'polaroid', name: '拍立得边框', params: { placement: 'frame', barHeight: 14, layout: 'center' } },
  ],
  frame(img, p, px) {
    const bar = px(p.barHeight);
    if (p.placement === 'top') {
      return { width: img.width, height: img.height + bar, imageRect: { x: 0, y: bar, w: img.width, h: img.height }, background: p.barColor };
    }
    if (p.placement === 'frame') {
      const s = px(p.sideWidth);
      return {
        width: img.width + s * 2,
        height: img.height + s + bar,
        imageRect: { x: s, y: s, w: img.width, h: img.height },
        background: p.barColor,
      };
    }
    return { width: img.width, height: img.height + bar, imageRect: { x: 0, y: 0, w: img.width, h: img.height }, background: p.barColor };
  },
  render({ base, params: p, px, lines, size, imageRect: r, logo, makeUnit }) {
    // 信息条区域
    const barY = p.placement === 'top' ? 0 : r.y + r.h;
    const barH = p.placement === 'top' ? r.y : size.height - barY;
    const midY = barY + barH / 2;
    const fs = px(p.fontSize);
    const pad = px(p.padding) + (p.placement === 'frame' ? r.x : 0);
    const gapY = fs * 0.32;

    type Row = { unit: UnitPainter; size: number; color: string };
    const row = (text: string, i: number): Row => ({
      unit: makeUnit([text]),
      size: i === 0 ? fs : fs * p.secondaryScale,
      color: i === 0 ? p.primaryColor : p.secondaryColor,
    });
    const stackH = (rows: Row[]) => rows.reduce((h, rw) => h + rw.unit.measure(rw.size).h, 0) + gapY * Math.max(0, rows.length - 1);

    /** 把一组行垂直居中画在信息条里；anchorX 为对齐基准，align 为左/中/右 */
    const drawStack = (rows: Row[], anchorX: number, align: 'left' | 'center' | 'right') => {
      let y = midY - stackH(rows) / 2;
      for (const rw of rows) {
        const s = rw.unit.sprite(rw.size, { plain: true, color: rw.color, align });
        const x = align === 'left' ? anchorX + s.w / 2 : align === 'right' ? anchorX - s.w / 2 : anchorX;
        s.draw(base, x, y + s.h / 2);
        y += s.h + gapY;
      }
      return rows.reduce((w, rw) => Math.max(w, rw.unit.measure(rw.size).w), 0);
    };

    const drawLogo = (rightX: number, height: number): number => {
      if (!p.showLogo || !logo) return 0;
      const h = height;
      const w = (logo.width / logo.height) * h;
      const img = resizeTo(logo, w, h);
      base.drawImage(img, rightX - w, midY - h / 2, w, h);
      releaseCanvas(img);
      return w;
    };

    const nonEmpty = lines.filter((l) => l.trim() !== '');
    if (p.layout === 'split') {
      const left: Row[] = [];
      const right: Row[] = [];
      nonEmpty.forEach((line, i) => {
        const [l, ...rest] = line.split('|');
        if (l.trim()) left.push(row(l.trim(), i));
        const rt = rest.join('|').trim();
        if (rt) right.push(row(rt, i));
      });
      drawStack(left, pad, 'left');
      const rightEdge = size.width - pad;
      const rw = right.length ? drawStack(right, rightEdge, 'right') : 0;
      const logoH = Math.max(fs * 1.4, stackH(right.length ? right : left) * 0.9);
      const gap = fs * 0.8;
      let logoRight = rightEdge - rw - (rw ? gap : 0);
      if (rw && p.divider && p.showLogo && logo) {
        base.save();
        base.strokeStyle = p.secondaryColor;
        base.lineWidth = Math.max(1, fs * 0.06);
        base.beginPath();
        base.moveTo(logoRight, midY - logoH / 2);
        base.lineTo(logoRight, midY + logoH / 2);
        base.stroke();
        base.restore();
        logoRight -= gap;
      }
      drawLogo(logoRight, logoH);
    } else {
      const rows = nonEmpty.map((l, i) => row(l.replace(/\|/g, ' '), i));
      const logoH = rows.length ? Math.max(fs * 1.4, stackH(rows) * 0.9) : fs * 2;
      const lw = p.showLogo && logo ? (logo.width / logo.height) * logoH : 0;
      const gap = lw && rows.length ? fs * 0.8 : 0;
      const textW = rows.reduce((w, rw) => Math.max(w, rw.unit.measure(rw.size).w), 0);
      if (p.layout === 'left') {
        drawLogo(pad + lw, logoH);
        drawStack(rows, pad + lw + gap, 'left');
      } else {
        const total = lw + gap + textW;
        const x0 = size.width / 2 - total / 2;
        drawLogo(x0 + lw, logoH);
        drawStack(rows, x0 + lw + gap + textW / 2, 'center');
      }
    }
  },
});
