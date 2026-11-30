import { useEffect, useState } from 'react';
import { registerBuiltinFont } from '../core/fonts';
import { registerSavedFonts } from '../store/fonts';
import { useImages } from '../store/images';
import { useProject } from '../store/project';
import { useUi } from '../store/ui';
import { filesFromDrop } from './dropFiles';
import { ExportDialog, ExportProgress } from './ExportDialog';
import { Icon } from './icons';
import { ImageList } from './ImageList';
import { Preview } from './Preview';
import { SidePanel } from './SidePanel';
import { Toolbar } from './Toolbar';

function Toasts() {
  const toasts = useUi((s) => s.toasts);
  const dismiss = useUi((s) => s.dismiss);
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`} onClick={() => dismiss(t.id)}>
          <Icon name={t.kind === 'success' ? 'check' : t.kind === 'info' ? 'info' : 'info'} size={15} />
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  );
}

export function App() {
  const addFiles = useImages((s) => s.addFiles);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    registerBuiltinFont().catch((e) => console.warn(e));
    registerSavedFonts().catch((e) => console.warn(e));
  }, []);

  // 撤销 / 重做快捷键
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      const { undo, redo } = useProject.getState();
      if (k === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((k === 'z' && e.shiftKey) || k === 'y') {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div
      className="app"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        filesFromDrop(e.dataTransfer).then(addFiles);
      }}
    >
      <Toolbar />
      <main className="workspace">
        <ImageList />
        <Preview />
        <SidePanel />
      </main>
      {dragging && (
        <div className="drop-overlay">
          <div>
            <Icon name="upload" size={36} />
            <div>松开以导入图片 / 文件夹</div>
          </div>
        </div>
      )}
      <ExportDialog />
      <ExportProgress />
      <Toasts />
    </div>
  );
}
