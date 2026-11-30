import { useRef } from 'react';
import type { ParamSchema } from '../core/schema';
import type { WatermarkContent } from '../core/types';
import { VARIABLES, resolveLines } from '../core/variables';
import { useFontOptions, useFonts } from '../store/fonts';
import { useImages } from '../store/images';
import { useEditingConfig, useProject } from '../store/project';
import { toast } from '../store/ui';
import { Icon } from './icons';
import { LogoPanel } from './LogoPanel';
import { Accordion, ParamPanel } from './ParamPanel';

const TYPO_SCHEMA = {
  weight: {
    type: 'select',
    label: '字重',
    default: '500',
    options: [
      { value: '300', label: '细' },
      { value: '400', label: '常规' },
      { value: '500', label: '中' },
      { value: '700', label: '粗' },
      { value: '900', label: '特粗' },
    ],
  },
  align: {
    type: 'select',
    label: '多行对齐',
    default: 'center',
    options: [
      { value: 'left', label: '左对齐' },
      { value: 'center', label: '居中' },
      { value: 'right', label: '右对齐' },
    ],
  },
  italic: { type: 'boolean', label: '斜体', default: false },
  lineHeight: { type: 'number', label: '行高', unit: '×', min: 0.6, max: 3, step: 0.05, default: 1.3 },
  letterSpacing: { type: 'number', label: '字距', unit: '×', min: -0.2, max: 1.5, step: 0.01, default: 0.05, help: '相对字号' },
} satisfies ParamSchema;

const TEMPLATES = [
  { label: '版权', text: '© {date:YYYY} 版权所有' },
  { label: '禁止转载', text: '仅供预览 · 禁止转载' },
  { label: '文件名+序号', text: '{filename} · {index:3}' },
  { label: '相机信息', text: '{camera}|{focal} {aperture} {shutter} {iso}\n{exif_date} {exif_time}|{lens}' },
];

export function ContentTab() {
  const config = useEditingConfig();
  const content = config.content;
  const setContent = useProject((s) => s.setContent);
  const item = useImages((s) => s.items.find((i) => i.id === s.selectedId) ?? null);
  const index = useImages((s) => s.items.findIndex((i) => i.id === s.selectedId) + 1);
  const fontOptions = useFontOptions();
  const addFont = useFonts((s) => s.add);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const fontFileRef = useRef<HTMLInputElement>(null);

  const fontIndex = Math.max(
    0,
    fontOptions.findIndex((f) => f.ref.family === content.font.family && f.ref.source === content.font.source),
  );
  const resolved = resolveLines(content.text, { fileName: item?.name ?? 'IMG_0001.jpg', index: index || 1, exif: item?.exif });

  const insert = (token: string) => {
    const ta = taRef.current;
    if (!ta) return setContent({ text: content.text + token });
    const { selectionStart: a, selectionEnd: b } = ta;
    setContent({ text: content.text.slice(0, a) + token + content.text.slice(b) });
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(a + token.length, a + token.length);
    });
  };

  return (
    <div className="tab-body">
      <Accordion title="水印文字">
        <textarea
          ref={taRef}
          className="wm-text"
          rows={3}
          value={content.text}
          placeholder="输入水印文字，可多行"
          onChange={(e) => setContent({ text: e.target.value })}
        />
        <div className="sub-label">插入变量</div>
        <div className="var-chips">
          {VARIABLES.map((v) => (
            <button key={v.token} type="button" onClick={() => insert(v.token)} title={v.token}>
              {v.label}
            </button>
          ))}
        </div>
        <div className="sub-label">常用模板</div>
        <div className="var-chips">
          {TEMPLATES.map((t) => (
            <button key={t.label} type="button" className="tpl" onClick={() => setContent({ text: t.text })}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="resolved" title="变量替换后的实际文字">
          <span className="resolved-label">{item ? '当前图片显示为' : '示例'}</span>
          {resolved.length ? resolved.map((l, i) => <div key={i}>{l || ' '}</div>) : <div className="muted">（空）</div>}
        </div>
      </Accordion>

      <Accordion title="字体与排版">
        <div className="ctl">
          <div className="ctl-head">
            <label>字体</label>
            <button type="button" className="link small" onClick={() => fontFileRef.current?.click()}>
              <Icon name="upload" size={12} /> 上传字体
            </button>
          </div>
          <select value={fontIndex} onChange={(e) => setContent({ font: { ...fontOptions[Number(e.target.value)].ref } })}>
            {fontOptions.map((f, i) => (
              <option key={`${f.ref.source}:${f.ref.family}`} value={i}>
                {f.label}
              </option>
            ))}
          </select>
          <div className="help">中文缺字时自动用内置思源黑体补全，不会出现方块。</div>
          <input
            ref={fontFileRef}
            type="file"
            accept=".ttf,.otf,.woff,.woff2"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              try {
                const font = await addFont(f, f.name);
                setContent({ font: { source: 'upload', family: font.family, assetId: font.id } });
                toast(`已添加字体「${font.name}」`, 'success');
              } catch (err) {
                toast(err instanceof Error ? err.message : String(err), 'error');
              }
            }}
          />
        </div>
        <ParamPanel
          schema={TYPO_SCHEMA}
          values={{ ...content, weight: String(content.weight) }}
          onChange={(key, v) => setContent({ [key]: key === 'weight' ? Number(v) : v } as Partial<WatermarkContent>)}
        />
      </Accordion>

      <Accordion title="Logo">
        <LogoPanel />
      </Accordion>
    </div>
  );
}
