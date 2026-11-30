import { useEffect, useRef } from 'react';
import { useImages } from '../store/images';
import { useProject } from '../store/project';
import { Icon } from './icons';

export function ImageList() {
  const items = useImages((s) => s.items);
  const selectedId = useImages((s) => s.selectedId);
  const select = useImages((s) => s.select);
  const remove = useImages((s) => s.remove);
  const clear = useImages((s) => s.clear);
  const overrides = useProject((s) => s.doc.overrides);
  const resetOverride = useProject((s) => s.resetOverride);
  const ready = items.filter((i) => i.status === 'ready').length;
  const failed = items.filter((i) => i.status === 'error').length;
  const listRef = useRef<HTMLDivElement>(null);

  // 键盘切换时让选中项保持可见
  useEffect(() => {
    listRef.current?.querySelector('.thumb.selected')?.scrollIntoView({ block: 'nearest' });
  }, [selectedId]);

  if (items.length === 0) return <aside className="image-list empty-list" />;

  return (
    <aside className="image-list">
      <div className="list-head">
        <span>
          <b>{items.length}</b> 张{failed ? <span className="bad">（{failed} 张无法读取）</span> : ready < items.length ? '（读取中）' : ''}
        </span>
        <button type="button" className="link small" onClick={clear} title="移除全部图片">
          清空
        </button>
      </div>
      <div className="list-body" ref={listRef}>
        {items.map((it, i) => (
          <div
            key={it.id}
            className={`thumb${it.id === selectedId ? ' selected' : ''}${it.status === 'error' ? ' error' : ''}`}
            onClick={() => select(it.id)}
            title={it.error ?? it.path}
          >
            <div className="thumb-img">
              {it.thumbUrl ? (
                <img src={it.thumbUrl} alt="" draggable={false} />
              ) : (
                <span className="thumb-state">{it.status === 'error' ? '无法读取' : <span className="spinner" />}</span>
              )}
              <span className="thumb-index">{i + 1}</span>
              {overrides[it.id] && (
                <button
                  type="button"
                  className="thumb-badge"
                  title="这张图片使用单独设置；点击恢复为全局设置"
                  onClick={(e) => {
                    e.stopPropagation();
                    resetOverride(it.id);
                  }}
                >
                  单独 <Icon name="reset" size={11} />
                </button>
              )}
              <button
                type="button"
                className="thumb-remove"
                title="移除"
                onClick={(e) => {
                  e.stopPropagation();
                  remove(it.id);
                }}
              >
                <Icon name="x" size={12} />
              </button>
            </div>
            <div className="thumb-name">{it.name}</div>
          </div>
        ))}
        <button type="button" className="thumb add" onClick={() => document.getElementById('pick-files')?.click()} title="添加图片">
          <Icon name="plus" size={20} />
          <span>添加</span>
        </button>
      </div>
    </aside>
  );
}
