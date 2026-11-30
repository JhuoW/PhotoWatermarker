import { type PanelTab, useUi } from '../store/ui';
import { AdjustTab, ScopeBanner } from './AdjustTab';
import { ContentTab } from './ContentTab';
import { Icon, type IconName } from './icons';
import { PresetsTab } from './PresetsTab';
import { StyleTab } from './StyleTab';

const TABS: { id: PanelTab; label: string; icon: IconName }[] = [
  { id: 'style', label: '样式', icon: 'layers' },
  { id: 'content', label: '内容', icon: 'type' },
  { id: 'adjust', label: '调整', icon: 'sliders' },
  { id: 'presets', label: '预设', icon: 'bookmark' },
];

export function SidePanel() {
  const tab = useUi((s) => s.tab);
  const setTab = useUi((s) => s.setTab);
  return (
    <aside className="side-panel">
      <nav className="tabs">
        {TABS.map((t) => (
          <button key={t.id} type="button" className={`tab${tab === t.id ? ' on' : ''}`} onClick={() => setTab(t.id)}>
            <Icon name={t.icon} size={16} />
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
      <ScopeBanner />
      <div className="tab-scroll">
        {tab === 'style' && <StyleTab />}
        {tab === 'content' && <ContentTab />}
        {tab === 'adjust' && <AdjustTab />}
        {tab === 'presets' && <PresetsTab />}
      </div>
    </aside>
  );
}
