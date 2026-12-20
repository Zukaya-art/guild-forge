import { Gold, RarityTag, Sheet } from '../components/common';
import type { Report } from '../game/types';

const LABEL = { great: '大成功', success: '成功', failure: '失敗' } as const;

export function ReportSheet({ reports, onClose }: { reports: Report[]; onClose: () => void }) {
  const totalGold = reports.reduce((s, r) => s + r.gold, 0);
  return (
    <Sheet
      title="帰還報告"
      onClose={onClose}
      footer={<button className="btn btn-gold btn-block" onClick={onClose} data-testid="report-ok">確認</button>}
    >
      {reports.length > 1 && (
        <div className="card row">
          <div className="grow">{reports.length}件の報酬を受け取りました</div>
          <Gold value={totalGold} />
        </div>
      )}
      {reports.map((r) => (
        <div key={r.id} className={`card report o-${r.outcome}`} data-testid="report">
          <div className="row">
            <div className={`outcome big o-${r.outcome}`}>{LABEL[r.outcome]}</div>
            <div className="grow title">{r.questName}</div>
          </div>
          <div className="report-grid">
            <div><span className="muted">報酬</span><Gold value={r.gold} /></div>
            <div><span className="muted">経験値</span><b>+{r.exp}</b></div>
          </div>
          {r.itemNames.length > 0 && (
            <div className="report-items">
              {r.itemNames.map((it, i) => (
                <div key={i} className="row small">
                  <RarityTag rarity={it.rarity} />
                  <span className={`r-text-${it.rarity}`}>{it.name}</span>
                </div>
              ))}
            </div>
          )}
          {r.levelUps.map((l) => (
            <div key={l.name} className="levelup">LEVEL UP! {l.name} → Lv.{l.level}</div>
          ))}
        </div>
      ))}
    </Sheet>
  );
}
