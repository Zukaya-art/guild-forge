import { useEffect, useRef, useState } from 'react';
import { Sheet, fmtDuration } from './components/common';
import { Crest, IconGear } from './components/Icons';
import { UiIcon } from './components/Pixel';
import { guildRank } from './game/facility';
import { store, useGame, useToasts } from './store';
import { Adventurers } from './ui/Adventurers';
import { Facilities } from './ui/Facilities';
import { Home } from './ui/Home';
import { Quests } from './ui/Quests';
import { Settings } from './ui/Settings';
import { Warehouse } from './ui/Warehouse';

type Tab = 'home' | 'adventurers' | 'quests' | 'warehouse' | 'facilities' | 'settings';

const TABS: { id: Exclude<Tab, 'settings'>; label: string; icon: string }[] = [
  { id: 'home', label: 'ギルド', icon: 'guild' },
  { id: 'adventurers', label: '冒険者', icon: 'hero' },
  { id: 'quests', label: '依頼', icon: 'scroll' },
  { id: 'warehouse', label: '倉庫', icon: 'chest' },
  { id: 'facilities', label: '施設', icon: 'hammer' },
];

/** 増減をアニメーションするゴールド表示 */
function GoldCounter({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const [pops, setPops] = useState<{ id: number; d: number }[]>([]);
  const prev = useRef(value);
  const seq = useRef(0);
  useEffect(() => {
    const from = prev.current;
    const diff = value - from;
    prev.current = value;
    if (diff === 0) return;
    const id = ++seq.current;
    setPops((p) => [...p.slice(-2), { id, d: diff }]);
    window.setTimeout(() => setPops((p) => p.filter((x) => x.id !== id)), 1400);
    let raf = 0;
    const st = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - st) / 600);
      setShown(Math.round(from + diff * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return (
    <div className="top-gold" data-testid="gold" data-value={value} aria-label={`所持金 ${value.toLocaleString('ja-JP')}G`}>
      <UiIcon id="coin" scale={2} />
      <span className="num">{shown.toLocaleString('ja-JP')}</span>
      {pops.map((p) => <span key={p.id} className={`gold-pop ${p.d > 0 ? 'up' : 'down'}`}>{p.d > 0 ? '+' : ''}{p.d.toLocaleString('ja-JP')}</span>)}
    </div>
  );
}

export default function App() {
  const s = useGame();
  const toasts = useToasts();
  const [tab, setTab] = useState<Tab>('home');
  const [offline, setOffline] = useState(store.offlineSummary);

  useEffect(() => {
    store.start();
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);

  const completed = s.active.filter((a) => a.status === 'completed').length;
  const idle = s.adventurers.filter((a) => a.status === 'idle').length;

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" onClick={() => setTab('home')} aria-label="ホームへ">
          <Crest size={34} />
          <div>
            <div className="brand-name">GUILD FORGE</div>
            <div className="brand-sub">ギルドランク <b>{guildRank(s.fame)}</b></div>
          </div>
        </button>
        <GoldCounter value={s.gold} />
        <button className={`icon-btn ${tab === 'settings' ? 'on' : ''}`} onClick={() => setTab('settings')} aria-label="設定" data-testid="nav-settings">
          <IconGear size={22} />
        </button>
      </header>

      <main className="content">
        {tab === 'home' && <Home goto={setTab} />}
        {tab === 'adventurers' && <Adventurers />}
        {tab === 'quests' && <Quests />}
        {tab === 'warehouse' && <Warehouse />}
        {tab === 'facilities' && <Facilities />}
        {tab === 'settings' && <Settings />}
      </main>

      <nav className="tabbar">
        {TABS.map(({ id, label, icon }) => (
          <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)} data-testid={`nav-${id}`}>
            <span className="tab-icon">
              <UiIcon id={icon} scale={2} />
              {id === 'home' && completed > 0 && <span className="dot">{completed}</span>}
              {id === 'quests' && idle > 0 && completed === 0 && <span className="dot dot-soft">{idle}</span>}
            </span>
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <div className="toasts" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast t-${t.kind}`}>{t.text}</div>)}
      </div>

      {offline && (
        <Sheet title="おかえりなさい、ギルドマスター" onClose={() => setOffline(null)}
          footer={<button className="btn btn-gold btn-block" onClick={() => { setOffline(null); setTab('home'); }}>報告を確認する</button>}>
          <div className="card center">
            <div className="muted">留守にしていた時間</div>
            <div className="big-num">{fmtDuration(offline.ms)}</div>
            <div className="mt-s">その間に <b className="text-gold">{offline.completed}件</b> の依頼が完了しました。</div>
            <div className="muted small mt-s">冒険者たちは宿舎で休息し、疲労が回復しています。</div>
          </div>
        </Sheet>
      )}
    </div>
  );
}
