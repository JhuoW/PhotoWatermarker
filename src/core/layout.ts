import type { Anchor, Rect } from './types';

export const DEG = Math.PI / 180;

/** 用户角度：正值 = 逆时针（左下→右上上扬）；canvas 的 rotate 正值是顺时针，所以取负 */
export const toCanvasAngle = (deg: number) => -deg * DEG;

export interface TileCell {
  x: number;
  y: number;
  /** canvas 弧度（已含抖动） */
  angle: number;
}

export interface TileOptions {
  /** 用户角度（度） */
  angle: number;
  /** 单元中心间距 */
  cellW: number;
  cellH: number;
  /** 每行相对上一行平移的比例（0–1，单位：一个 cellW） */
  stagger: number;
  /** 单元外接圆半径，用于剔除画布外的单元 */
  radius: number;
  jitter?: { angle: number; offset: number; rng: () => number };
  /** 防止参数过小导致单元数爆炸 */
  maxCells?: number;
}

/** 在 area 上铺满旋转网格（以区域中心为原点，对称） */
export function tileGrid(area: Rect, o: TileOptions): TileCell[] {
  let cellW = Math.max(1, o.cellW);
  let cellH = Math.max(1, o.cellH);
  const cx = area.x + area.w / 2;
  const cy = area.y + area.h / 2;
  const R = Math.hypot(area.w, area.h) / 2 + o.radius;

  const maxCells = o.maxCells ?? 60000;
  const est = ((2 * R) / cellW + 2) * ((2 * R) / cellH + 1);
  if (est > maxCells) {
    const k = Math.sqrt(est / maxCells);
    cellW *= k;
    cellH *= k;
  }

  const th = toCanvasAngle(o.angle);
  const cos = Math.cos(th);
  const sin = Math.sin(th);
  const rows = Math.ceil(R / cellH);
  const cols = Math.ceil(R / cellW) + 1;
  const pad = o.radius;
  const out: TileCell[] = [];
  const j = o.jitter;

  for (let r = -rows; r <= rows; r++) {
    const shift = ((((r * o.stagger) % 1) + 1) % 1) * cellW;
    for (let c = -cols; c <= cols; c++) {
      const u = c * cellW + shift;
      const v = r * cellH;
      let x = cx + u * cos - v * sin;
      let y = cy + u * sin + v * cos;
      let angle = th;
      if (j) {
        // 每个单元固定消耗 3 个随机数，保证同一配置下序列稳定
        const a = (j.rng() * 2 - 1) * j.angle;
        const dx = (j.rng() * 2 - 1) * j.offset;
        const dy = (j.rng() * 2 - 1) * j.offset;
        angle += toCanvasAngle(a);
        x += dx;
        y += dy;
      }
      if (x < area.x - pad || x > area.x + area.w + pad || y < area.y - pad || y > area.y + area.h + pad) continue;
      out.push({ x, y, angle });
    }
  }
  return out;
}

/** 单个元素的抖动量（canvas 弧度 + 像素偏移）；未开启抖动时为 0 */
export function jitterOf(j?: TileOptions['jitter']): { angle: number; dx: number; dy: number } {
  if (!j) return { angle: 0, dx: 0, dy: 0 };
  const a = (j.rng() * 2 - 1) * j.angle;
  const dx = (j.rng() * 2 - 1) * j.offset;
  const dy = (j.rng() * 2 - 1) * j.offset;
  return { angle: toCanvasAngle(a), dx, dy };
}

/** 九宫格定位：返回 boxW×boxH 盒子的中心点 */
export function anchorCenter(
  anchor: Anchor,
  area: Rect,
  boxW: number,
  boxH: number,
  marginX: number,
  marginY: number,
): { x: number; y: number } {
  const v = anchor[0];
  const h = anchor[1];
  const x =
    h === 'l'
      ? area.x + marginX + boxW / 2
      : h === 'r'
        ? area.x + area.w - marginX - boxW / 2
        : area.x + area.w / 2;
  const y =
    v === 't'
      ? area.y + marginY + boxH / 2
      : v === 'b'
        ? area.y + area.h - marginY - boxH / 2
        : area.y + area.h / 2;
  return { x, y };
}

export function alignForAnchor(anchor: Anchor): 'left' | 'center' | 'right' {
  return anchor[1] === 'l' ? 'left' : anchor[1] === 'r' ? 'right' : 'center';
}
