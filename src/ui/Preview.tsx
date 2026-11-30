import { type PointerEvent as RPointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import { applyCard } from '../core/config';
import { renderImage } from '../core/render';
import { DEMO_SAMPLES, sampleFile } from '../image/samples';
import { useAssetBitmap } from '../store/assets';
import { type ImageItem, useImages } from '../store/images';
import { SupersededError, getPreview } from '../store/previewCache';
import { useEffectiveConfig, useProject } from '../store/project';
import { useUi } from '../store/ui';
import { getCard } from '../styles/registry';
import { Icon } from './icons';

const maskCache = new Map<string, Uint8Array>();
const ZOOM_MIN = 1;
const ZOOM_MAX = 8;

const isTyping = () => {
  const el = document.activeElement as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
};

export function EmptyState() {
  const addFiles = useImages((s) => s.addFiles);
  return (
    <div className="empty">
      <div className="empty-card">
        <div className="empty-icon">
          <Icon name="image" size={40} />
        </div>
        <h2>把照片或整个文件夹拖到这里</h2>
        <p>支持 JPG / PNG / WebP，可一次导入几百张。所有处理都在本机浏览器内完成，不会上传任何图片。</p>
        <div className="empty-actions">
          <button type="button" className="btn primary" onClick={() => document.getElementById('pick-files')?.click()}>
            <Icon name="plus" /> 选择图片
          </button>
          <button type="button" className="btn" onClick={() => document.getElementById('pick-folder')?.click()}>
            <Icon name="folder" /> 选择文件夹
          </button>
        </div>
        <button type="button" className="link" onClick={async () => addFiles(await Promise.all(DEMO_SAMPLES.map((s) => sampleFile(s))))}>
          没有照片？先用示例图片试试
        </button>
      </div>
    </div>
  );
}

export function Preview() {
  const items = useImages((s) => s.items);
  const selectedId = useImages((s) => s.selectedId);
  const select = useImages((s) => s.select);
  const index = items.findIndex((i) => i.id === selectedId);
  const item = index >= 0 ? items[index] : null;

  const base = useEffectiveConfig(item?.id ?? null);
  const touched = useProject((s) => s.doc.touchedCommon);
  const overridden = useProject((s) => (item ? !!s.doc.overrides[item.id] : false));
  const hoverKey = useUi((s) => s.hoverCard);
  const hoverCard = hoverKey ? getCard(hoverKey) : undefined;
  // 悬停样式卡片时，临时预览该样式在当前照片上的真实效果
  const config = useMemo(() => (hoverCard ? applyCard(base, touched, hoverCard) : base), [base, touched, hoverCard]);
  const logo = useAssetBitmap(config.content.logo?.assetId);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const origRef = useRef<HTMLCanvasElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const [bitmap, setBitmap] = useState<{ id: string; bmp: ImageBitmap } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [out, setOut] = useState({ w: 0, h: 0 });
  const [vp, setVp] = useState({ w: 800, h: 600 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [compare, setCompare] = useState(false);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  // 选中图片变化 → 取预览图，重置视图
  useEffect(() => {
    setError(null);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    if (!item || item.status !== 'ready') return;
    let alive = true;
    getPreview(item, () => alive)
      .then((bmp) => alive && setBitmap({ id: item.id, bmp }))
      .catch((e: Error) => {
        if (alive && !(e instanceof SupersededError)) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, [item?.id, item?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  // 视口尺寸
  useEffect(() => {
    const el = viewRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setVp({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [item ? 1 : 0]);

  // 配置或图片变化 → 下一帧重绘（拖动滑块时自动合并为每帧一次）
  const job = useRef({ scheduled: false, running: false, again: false });
  const latest = useRef<{ item: ImageItem; bmp: ImageBitmap; index: number; config: typeof config; logo: ImageBitmap | null } | null>(null);
  const ready = !!(item && bitmap && bitmap.id === item.id);
  latest.current = ready ? { item: item!, bmp: bitmap!.bmp, index: index + 1, config, logo } : null;

  useEffect(() => {
    const j = job.current;
    const schedule = () => {
      if (j.running) {
        j.again = true;
        return;
      }
      if (j.scheduled) return;
      j.scheduled = true;
      requestAnimationFrame(async () => {
        j.scheduled = false;
        const cur = latest.current;
        const canvas = canvasRef.current;
        if (!cur || !canvas) return;
        j.running = true;
        try {
          await renderImage(canvas, cur.bmp, cur.config, {
            meta: { fileName: cur.item.name, index: cur.index, exif: cur.item.exif },
            maskCache,
            maskKey: cur.item.id,
            logo: cur.logo,
          });
          setOut((o) => (o.w === canvas.width && o.h === canvas.height ? o : { w: canvas.width, h: canvas.height }));
        } catch (e) {
          // 预览图可能已被缓存淘汰（关闭），重新选择时会重新加载
          console.warn('预览渲染失败', e);
        } finally {
          j.running = false;
          if (j.again) {
            j.again = false;
            schedule();
          }
        }
      });
    };
    schedule();
  }, [config, bitmap, index, item, logo]);

  // 原图（对比用）
  useEffect(() => {
    const c = origRef.current;
    if (!c || !ready) return;
    c.width = bitmap!.bmp.width;
    c.height = bitmap!.bmp.height;
    c.getContext('2d')?.drawImage(bitmap!.bmp, 0, 0);
  }, [ready, bitmap]);

  // 键盘：←/→ 切换图片，按住 C 对比原图
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (isTyping() || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const i = index + (e.key === 'ArrowLeft' ? -1 : 1);
        if (items[i]) select(items[i].id);
        e.preventDefault();
      } else if (e.key === 'c' || e.key === 'C') setCompare(true);
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === 'c' || e.key === 'C') setCompare(false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [index, items, select]);

  if (!item) return <EmptyState />;

  const PAD = 40;
  const fit = out.w ? Math.min(1, (vp.w - PAD * 2) / out.w, (vp.h - PAD * 2 - 40) / out.h) : 1;
  const scale = fit * zoom;
  const pct = item.width && bitmap ? Math.round(((scale * bitmap.bmp.width) / item.width) * 100) : Math.round(scale * 100);

  const setZoomAt = (z: number, cx = 0, cy = 0) => {
    const nz = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
    const k = nz / zoom;
    setPan(nz === 1 ? { x: 0, y: 0 } : { x: cx - (cx - pan.x) * k, y: cy - (cy - pan.y) * k });
    setZoom(nz);
  };

  const onPointerDown = (e: RPointerEvent) => {
    if (zoom <= 1 || e.button !== 0) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
  };
  const onPointerMove = (e: RPointerEvent) => {
    const d = drag.current;
    if (d) setPan({ x: d.px + e.clientX - d.x, y: d.py + e.clientY - d.y });
  };

  const hoverName = hoverCard ? hoverCard.preset.name : null;

  return (
    <div className="preview">
      <div
        ref={viewRef}
        className={`viewport${zoom > 1 ? ' zoomed' : ''}${drag.current ? ' dragging' : ''}`}
        onWheel={(e) => {
          if (!ready) return;
          const r = viewRef.current!.getBoundingClientRect();
          setZoomAt(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2);
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => (drag.current = null)}
        onDoubleClick={(e) => {
          const r = viewRef.current!.getBoundingClientRect();
          setZoomAt(zoom > 1 ? 1 : 2.5, e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2);
        }}
      >
        <div className="stage" style={{ transform: `translate(${pan.x}px, ${pan.y}px)` }}>
          <canvas
            ref={canvasRef}
            className={ready && !error && !compare ? 'shot' : 'shot hidden'}
            style={{ width: out.w * scale, height: out.h * scale }}
          />
          <canvas
            ref={origRef}
            className={ready && compare ? 'shot' : 'shot hidden'}
            style={bitmap ? { width: bitmap.bmp.width * scale, height: bitmap.bmp.height * scale } : undefined}
          />
        </div>
        {(item.status === 'error' || error) && <div className="preview-msg error">{item.error ?? error}</div>}
        {!error && item.status !== 'error' && !ready && <div className="preview-msg">正在载入预览…</div>}
      </div>

      <div className="preview-badges">
        {hoverName && (
          <span className="badge accent">
            <Icon name="eye" size={13} /> 预览「{hoverName}」· 点击卡片应用
          </span>
        )}
        {compare && <span className="badge">原图</span>}
        {!hoverName && overridden && <span className="badge warn">此图片使用单独设置</span>}
      </div>

      <div className="preview-bar">
        <button type="button" className="icon-btn" disabled={index <= 0} onClick={() => select(items[index - 1].id)} title="上一张（←）">
          <Icon name="left" />
        </button>
        <span className="counter">
          {index + 1} / {items.length}
        </span>
        <button type="button" className="icon-btn" disabled={index >= items.length - 1} onClick={() => select(items[index + 1].id)} title="下一张（→）">
          <Icon name="right" />
        </button>
        <span className="sep" />
        <button type="button" className="icon-btn" onClick={() => setZoomAt(zoom / 1.5)} disabled={zoom <= 1} title="缩小">
          <Icon name="zoomOut" />
        </button>
        <span className="zoom-label" title="相对原图的显示比例">{pct}%</span>
        <button type="button" className="icon-btn" onClick={() => setZoomAt(zoom * 1.5)} disabled={zoom >= ZOOM_MAX} title="放大（也可滚轮缩放、拖动查看）">
          <Icon name="zoomIn" />
        </button>
        <button type="button" className="icon-btn" onClick={() => setZoomAt(1)} disabled={zoom === 1} title="适应窗口">
          <Icon name="fit" />
        </button>
        <span className="sep" />
        <button
          type="button"
          className={`btn ghost small${compare ? ' active' : ''}`}
          onPointerDown={() => setCompare(true)}
          onPointerUp={() => setCompare(false)}
          onPointerLeave={() => setCompare(false)}
          title="按住查看原图（或按住键盘 C）"
        >
          <Icon name="eye" size={14} /> 按住对比原图
        </button>
      </div>

      <div className="preview-info">
        <span className="name">{item.name}</span>
        {item.width ? (
          <span>
            {item.width}×{item.height}
          </span>
        ) : null}
      </div>
    </div>
  );
}
