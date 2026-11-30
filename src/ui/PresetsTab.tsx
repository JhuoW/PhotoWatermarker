import { memo, useEffect, useRef, useState } from 'react';
import { formatDate } from '../core/variables';
import { downloadBlob } from '../export/package';
import { useAssetBitmap } from '../store/assets';
import { type UserPreset, usePresets } from '../store/presets';
import { useEditingConfig, useProject } from '../store/project';
import { toast } from '../store/ui';
import { Switch } from './controls';
import { Icon } from './icons';
import { renderThumb } from './thumbs';

const PresetRow = memo(function PresetRow({ preset }: { preset: UserPreset }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const logo = useAssetBitmap(preset.config.content.logo?.assetId);
  const loadConfig = useProject((s) => s.loadConfig);
  const { rename, remove, exportJson } = usePresets.getState();
  const [editing, setEditing] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);

  useEffect(() => {
    const c = ref.current;
    if (c) void renderThumb(c, preset.config, logo, () => true);
  }, [preset.config, logo]);

  useEffect(() => {
    if (!confirmDel) return;
    const t = setTimeout(() => setConfirmDel(false), 3000);
    return () => clearTimeout(t);
  }, [confirmDel]);

  return (
    <div className="preset">
      <button type="button" className="preset-thumb" onClick={() => loadConfig(preset.config)} title="应用此预设">
        <canvas ref={ref} />
      </button>
      <div className="preset-main">
        {editing ? (
          <input
            autoFocus
            defaultValue={preset.name}
            onBlur={(e) => {
              rename(preset.id, e.target.value);
              setEditing(false);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              if (e.key === 'Escape') setEditing(false);
            }}
          />
        ) : (
          <div className="preset-name" onDoubleClick={() => setEditing(true)} title="双击重命名">
            {preset.name}
          </div>
        )}
        <div className="preset-date">{formatDate(new Date(preset.createdAt), 'YYYY-MM-DD HH:mm')}</div>
        <div className="preset-actions">
          <button
            type="button"
            className="btn small primary"
            onClick={() => {
              loadConfig(preset.config);
              toast(`已应用预设「${preset.name}」`, 'success');
            }}
          >
            应用
          </button>
          <button type="button" className="icon-btn small" title="重命名" onClick={() => setEditing(true)}>
            <Icon name="edit" size={14} />
          </button>
          <button
            type="button"
            className="icon-btn small"
            title="导出为 JSON"
            onClick={async () => downloadBlob(await exportJson([preset.id]), `水印预设-${preset.name}.json`)}
          >
            <Icon name="download" size={14} />
          </button>
          <button
            type="button"
            className={`icon-btn small${confirmDel ? ' danger' : ''}`}
            title={confirmDel ? '再点一次确认删除' : '删除'}
            onClick={() => (confirmDel ? remove(preset.id) : setConfirmDel(true))}
          >
            <Icon name="trash" size={14} />
            {confirmDel && <span>确认</span>}
          </button>
        </div>
      </div>
    </div>
  );
});

export function PresetsTab() {
  const presets = usePresets((s) => s.presets);
  const save = usePresets((s) => s.save);
  const exportJson = usePresets((s) => s.exportJson);
  const importJson = usePresets((s) => s.importJson);
  const config = useEditingConfig();
  const [name, setName] = useState('');
  const [withAssets, setWithAssets] = useState(true);
  const fileRef = useRef<HTMLInputElement>(null);
  const doSave = () => {
    const p = save(name || `我的水印 ${presets.length + 1}`, config);
    setName('');
    toast(`已保存预设「${p.name}」`, 'success');
  };

  return (
    <div className="tab-body">
      <div className="save-box">
        <div className="sub-label">把当前水印保存为预设</div>
        <div className="save-row">
          <input
            value={name}
            placeholder={`我的水印 ${presets.length + 1}`}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && doSave()}
          />
          <button type="button" className="btn primary" onClick={doSave}>
            <Icon name="save" /> 保存
          </button>
        </div>
        <div className="help">预设包含水印内容、样式和所有参数；保存在本浏览器中。</div>
      </div>

      <div className="presets-head">
        <span className="group-title">我的预设（{presets.length}）</span>
        <div className="presets-io">
          <button type="button" className="btn small ghost" onClick={() => fileRef.current?.click()}>
            <Icon name="upload" size={13} /> 导入
          </button>
          <button
            type="button"
            className="btn small ghost"
            disabled={!presets.length}
            onClick={async () => downloadBlob(await exportJson(undefined, withAssets), `水印预设-${formatDate(new Date(), 'YYYYMMDD')}.json`)}
          >
            <Icon name="download" size={13} /> 导出全部
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (!f) return;
            try {
              const n = await importJson(f);
              toast(`已导入 ${n} 个预设`, 'success');
            } catch (err) {
              toast(err instanceof Error ? err.message : String(err), 'error');
            }
          }}
        />
      </div>

      {presets.length > 0 && (
        <div className="switch-line small" onClick={() => setWithAssets(!withAssets)}>
          <Switch value={withAssets} onChange={setWithAssets} />
          <span>导出时包含 Logo / 字体文件（换电脑也能用，但中文字体可能有十几 MB）</span>
        </div>
      )}
      {presets.length === 0 ? (
        <div className="empty-note">
          还没有预设。调好一个满意的水印后，在上方保存，以后一键套用；也可以导出 JSON 分享给别人（包含 Logo 和字体）。
        </div>
      ) : (
        <div className="preset-list">
          {presets.map((p) => (
            <PresetRow key={p.id} preset={p} />
          ))}
        </div>
      )}
    </div>
  );
}
