import { type Ctx2D, createCanvas, ctx2d } from '../core/canvas';
import { mulberry32 } from '../core/rng';

/** 程序生成的测试图：同一场景可按任意分辨率生成（所有坐标按画布比例计算） */
export type SampleKind = 'photo' | 'document' | 'thumb-light' | 'thumb-dark';

export interface SampleSpec {
  name: string;
  width: number;
  height: number;
  kind: SampleKind;
}

export const DEMO_SAMPLES: SampleSpec[] = [
  { name: '示例-横图.jpg', width: 3000, height: 2000, kind: 'photo' },
  { name: '示例-竖图.jpg', width: 1500, height: 2250, kind: 'photo' },
  { name: '示例-文档.jpg', width: 1600, height: 1600, kind: 'document' },
];

function drawPhoto(x: Ctx2D, w: number, h: number, seed: number) {
  const rnd = mulberry32(seed);
  const sky = x.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#2b5c9e');
  sky.addColorStop(0.55, '#f2b880');
  sky.addColorStop(1, '#3d2a1e');
  x.fillStyle = sky;
  x.fillRect(0, 0, w, h);
  // 太阳
  x.fillStyle = 'rgba(255,236,190,0.95)';
  x.beginPath();
  x.arc(w * 0.72, h * 0.38, Math.min(w, h) * 0.07, 0, Math.PI * 2);
  x.fill();
  // 三层山
  const layers = ['#5a4b6e', '#3e3651', '#2a2436'];
  layers.forEach((color, li) => {
    const base = h * (0.55 + li * 0.08);
    const amp = h * (0.12 - li * 0.025);
    const f1 = 1.5 + rnd() * 2;
    const f2 = 4 + rnd() * 4;
    const ph = rnd() * 6;
    x.fillStyle = color;
    x.beginPath();
    x.moveTo(0, h);
    for (let i = 0; i <= 200; i++) {
      const t = i / 200;
      const y = base - amp * (0.6 * Math.sin(t * Math.PI * f1 + ph) + 0.4 * Math.sin(t * Math.PI * f2 + ph * 2));
      x.lineTo(t * w, y);
    }
    x.lineTo(w, h);
    x.closePath();
    x.fill();
  });
  // 前景草地与树
  x.fillStyle = '#1d2a1c';
  x.fillRect(0, h * 0.84, w, h * 0.16);
  const s = Math.min(w, h);
  for (let i = 0; i < 18; i++) {
    const tx = rnd() * w;
    const th = s * (0.08 + rnd() * 0.12);
    const ty = h * (0.86 + rnd() * 0.1);
    x.fillStyle = i % 2 ? '#14301c' : '#1b3b22';
    x.beginPath();
    x.moveTo(tx, ty - th);
    x.lineTo(tx - th * 0.28, ty);
    x.lineTo(tx + th * 0.28, ty);
    x.closePath();
    x.fill();
  }
}

function drawDocument(x: Ctx2D, w: number, h: number, seed: number) {
  const rnd = mulberry32(seed);
  x.fillStyle = '#ffffff';
  x.fillRect(0, 0, w, h);
  const s = Math.min(w, h);
  const m = s * 0.08;
  x.fillStyle = '#111';
  x.textBaseline = 'top';
  x.font = `700 ${s * 0.04}px "Noto Sans SC Variable", sans-serif`;
  x.fillText('基于知识图谱的推理方法研究', m, m);
  x.font = `400 ${s * 0.022}px serif`;
  x.fillStyle = '#333';
  x.fillText('Sample Paper · Proof Copy · 2026', m, m + s * 0.06);
  // 模拟正文：深灰色"文字行"
  let y = m + s * 0.13;
  const lineH = s * 0.028;
  while (y < h - m) {
    const para = 3 + Math.floor(rnd() * 5);
    for (let i = 0; i < para && y < h - m; i++) {
      const len = i === para - 1 ? 0.3 + rnd() * 0.5 : 1;
      let cx = m;
      const end = m + (w - 2 * m) * len;
      while (cx < end) {
        const ww = s * (0.015 + rnd() * 0.05);
        x.fillStyle = '#222';
        x.fillRect(cx, y, Math.min(ww, end - cx), lineH * 0.55);
        cx += ww + s * 0.008;
      }
      y += lineH;
    }
    y += lineH * 0.8;
  }
}

/** 样式卡片的底图：低细节、明暗分明，让水印本身成为视觉焦点 */
function drawThumbScene(x: Ctx2D, w: number, h: number, dark: boolean) {
  const p = dark
    ? { sky: ['#1c2540', '#3a3352'], sun: 'rgba(235,232,214,0.9)', hills: ['#2c3150', '#232741'], ground: '#171b2c' }
    : { sky: ['#cfe0f1', '#f5ece1'], sun: 'rgba(255,246,222,0.95)', hills: ['#b4c3d4', '#9aadc2'], ground: '#c4cfbf' };
  const sky = x.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, p.sky[0]);
  sky.addColorStop(1, p.sky[1]);
  x.fillStyle = sky;
  x.fillRect(0, 0, w, h);
  x.fillStyle = p.sun;
  x.beginPath();
  x.arc(w * 0.76, h * 0.3, Math.min(w, h) * 0.08, 0, Math.PI * 2);
  x.fill();
  p.hills.forEach((color, li) => {
    const base = h * (0.62 + li * 0.1);
    x.fillStyle = color;
    x.beginPath();
    x.moveTo(0, h);
    for (let i = 0; i <= 60; i++) {
      const t = i / 60;
      x.lineTo(t * w, base - h * 0.09 * Math.sin(t * Math.PI * (1.6 + li) + li * 1.7));
    }
    x.lineTo(w, h);
    x.closePath();
    x.fill();
  });
  x.fillStyle = p.ground;
  x.fillRect(0, h * 0.86, w, h * 0.14);
}

export function renderSample(spec: SampleSpec, seed = 7): OffscreenCanvas {
  const c = createCanvas(spec.width, spec.height);
  const x = ctx2d(c);
  if (spec.kind === 'document') drawDocument(x, spec.width, spec.height, seed);
  else if (spec.kind === 'thumb-light' || spec.kind === 'thumb-dark') drawThumbScene(x, spec.width, spec.height, spec.kind === 'thumb-dark');
  else drawPhoto(x, spec.width, spec.height, seed);
  return c;
}

export async function sampleFile(spec: SampleSpec): Promise<File> {
  const c = renderSample(spec);
  const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
  c.width = c.height = 0;
  return new File([blob], spec.name, { type: 'image/jpeg', lastModified: Date.now() });
}
