/** 尺寸类数值的统一单位：占"图片短边"的百分比（0–100） */
export type Pct = number;
/** '#rrggbb' */
export type Hex = string;
export type Anchor = 'tl' | 'tc' | 'tr' | 'ml' | 'mc' | 'mr' | 'bl' | 'bc' | 'br';
export type BlendMode = 'normal' | 'multiply' | 'screen' | 'overlay' | 'difference';
export type ParamValue = number | string | boolean;

export interface Size {
  width: number;
  height: number;
}
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WatermarkConfig {
  /** 用于导入旧 JSON 时迁移 */
  version: 1;
  /** 切换样式时保留 */
  content: WatermarkContent;
  /** params 由该样式的 schema 校验 */
  style: { id: string; params: Record<string, ParamValue> };
  /** 切换样式时保留（用户没改过的字段会跟随新样式的推荐外观） */
  common: CommonParams;
}

export interface WatermarkContent {
  /** 多行；支持变量 {filename} {date} {index} {exif_date}，可带格式：{date:YYYY/MM/DD} {index:3} */
  text: string;
  font: FontRef;
  /** 100–900 */
  weight: number;
  italic: boolean;
  /** 行高 = 字号 × lineHeight */
  lineHeight: number;
  /** 字距，单位 em */
  letterSpacing: number;
  align: 'left' | 'center' | 'right';
  logo: LogoContent | null;
}

export interface FontRef {
  source: 'system' | 'builtin' | 'upload';
  /** CSS family 名：'Microsoft YaHei' | 'Noto Sans SC Variable' | 'sans-serif' | 上传字体注册名 */
  family: string;
  /** source='upload' 时：IndexedDB 中字体文件的内容哈希 */
  assetId?: string;
}

export interface LogoContent {
  /** PNG/SVG 的内容哈希（IndexedDB） */
  assetId: string;
  /** 与文字组合的位置；none = 只给 Logo 类样式使用 */
  combine: 'none' | 'left' | 'right' | 'top' | 'bottom';
  /** Logo 高度 = 字号 × scale */
  scale: number;
  /** 与文字的间距，单位 em */
  gap: number;
  /** true：单色化为水印颜色 */
  tint: boolean;
}

export interface CommonParams {
  color: Hex;
  /** 0–1，作用于整个水印图层 */
  opacity: number;
  blendMode: BlendMode;
  layer: {
    /** 浮于上方 / 衬于下方 */
    mode: 'over' | 'under';
    /** (a) 亮度遮罩  (b) multiply */
    method: 'luma-mask' | 'multiply';
    /** 0–100：亮度高于阈值的地方才显示水印 */
    threshold: number;
    /** 0–50：阈值附近的过渡宽度 */
    softness: number;
    /** 遮罩空间羽化半径 */
    feather: Pct;
  };
  /** hollow = 只描边的空心字 */
  fill: 'solid' | 'hollow';
  stroke: { enabled: boolean; color: Hex; width: Pct };
  shadow: { enabled: boolean; color: Hex; opacity: number; blur: Pct; offsetX: Pct; offsetY: Pct };
  effect: { kind: 'none' | 'emboss' | 'engrave'; depth: Pct; lightAngle: number; strength: number };
  /** angle: ±度；offset: ±位置 */
  jitter: { enabled: boolean; angle: number; offset: Pct; seed: number };
}

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends readonly unknown[] ? T[K] : T[K] extends object ? DeepPartial<T[K]> : T[K];
};

export type ImageId = string;
export type ConfigPatch = DeepPartial<WatermarkConfig>;

/** 撤销/重做以它为快照单位 */
export interface ProjectDoc {
  global: WatermarkConfig;
  /** 单图覆盖：只存与全局不同的字段 */
  overrides: Record<ImageId, ConfigPatch>;
  /** 用户手动改过的通用参数路径（如 'color'、'layer.mode'） */
  touchedCommon: string[];
}

export type ExportFormat = 'original' | 'jpeg' | 'png' | 'webp';

export interface ExportOptions {
  format: ExportFormat;
  /** 0.5–1，JPG/WebP */
  quality: number;
  /** 默认 '_wm' */
  suffix: string;
  /** 限制最长边；null = 不限 */
  maxEdge: number | null;
  /** 写回时 Orientation 置 1、删除 EXIF 缩略图（阶段 2） */
  keepExif: boolean;
  stripGps: boolean;
  /** folder = File System Access API（Chrome/Edge） */
  target: 'zip' | 'folder';
  /** 同时处理的图片数 */
  concurrency: number;
}

/** 渲染变量需要的单张图片信息 */
export interface ImageMeta {
  fileName: string;
  /** 1 起 */
  index: number;
  exif?: ExifMeta;
}

export interface ExifMeta {
  /** ISO 字符串 */
  dateTimeOriginal?: string;
  make?: string;
  model?: string;
  lens?: string;
  fNumber?: number;
  exposureTime?: number;
  iso?: number;
  focalLength?: number;
  orientation?: number;
}
