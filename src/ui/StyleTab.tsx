import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { applyCard } from '../core/config';
import type { WatermarkConfig } from '../core/types';
import { useAssetBitmap } from '../store/assets';
import { useEditingConfig, useProject } from '../store/project';
import { toast, useUi } from '../store/ui';
import { CARDS, type StyleCard } from '../styles/registry';
import { Icon } from './icons';
import { renderThumb } from './thumbs';

const CATEGORIES = [
  { id: 'all', label: '全部' },
  { id: 'tile', label: '平铺' },
  { id: 'single', label: '单个' },
  { id: 'decor', label: '印章装饰' },
  { id: 'frame', label: '边框' },
  { id: 'logo', label: 'Logo' },
] as const;

/** 卡片缩略图：用当前的水印内容与通用参数套用该样式 */
const Card = memo(function Card({
  card,
  base,
  touched,
  logo,
  active,
  needsLogo,
}: {
  card: StyleCard;
  base: WatermarkConfig;
  touched: string[];
  logo: ImageBitmap | null;
  active: boolean;
  needsLogo: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const seq = useRef(0);
  const cfg = useMemo(() => applyCard(base, touched, card), [base, touched, card]);
  const apply = useProject((s) => s.applyCard);
  const setHover = useUi((s) => s.setHoverCard);
  const setTab = useUi((s) => s.setTab);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const my = ++seq.current;
    // 错开渲染，避免一次性渲染所有卡片造成卡顿
    const t = setTimeout(() => void renderThumb(canvas, cfg, logo, () => my === seq.current), 60 + Math.random() * 120);
    return () => clearTimeout(t);
  }, [cfg, logo]);

  return (
    <button
      type="button"
      className={`style-card${active ? ' active' : ''}`}
      onMouseEnter={() => !needsLogo && setHover(card.key)}
      onMouseLeave={() => setHover(null)}
      onClick={() => {
        setHover(null);
        if (needsLogo) {
          toast('这个样式需要先上传 Logo', 'warn');
          setTab('content');
          return;
        }
        apply(card.key);
      }}
      title={card.style.description ?? card.preset.name}
    >
      <div className="card-thumb">
        <canvas ref={ref} />
        {active && (
          <span className="card-check">
            <Icon name="check" size={12} strokeWidth={3} />
          </span>
        )}
        {needsLogo && <span className="card-need">需先上传 Logo</span>}
      </div>
      <span className="card-name">{card.preset.name}</span>
    </button>
  );
});

export function StyleTab() {
  const [cat, setCat] = useState<(typeof CATEGORIES)[number]['id']>('all');
  const config = useEditingConfig();
  const touched = useProject((s) => s.doc.touchedCommon);
  const activeCard = useProject((s) => s.activeCard);
  const setTab = useUi((s) => s.setTab);
  const logo = useAssetBitmap(config.content.logo?.assetId);
  const cards = cat === 'all' ? CARDS : CARDS.filter((c) => c.style.category === cat);
  // 高亮：最近应用的卡片若与当前样式一致则用它，否则取该样式的第一张卡片
  const activeKey = CARDS.find((c) => c.key === activeCard)?.style.id === config.style.id ? activeCard : CARDS.find((c) => c.style.id === config.style.id)?.key;

  return (
    <div className="tab-body">
      <div className="tab-intro">
        <span>鼠标悬停卡片即可在左侧预览效果，点击应用。</span>
        <button type="button" className="link" onClick={() => setTab('adjust')}>
          调整参数 <Icon name="right" size={12} />
        </button>
      </div>
      <div className="chips">
        {CATEGORIES.map((c) => (
          <button key={c.id} type="button" className={`chip${cat === c.id ? ' on' : ''}`} onClick={() => setCat(c.id)}>
            {c.label}
          </button>
        ))}
      </div>
      <div className="style-grid">
        {cards.map((c) => (
          <Card
            key={c.key}
            card={c}
            base={config}
            touched={touched}
            logo={logo}
            active={c.key === activeKey}
            needsLogo={c.style.category === 'logo' && !config.content.logo}
          />
        ))}
      </div>
      <p className="footnote">缩略图为突出样式已提高水印浓度；实际效果以左侧预览为准。</p>
    </div>
  );
}
