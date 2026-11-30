import { useEffect, useRef } from 'react';
import type { ParamSchema } from '../core/schema';
import type { LogoContent } from '../core/types';
import { importLogo, useAssetBitmap } from '../store/assets';
import { useEditingConfig, useProject } from '../store/project';
import { toast } from '../store/ui';
import { Icon } from './icons';
import { ParamPanel } from './ParamPanel';

const LOGO_SCHEMA = {
  combine: {
    type: 'select',
    label: '与文字组合',
    default: 'left',
    options: [
      { value: 'none', label: '不组合（只用于 Logo 样式）' },
      { value: 'left', label: '放在文字左侧' },
      { value: 'right', label: '放在文字右侧' },
      { value: 'top', label: '放在文字上方' },
      { value: 'bottom', label: '放在文字下方' },
    ],
  },
  scale: {
    type: 'number',
    label: 'Logo 高度',
    unit: '×',
    min: 0.3,
    max: 8,
    step: 0.05,
    default: 1.6,
    help: '相对文字字号',
    when: { key: 'combine', is: ['left', 'right', 'top', 'bottom'] },
  },
  gap: { type: 'number', label: '与文字间距', unit: '×', min: 0, max: 3, step: 0.05, default: 0.4, when: { key: 'combine', is: ['left', 'right', 'top', 'bottom'] } },
  tint: { type: 'boolean', label: '单色化为水印颜色', default: false },
} satisfies ParamSchema;

export function LogoPanel() {
  const logo = useEditingConfig().content.logo;
  const setContent = useProject((s) => s.setContent);
  const bmp = useAssetBitmap(logo?.assetId);
  const fileRef = useRef<HTMLInputElement>(null);
  const thumbRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = thumbRef.current;
    if (!bmp || !c) return;
    const k = Math.min(200 / bmp.width, 64 / bmp.height, 1);
    c.width = Math.max(1, Math.round(bmp.width * k));
    c.height = Math.max(1, Math.round(bmp.height * k));
    c.getContext('2d')?.drawImage(bmp, 0, 0, c.width, c.height);
  }, [bmp]);

  const upload = async (f: File) => {
    try {
      const rec = await importLogo(f);
      const next: LogoContent = logo ? { ...logo, assetId: rec.id } : { assetId: rec.id, combine: 'left', scale: 1.6, gap: 0.4, tint: false };
      setContent({ logo: next });
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error');
    }
  };

  return (
    <div className="logo-panel">
      {logo ? (
        <div className="logo-box">
          <canvas ref={thumbRef} className="logo-thumb" />
          <div className="logo-actions">
            <button type="button" className="btn small" onClick={() => fileRef.current?.click()}>
              更换
            </button>
            <button type="button" className="btn small ghost" onClick={() => setContent({ logo: null })}>
              <Icon name="trash" size={13} /> 移除
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="drop-slot" onClick={() => fileRef.current?.click()}>
          <Icon name="upload" size={18} />
          <span>上传 Logo</span>
          <small>PNG（透明背景最佳）/ SVG / JPG</small>
        </button>
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/svg+xml,.svg,image/jpeg,image/webp"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void upload(f);
          e.target.value = '';
        }}
      />
      {logo && <ParamPanel schema={LOGO_SCHEMA} values={logo} onChange={(key, v) => setContent({ logo: { ...logo, [key]: v } as LogoContent })} />}
    </div>
  );
}
