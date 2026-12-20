import { useEffect, useState } from 'react';
import { Gold, Sheet, fmtDuration } from './components/common';
import { Crest, IconCastle, IconChest, IconGear, IconHome, IconScroll, IconUsers } from './components/Icons';
import { guildRank } from './game/facility';
import { store, useGame, useToasts } from './store';
import { Adventurers } from './ui/Adventurers';
import { Facilities } from './ui/Facilities';
import { Home } from './ui/Home';
import { Quests } from './ui/Quests';
import { Settings } from './ui/Settings';
import { Warehouse } from './ui/Warehouse';

type Tab = 'home' | 'adventurers' | 'quests' | 'warehouse' | 'facilities' | 'settings';

const TABS: { id: Exclude<Tab, 'settings'>; label: string; Icon: typeof IconHome }[] = [
  { id: 'home', label: 'ホーム', Icon: IconHome },
  { id: 'adventurers', label: '冒険者', Icon: IconUsers },
  { id: 'quests', label: '依頼', Icon: IconScroll },
  { id: 'warehouse', label: '倉庫', Icon: IconChest },
  { id: 'facilities', label: '施設', Icon: IconCastle },
];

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
          <Crest size={30} />
          <div>
            <div className="brand-name">GUILD FORGE</div>
            <div className="brand-sub">ギルドランク <b>{guildRank(s.fame)}</b></div>
          </div>
        </button>
        <div className="top-gold" data-testid="gold"><Gold value={s.gold} /></div>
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
        {TABS.map(({ id, label, Icon }) => (
          <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)} data-testid={`nav-${id}`}>
            <span className="tab-icon">
              <Icon size={22} />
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
