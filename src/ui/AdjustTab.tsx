import { COMMON_SCHEMA, commonGroupOf } from '../core/commonSchema';
import { useImages } from '../store/images';
import { useEditingConfig, useProject } from '../store/project';
import { useUi } from '../store/ui';
import { getStyleOrDefault } from '../styles/registry';
import { Icon } from './icons';
import { Accordion, ParamPanel } from './ParamPanel';

export function ScopeBanner() {
  const scope = useProject((s) => s.scope);
  const setScope = useProject((s) => s.setScope);
  const item = useImages((s) => s.items.find((i) => i.id === s.selectedId) ?? null);
  const overridden = useProject((s) => (item ? !!s.doc.overrides[item.id] : false));
  const reset = useProject((s) => s.resetOverride);
  if (scope !== 'image' || !item) return null;
  return (
    <div className="scope-banner">
      <div>
        <b>仅修改当前图片</b>
        <span className="muted">「{item.name}」{overridden ? '已有单独设置' : '目前与全局相同'}</span>
      </div>
      <div className="scope-actions">
        {overridden && (
          <button type="button" className="btn small" onClick={() => reset(item.id)} title="删除这张图片的单独设置，恢复为全局设置">
            <Icon name="reset" size={13} /> 恢复全局
          </button>
        )}
        <button type="button" className="btn small ghost" onClick={() => setScope('global')}>
          返回全部图片
        </button>
      </div>
    </div>
  );
}

export function AdjustTab() {
  const config = useEditingConfig();
  const setStyleParam = useProject((s) => s.setStyleParam);
  const setCommon = useProject((s) => s.setCommon);
  const setTab = useUi((s) => s.setTab);
  const style = getStyleOrDefault(config.style.id);
  const unused = new Set(style.unused ?? []);
  const hasCommon = Object.keys(COMMON_SCHEMA).some((k) => !unused.has(commonGroupOf(k)));

  return (
    <div className="tab-body">
      <Accordion
        title={`样式参数 · ${style.name}`}
        extra={
          <button
            type="button"
            className="link small"
            onClick={(e) => {
              e.stopPropagation();
              setTab('style');
            }}
          >
            换样式
          </button>
        }
      >
        {style.category === 'logo' && !config.content.logo && (
          <div className="hint-box">
            此样式需要先上传 Logo。
            <button type="button" className="link" onClick={() => setTab('content')}>
              去上传
            </button>
          </div>
        )}
        <ParamPanel schema={style.schema} values={config.style.params} onChange={setStyleParam} />
      </Accordion>
      {hasCommon ? (
        <ParamPanel schema={COMMON_SCHEMA} values={config.common} onChange={setCommon} hide={(k) => unused.has(commonGroupOf(k))} accordion />
      ) : (
        <p className="footnote">该样式绘制在扩展区域上，不使用颜色、不透明度等通用参数。</p>
      )}
    </div>
  );
}
