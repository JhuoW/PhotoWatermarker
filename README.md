# 批量图片水印（本地运行）

在浏览器中批量给照片加水印：导入 → 编辑水印 → 选样式 → 调参数实时预览 → 一键导出。
所有处理都在本机完成，不上传任何图片。

## 运行

```bash
npm install        # 会自动把内置中文字体复制到 public/fonts
npm run dev        # 主应用 http://localhost:5173/ ，验收测试页 http://localhost:5173/test.html
npm test           # core 单元测试
npm run build      # 类型检查 + 生产构建（dist/）
```

推荐 Chrome / Edge 最新版。

## 架构要点

- `WatermarkConfig`（`src/core/types.ts`）是纯 JSON：水印内容 + 样式 id + 样式参数 + 通用参数。
- 预览（主线程、缩小图）与导出（Worker、原图）调用同一个 `renderImage()`（`src/core/render.ts`）。
- 尺寸类参数一律按"图片短边的百分比"存储；文字在固定参考字号下度量再线性缩放，保证不同分辨率下比例一致。
- 内置 Noto Sans SC（按 unicode-range 分片、按需加载）作为所有字体的兜底，主线程与 Worker 都会在绘制前加载所需字形。
- 主线程不解码任何全尺寸图片：缩略图/预览图在 `decode.worker`，导出在 `export.worker` 池，ZIP 在 `zip.worker`。

## 样式（24 张卡片 / 13 个模块）

| 分类 | 卡片 |
|---|---|
| 平铺 | 斜向平铺、网格平铺、密集防伪纹、防伪纹+斜线网格、波纹防伪 |
| 单个 / 文字效果 | 大号对角、对角交叉、居中大字、居中加框、描边空心字、阴影字、浮雕、雕刻、九宫格定位、底板标签 |
| 印章与装饰 | 圆形印章、椭圆印章、角标斜带、横幅条带、四边环绕文字 |
| 边框 | 底部信息条（相机水印）、拍立得边框 |
| Logo | Logo 平铺、Logo 单个 |

描边 / 空心 / 阴影 / 浮雕 / 随机抖动 / 衬于下方都是通用参数，任何样式都能叠加使用。

底部信息条支持左右分栏：每行用 `|` 分隔左右两栏，例如：

```
{camera}|{focal} {aperture} {shutter} {iso}
{exif_date} {exif_time}|{lens}
```

## 导出与 EXIF

- 输出 JPG / PNG / WebP 都可以保留原图 EXIF。Orientation 重置为 1；删除 EXIF 内嵌缩略图（否则缩略图里是没加水印的原图）；更新像素尺寸；可选移除 GPS。
- 透明 PNG 导出为 JPG 时透明处为白色。
- Logo 支持 PNG / SVG（SVG 在导入时栅格化为最长边 2048 的 PNG），存于 IndexedDB。

## 使用要点

- **样式**：鼠标悬停卡片，左侧主预览会直接显示该样式在当前照片上的效果，点击才应用。
- **修改作用于**：顶栏可切换"全部图片 / 仅当前图片"。单独调整过的图片在列表里带"单独"标记，点击标记或面板里的"恢复全局"即可还原。单图只保存与全局的差异，之后修改全局时，未单独改过的参数仍会跟随。
- **撤销 / 重做**：Ctrl+Z、Ctrl+Shift+Z（或 Ctrl+Y）；拖动滑块、连续打字会合并成一步。
- **预览**：滚轮缩放、拖动查看细节、双击切换放大；按住"对比原图"按钮或键盘 C 查看原图；← / → 切换图片。
- **预设**：保存当前水印；可导入 / 导出 JSON，可选是否内嵌 Logo 和字体文件。
- **字体**：可上传 TTF / OTF / WOFF / WOFF2，中文缺字时自动用内置思源黑体补全。
- 上次的设置（水印内容、样式、参数）会自动保存在浏览器中。

## 新增一个样式

在 `src/styles/` 新建 `xxx.style.ts`，`export default defineStyle({ id, name, schema, presets, render })` 即可。
样式卡片、参数面板、导出 Worker 都会自动识别，不需要改其它代码。参考 `diagonal-tile.style.ts`。

## 目录

```
src/core/      纯逻辑（类型、schema、渲染管线、文字排版、合成、变量、字体）
src/styles/    样式模块（*.style.ts 自动注册）
src/image/     解码、EXIF 方向、格式识别、示例图
src/export/    导出 Worker 池、ZIP 打包、写入文件夹
src/store/     Zustand 状态
src/ui/        React 界面
src/testpage/  验收测试页
```
