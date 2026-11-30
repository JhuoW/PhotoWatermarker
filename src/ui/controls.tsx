import { type CSSProperties, useState } from 'react';
import type { ParamDef } from '../core/schema';
import type { Anchor, ParamValue } from '../core/types';

type NumberDef = Extract<ParamDef, { type: 'number' }>;

function unitLabel(def: NumberDef): string {
  switch (def.unit) {
    case '%':
    case 'short%':
      return '%';
    case '°':
      return '°';
    case '×':
      return '×';
    default:
      return '';
  }
}

/**
 * 数字输入框：输入过程中保留用户正在键入的文字（空、"-"、"1." 等中间状态），
 * 只在得到合法数字时提交；失焦后恢复显示实际值。
 */
function NumInput({ def, scale, value, onChange }: { def: NumberDef; scale: number; value: number; onChange(v: number): void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const digits = def.step * scale >= 1 ? 0 : def.step * scale >= 0.1 ? 1 : 2;
  return (
    <input
      className="num"
      type="text"
      inputMode="decimal"
      value={draft ?? (value * scale).toFixed(digits).replace(/\.0+$/, '')}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        const n = Number(raw.trim());
        if (raw.trim() !== '' && Number.isFinite(n)) onChange(Math.min(def.max, Math.max(def.min, n / scale)));
      }}
      onBlur={() => setDraft(null)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          const d = (e.key === 'ArrowUp' ? 1 : -1) * def.step * (e.shiftKey ? 10 : 1);
          onChange(Math.min(def.max, Math.max(def.min, +(value + d).toFixed(6))));
        }
      }}
    />
  );
}

export function NumberControl({ def, value, onChange }: { def: NumberDef; value: number; onChange(v: number): void }) {
  const scale = def.unit === '%' ? 100 : 1;
  const p = ((value - def.min) / (def.max - def.min)) * 100;
  return (
    <div className="ctl">
      <div className="ctl-head">
        <label title={def.help ? `${def.help}（双击恢复默认）` : '双击恢复默认'} onDoubleClick={() => onChange(def.default)}>
          {def.label}
          {def.unit === 'short%' && <span className="unit-hint">短边</span>}
        </label>
        <div className="num-wrap">
          <NumInput def={def} scale={scale} value={value} onChange={onChange} />
          <span className="unit">{unitLabel(def)}</span>
        </div>
      </div>
      <input
        type="range"
        className="slider"
        style={{ '--p': `${Math.min(100, Math.max(0, p))}%` } as CSSProperties}
        min={def.min}
        max={def.max}
        step={def.step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

export function Switch({ value, onChange, title }: { value: boolean; onChange(v: boolean): void; title?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={value}
      title={title}
      className={`switch${value ? ' on' : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!value);
      }}
    >
      <span />
    </button>
  );
}

export function ToggleControl({ label, value, onChange, help }: { label: string; value: boolean; onChange(v: boolean): void; help?: string }) {
  return (
    <div className="ctl ctl-toggle" onClick={() => onChange(!value)}>
      <span className="ctl-label" title={help}>
        {label}
      </span>
      <Switch value={value} onChange={onChange} />
      {help && <div className="help full">{help}</div>}
    </div>
  );
}

export function SelectControl<V extends string>({
  label,
  value,
  options,
  onChange,
  help,
}: {
  label: string;
  value: V;
  options: readonly { value: V; label: string }[];
  onChange(v: V): void;
  help?: string;
}) {
  const short = options.length <= 4 && options.reduce((n, o) => n + o.label.length, 0) <= 14;
  return (
    <div className="ctl">
      <div className="ctl-head">
        <label>{label}</label>
      </div>
      {short ? (
        <div className="segmented">
          {options.map((o) => (
            <button key={o.value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)} type="button">
              {o.label}
            </button>
          ))}
        </div>
      ) : (
        <select value={value} onChange={(e) => onChange(e.target.value as V)}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
      {help && <div className="help">{help}</div>}
    </div>
  );
}

const SWATCHES = ['#ffffff', '#000000', '#808080', '#d0021b', '#e8590c', '#f2c94c', '#2f9e44', '#1e5fd8', '#7048e8'];

export function ColorControl({ label, value, onChange }: { label: string; value: string; onChange(v: string): void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="ctl">
      <div className="ctl-head">
        <label>{label}</label>
        <input
          className="hex"
          value={draft ?? value}
          onChange={(e) => {
            const v = e.target.value.trim();
            setDraft(v);
            if (/^#[0-9a-f]{6}$/i.test(v)) onChange(v.toLowerCase());
          }}
          onBlur={() => setDraft(null)}
        />
      </div>
      <div className="color-row">
        {SWATCHES.map((c) => (
          <button
            key={c}
            type="button"
            className={`swatch${c === value.toLowerCase() ? ' on' : ''}`}
            style={{ background: c }}
            title={c}
            onClick={() => onChange(c)}
          />
        ))}
        <label className="swatch custom" title="自定义颜色" style={{ background: SWATCHES.includes(value.toLowerCase()) ? undefined : value }}>
          <input type="color" value={value} onChange={(e) => onChange(e.target.value)} />
        </label>
      </div>
    </div>
  );
}

const ANCHORS: Anchor[] = ['tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br'];
const ANCHOR_LABEL: Record<Anchor, string> = {
  tl: '左上',
  tc: '上',
  tr: '右上',
  ml: '左',
  mc: '中',
  mr: '右',
  bl: '左下',
  bc: '下',
  br: '右下',
};

export function AnchorControl({ label, value, onChange }: { label: string; value: Anchor; onChange(v: Anchor): void }) {
  return (
    <div className="ctl ctl-anchor">
      <div className="ctl-head">
        <label>{label}</label>
        <span className="muted">{ANCHOR_LABEL[value]}</span>
      </div>
      <div className="anchor-grid">
        {ANCHORS.map((a) => (
          <button key={a} type="button" className={a === value ? 'on' : ''} onClick={() => onChange(a)} title={ANCHOR_LABEL[a]}>
            <span />
          </button>
        ))}
      </div>
    </div>
  );
}

/** 按 schema 定义渲染对应控件 */
export function ParamControl({ def, value, onChange }: { def: ParamDef; value: unknown; onChange(v: ParamValue): void }) {
  switch (def.type) {
    case 'number':
      return <NumberControl def={def} value={Number(value ?? def.default)} onChange={onChange} />;
    case 'boolean':
      return <ToggleControl label={def.label} value={Boolean(value)} onChange={onChange} help={def.help} />;
    case 'select':
      return <SelectControl label={def.label} value={String(value ?? def.default)} options={def.options} onChange={onChange} help={def.help} />;
    case 'color':
      return <ColorControl label={def.label} value={String(value ?? def.default)} onChange={onChange} />;
    case 'anchor':
      return <AnchorControl label={def.label} value={(value as Anchor) ?? def.default} onChange={onChange} />;
    case 'text':
      return (
        <div className="ctl">
          <div className="ctl-head">
            <label>{def.label}</label>
          </div>
          <input type="text" value={String(value ?? '')} placeholder={def.placeholder} onChange={(e) => onChange(e.target.value)} />
        </div>
      );
  }
}
