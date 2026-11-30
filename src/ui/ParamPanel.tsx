import { type ReactNode, useState } from 'react';
import { type ParamSchema, getPath, isVisible } from '../core/schema';
import type { ParamValue } from '../core/types';
import { ParamControl, Switch } from './controls';
import { Icon } from './icons';

/** 可折叠分组；标题栏可带开关（如"阴影"） */
export function Accordion({
  title,
  children,
  defaultOpen = true,
  toggle,
  extra,
}: {
  title: string;
  children?: ReactNode;
  defaultOpen?: boolean;
  toggle?: { value: boolean; onChange(v: boolean): void };
  extra?: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const expanded = open && (!toggle || toggle.value);
  return (
    <section className={`acc${expanded ? ' open' : ''}`}>
      <div className="acc-head" onClick={() => (toggle && !toggle.value ? toggle.onChange(true) : setOpen(!open))}>
        <span className="acc-caret">
          <Icon name={expanded ? 'down' : 'right'} size={14} />
        </span>
        <span className="acc-title">{title}</span>
        {extra}
        {toggle && <Switch value={toggle.value} onChange={(v) => (toggle.onChange(v), v && setOpen(true))} />}
      </div>
      {expanded && children && <div className="acc-body">{children}</div>}
    </section>
  );
}

/**
 * 按 schema 自动生成参数面板（样式参数与通用参数共用）。
 * values 可以是扁平对象或嵌套对象（键为点路径）。
 * accordion 模式下每个分组可折叠；分组内的 "xxx.enabled" 开关会放到分组标题栏上。
 */
export function ParamPanel({
  schema,
  values,
  onChange,
  hide,
  accordion = false,
}: {
  schema: ParamSchema;
  values: unknown;
  onChange(key: string, v: ParamValue): void;
  hide?: (key: string) => boolean;
  accordion?: boolean;
}) {
  const groups = new Map<string, string[]>();
  for (const key of Object.keys(schema)) {
    if (hide?.(key)) continue;
    const g = schema[key].group ?? '';
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g)!.push(key);
  }
  if (groups.size === 0) return <div className="empty-note">没有可调参数</div>;

  const controls = (keys: string[]) =>
    keys
      .filter((k) => isVisible(schema[k], values))
      .map((key) => <ParamControl key={key} def={schema[key]} value={getPath(values, key)} onChange={(v) => onChange(key, v)} />);

  if (!accordion) {
    return (
      <>
        {[...groups].map(([g, keys]) => (
          <div className="param-group" key={g}>
            {g && <div className="group-title">{g}</div>}
            {controls(keys)}
          </div>
        ))}
      </>
    );
  }

  return (
    <>
      {[...groups].map(([g, keys], i) => {
        const switchKey = keys.find((k) => k.endsWith('.enabled') && schema[k].type === 'boolean');
        const rest = switchKey ? keys.filter((k) => k !== switchKey) : keys;
        return (
          <Accordion
            key={g || i}
            title={g || '参数'}
            defaultOpen={i < 2}
            toggle={switchKey ? { value: Boolean(getPath(values, switchKey)), onChange: (v) => onChange(switchKey, v) } : undefined}
          >
            {controls(rest)}
          </Accordion>
        );
      })}
    </>
  );
}
