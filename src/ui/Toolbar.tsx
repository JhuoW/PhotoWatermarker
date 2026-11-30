import { useExporter } from '../store/exporter';
import { useImages } from '../store/images';
import { useProject } from '../store/project';
import { Icon } from './icons';

const sortByPath = (files: File[]) =>
  files.sort((a, b) => (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name, 'zh-CN', { numeric: true }));

export function Toolbar() {
  const addFiles = useImages((s) => s.addFiles);
  const hasImages = useImages((s) => s.items.length > 0);
  const readyCount = useImages((s) => s.items.filter((i) => i.status === 'ready').length);
  const openDialog = useExporter((s) => s.openDialog);
  const running = useExporter((s) => !!s.run && (s.run.phase === 'render' || s.run.phase === 'zip'));
  const { scope, setScope, undo, redo } = useProject();
  const canUndo = useProject((s) => s.past.length > 0);
  const canRedo = useProject((s) => s.future.length > 0);

  return (
    <header className="toolbar">
      <div className="brand">
        <span className="brand-mark">W</span>
        <span>批量水印</span>
      </div>

      <div className="tb-group">
        <button type="button" className="btn" onClick={() => document.getElementById('pick-files')?.click()}>
          <Icon name="plus" /> 添加图片
        </button>
        <button type="button" className="btn ghost" onClick={() => document.getElementById('pick-folder')?.click()} title="导入整个文件夹">
          <Icon name="folder" /> 文件夹
        </button>
      </div>

      <div className="tb-group">
        <button type="button" className="icon-btn" disabled={!canUndo} onClick={undo} title="撤销（Ctrl+Z）">
          <Icon name="undo" />
        </button>
        <button type="button" className="icon-btn" disabled={!canRedo} onClick={redo} title="重做（Ctrl+Shift+Z / Ctrl+Y）">
          <Icon name="redo" />
        </button>
      </div>

      <div className="tb-group scope" title="修改水印时，是作用于所有图片，还是只作用于当前这一张">
        <span className="tb-label">修改作用于</span>
        <div className="segmented compact">
          <button type="button" className={scope === 'global' ? 'on' : ''} onClick={() => setScope('global')}>
            全部图片
          </button>
          <button type="button" className={scope === 'image' ? 'on' : ''} disabled={!hasImages} onClick={() => setScope('image')}>
            仅当前图片
          </button>
        </div>
      </div>

      <div className="spacer" />
      <span className="local-note" title="图片只在本机浏览器中处理">
        <Icon name="lock" size={13} /> 本地处理，不上传
      </span>
      <button type="button" className="btn primary" disabled={!readyCount || running} onClick={() => openDialog(true)}>
        <Icon name="download" /> 导出{readyCount ? ` ${readyCount} 张` : ''}
      </button>

      <input
        id="pick-files"
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,.heic,.heif"
        hidden
        onChange={(e) => {
          addFiles(sortByPath([...(e.target.files ?? [])]));
          e.target.value = '';
        }}
      />
      <input
        id="pick-folder"
        type="file"
        hidden
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
        onChange={(e) => {
          addFiles(sortByPath([...(e.target.files ?? [])]));
          e.target.value = '';
        }}
      />
    </header>
  );
}
