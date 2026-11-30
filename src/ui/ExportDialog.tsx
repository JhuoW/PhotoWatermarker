import { type ReactNode, useMemo } from 'react';
import type { ExportFormat } from '../core/types';
import { supportsDirectoryOutput } from '../export/package';
import { outputName, outputType } from '../image/formats';
import { useExporter } from '../store/exporter';
import { useImages } from '../store/images';
import { NumberControl, Switch } from './controls';
import { Icon } from './icons';

const FORMATS: { value: ExportFormat; label: string }[] = [
  { value: 'original', label: '原格式' },
  { value: 'jpeg', label: 'JPG' },
  { value: 'png', label: 'PNG' },
  { value: 'webp', label: 'WebP' },
];

function Row({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div className="form-row">
      <div className="form-label">{label}</div>
      <div className="form-field">
        {children}
        {hint && <div className="help">{hint}</div>}
      </div>
    </div>
  );
}

export function ExportDialog() {
  const o = useExporter((s) => s.options);
  const setOptions = useExporter((s) => s.setOptions);
  const open = useExporter((s) => s.dialogOpen);
  const openDialog = useExporter((s) => s.openDialog);
  const start = useExporter((s) => s.start);
  const all = useImages((s) => s.items);
  const items = useMemo(() => all.filter((i) => i.status === 'ready'), [all]);
  if (!open) return null;
  const count = items.length;
  const lossy = o.format !== 'png';
  const first = items[0];
  const example = first ? outputName(first.name, o.suffix, outputType(o.format, first.input ?? 'jpeg').ext) : `IMG_0001${o.suffix}.jpg`;
  const maxCc = Math.max(2, Math.min(6, (navigator.hardwareConcurrency || 4) - 1));

  return (
    <div className="modal-backdrop" onClick={() => openDialog(false)}>
      <div className="modal export-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>导出 {count} 张图片</h3>
          <button type="button" className="icon-btn" onClick={() => openDialog(false)} title="关闭">
            <Icon name="x" />
          </button>
        </div>

        <Row label="格式">
          <div className="segmented">
            {FORMATS.map((f) => (
              <button key={f.value} type="button" className={o.format === f.value ? 'on' : ''} onClick={() => setOptions({ format: f.value })}>
                {f.label}
              </button>
            ))}
          </div>
        </Row>
        {lossy && (
          <Row label="质量">
            <NumberControl
              def={{ type: 'number', label: o.format === 'original' ? 'JPG / WebP 质量' : `${o.format === 'jpeg' ? 'JPG' : 'WebP'} 质量`, unit: '%', min: 0.5, max: 1, step: 0.01, default: 0.92 }}
              value={o.quality}
              onChange={(quality) => setOptions({ quality })}
            />
          </Row>
        )}
        <Row label="尺寸">
          <div className="inline">
            <div className="segmented">
              <button type="button" className={o.maxEdge === null ? 'on' : ''} onClick={() => setOptions({ maxEdge: null })}>
                原尺寸
              </button>
              <button type="button" className={o.maxEdge !== null ? 'on' : ''} onClick={() => setOptions({ maxEdge: o.maxEdge ?? 2560 })}>
                限制最长边
              </button>
            </div>
            {o.maxEdge !== null && (
              <span className="px-input">
                <input
                  type="number"
                  min={320}
                  max={12000}
                  step={10}
                  value={o.maxEdge}
                  onChange={(e) => {
                    const n = Math.round(Number(e.target.value));
                    if (n >= 1) setOptions({ maxEdge: n });
                  }}
                />
                px
              </span>
            )}
          </div>
        </Row>
        <Row label="文件名" hint={`例：${example}`}>
          <div className="inline">
            <span className="muted">原文件名 +</span>
            <input className="suffix" type="text" value={o.suffix} onChange={(e) => setOptions({ suffix: e.target.value.replace(/[\\/:*?"<>|]/g, '') })} />
          </div>
        </Row>
        <Row label="输出到" hint={o.target === 'folder' ? '直接写入你选择的文件夹，适合大批量（同名文件会被覆盖）' : undefined}>
          <div className="segmented">
            <button type="button" className={o.target === 'zip' ? 'on' : ''} onClick={() => setOptions({ target: 'zip' })}>
              {count > 1 ? 'ZIP 压缩包' : '直接下载'}
            </button>
            <button
              type="button"
              className={o.target === 'folder' ? 'on' : ''}
              disabled={!supportsDirectoryOutput}
              title={supportsDirectoryOutput ? '' : '当前浏览器不支持（需要 Chrome / Edge）'}
              onClick={() => setOptions({ target: 'folder' })}
            >
              写入文件夹
            </button>
          </div>
        </Row>
        <Row label="EXIF" hint={o.keepExif ? '方向标记会重置为正常，内嵌缩略图会被删除（否则缩略图里是没有水印的原图）' : '照片方向会按 EXIF 自动矫正'}>
          <div className="switch-line" onClick={() => setOptions({ keepExif: !o.keepExif })}>
            <Switch value={o.keepExif} onChange={(keepExif) => setOptions({ keepExif })} />
            <span>保留拍摄信息（时间、相机参数等）</span>
          </div>
          {o.keepExif && (
            <div className="switch-line" onClick={() => setOptions({ stripGps: !o.stripGps })}>
              <Switch value={o.stripGps} onChange={(stripGps) => setOptions({ stripGps })} />
              <span>移除 GPS 位置信息</span>
            </div>
          )}
        </Row>
        <Row label="并行" hint="同时处理的图片数；越大越快，但占用内存越多（每张 12MP 图约 100–200MB）">
          <div className="segmented">
            {Array.from({ length: maxCc }, (_, i) => i + 1).map((n) => (
              <button key={n} type="button" className={o.concurrency === n ? 'on' : ''} onClick={() => setOptions({ concurrency: n })}>
                {n}
              </button>
            ))}
          </div>
        </Row>

        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={() => openDialog(false)}>
            取消
          </button>
          <button type="button" className="btn primary" disabled={!count} onClick={() => void start()}>
            <Icon name="download" /> 开始导出
          </button>
        </div>
      </div>
    </div>
  );
}

export function ExportProgress() {
  const run = useExporter((s) => s.run);
  const cancel = useExporter((s) => s.cancel);
  const dismiss = useExporter((s) => s.dismissRun);
  if (!run) return null;
  const busy = run.phase === 'render' || run.phase === 'zip';
  const pct = run.phase === 'zip' ? run.zipPercent : Math.round(((run.done + run.failed) / run.total) * 100);
  const title =
    run.phase === 'zip' ? '正在打包 ZIP…' : busy ? '正在添加水印…' : run.phase === 'done' ? '导出完成' : run.phase === 'cancelled' ? '已取消' : '导出出错';

  return (
    <div className="modal-backdrop">
      <div className="modal progress-modal">
        <div className={`progress-icon ${run.phase}`}>
          {run.phase === 'done' ? <Icon name="check" size={22} strokeWidth={3} /> : busy ? <span className="spinner big" /> : <Icon name="x" size={22} />}
        </div>
        <h3>{title}</h3>
        {busy ? (
          <>
            <div className="progress">
              <div className="bar" style={{ width: `${pct}%` }} />
            </div>
            <div className="progress-text">
              <span>
                {run.phase === 'zip' ? `${run.zipPercent}%` : `${run.done + run.failed} / ${run.total}`}
                {run.failed ? <span className="bad">（失败 {run.failed}）</span> : null}
              </span>
              <span>{pct}%</span>
            </div>
            {run.active.length > 0 && <div className="active-files">正在处理：{run.active.join('、')}</div>}
          </>
        ) : (
          <p className="muted">{run.message}</p>
        )}
        {run.warnings.map((w) => (
          <div key={w} className="warn-line">
            {w}
          </div>
        ))}
        {!busy && run.errors.length > 0 && (
          <div className="error-list">
            {run.errors.map((e) => (
              <div key={e.name}>
                <b>{e.name}</b>：{e.error}
              </div>
            ))}
          </div>
        )}
        <div className="modal-actions center">
          {busy ? (
            <button type="button" className="btn danger" onClick={cancel}>
              取消导出
            </button>
          ) : (
            <button type="button" className="btn primary" onClick={dismiss}>
              好的
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
