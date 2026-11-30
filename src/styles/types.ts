import type { Ctx2D, ImageSource } from '../core/canvas';
import type { TileOptions } from '../core/layout';
import type { InferParams, ParamSchema } from '../core/schema';
import type { CommonParams, DeepPartial, Pct, Rect, Size, WatermarkConfig } from '../core/types';
import type { UnitOptions, UnitPainter } from '../core/unit';

/** 通用参数分组：样式可以声明自己不使用哪些组，面板会隐藏它们 */
export type CommonGroup = 'color' | 'opacity' | 'blend' | 'layer' | 'fill' | 'stroke' | 'shadow' | 'effect' | 'jitter';

export interface Frame {
  /** 输出画布尺寸 */
  width: number;
  height: number;
  /** 原图在输出画布中的位置 */
  imageRect: Rect;
  /** 扩展区域的底色 */
  background?: string;
}

export interface RenderContext<P> {
  /** 透明水印图层（= 输出尺寸）；之后统一做不透明度、混合模式和"衬于下方" */
  ctx: Ctx2D;
  /** 输出画布本体（原图已画好）；画不应受不透明度影响的内容，如信息条 */
  base: Ctx2D;
  /** 已按 EXIF 方向矫正、已缩放到输出尺寸的原图 */
  image: ImageSource;
  /** 输出画布尺寸 */
  size: Size;
  /** 原图在输出画布中的位置（信息条样式下不等于整张画布） */
  imageRect: Rect;
  /** 已合并单图覆盖、已补默认值 */
  config: Readonly<WatermarkConfig>;
  /** 已校验、带类型的样式参数 */
  params: P;
  /** %短边 → 像素（短边 = 原图短边，不含扩展出来的信息条） */
  px(v: Pct): number;
  /** 变量已替换的文字行 */
  lines: string[];
  /** 绘制"水印单元"（文字块 + 描边/阴影/浮雕），内部缓存精灵 */
  unit: UnitPainter;
  /** 可复现随机数：种子 = jitter.seed + 文件名 */
  rng(): number;
  /** 抖动已开启时给出（像素单位），可直接传给 tileGrid */
  jitter?: TileOptions['jitter'];
  /** 用户上传的 Logo（已解码）；没有时为 null */
  logo: ImageBitmap | null;
  /** 只含 Logo 的单元（size 参数 = Logo 高度），带描边外的阴影/浮雕效果；没有 Logo 时为 null */
  logoUnit: UnitPainter | null;
  /** 为其它文字（如印章中心文字）创建单元绘制器，渲染结束时自动释放 */
  makeUnit(lines: string[], opts?: UnitOptions): UnitPainter;
}

export interface StylePreset<S extends ParamSchema = ParamSchema> {
  id: string;
  name: string;
  description?: string;
  params?: Partial<InferParams<S>>;
  /** 推荐外观：只覆盖用户没有手动改过的通用参数 */
  common?: DeepPartial<CommonParams>;
}

export interface StyleModule<S extends ParamSchema = ParamSchema> {
  /** 写进 config.style.id，发布后不要改名 */
  id: string;
  name: string;
  category: 'tile' | 'single' | 'frame' | 'logo' | 'decor';
  /** 样式卡片排序 */
  order?: number;
  description?: string;
  schema: S;
  /** 样式卡片；缺省时用 schema 默认值生成一张 */
  presets?: StylePreset<S>[];
  /** 未使用的通用参数组（面板隐藏） */
  unused?: CommonGroup[];
  /** 可选：扩展输出画布（如底部信息条） */
  frame?(img: Size, p: InferParams<S>, px: (v: Pct) => number): Frame;
  render(rc: RenderContext<InferParams<S>>): void;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyStyle = StyleModule<any>;

export function defineStyle<const S extends ParamSchema>(m: StyleModule<S>): StyleModule<S> {
  return m;
}
