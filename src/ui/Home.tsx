import { useState } from 'react';
import { Bar, Empty, Gold, SectionTitle, fmtDuration, fmtGold } from '../components/common';
import { QuestIcon } from '../components/Icons';
import { QUEST_TYPES } from '../game/data';
import { facilityEffects, guildRank, nextGuildRankFame } from '../game/facility';
import { claim, claimAll, ctx } from '../game/game';
import type { Report } from '../game/types';
import { store, useGame, useNow } from '../store';
import { ReportSheet } from './ReportSheet';

export const OUTCOME_LABEL = { great: '大成功', success: '成功', failure: '失敗' } as const;

export function Home({ goto }: { goto: (tab: 'quests' | 'adventurers') => void }) {
  const s = useGame();
  const now = useNow();
  const [reports, setReports] = useState<Report[] | null>(null);
  const rank = guildRank(s.fame);
  const nextFame = nextGuildRankFame(s.fame);
  const completed = s.active.filter((a) => a.status === 'completed');
  const running = s.active.filter((a) => a.status === 'running').sort((a, b) => a.endsAt - b.endsAt);
  const idle = s.adventurers.filter((a) => a.status === 'idle').length;
  const injured = s.adventurers.filter((a) => a.status === 'injured').length;
  const nameOf = (id: string) => s.adventurers.find((a) => a.id === id)?.name.split('・')[0] ?? '—';

  const onClaimAll = () => {
    const res = claimAll(s, ctx());
    if (res.reports.length) {
      store.set(res.state);
      setReports(res.reports);
    }
  };
  const onClaim = (id: string) => {
    const r = store.applyValue(claim(s, id, ctx())).value;
    if (r) setReports([r]);
  };

  return (
    <div className="page">
      <div className="card guild-card">
        <div className="guild-rank">
          <div className="rank-badge big">{rank}</div>
          <div>
            <div className="muted small">ギルドランク</div>
            <div className="guild-fame">名声 {fmtGold(s.fame)}{nextFame ? ` / ${fmtGold(nextFame)}` : ''}</div>
          </div>
        </div>
        {nextFame && <Bar value={s.fame} max={nextFame} />}
        <div className="guild-stats">
          <div><span className="muted">所属</span><b>{s.adventurers.length}/{facilityEffects.maxRoster(s.facilities.hq)}</b></div>
          <div><span className="muted">待機</span><b>{idle}</b></div>
          <div><span className="muted">派遣中</span><b>{running.reduce((n, a) => n + a.members.length, 0)}</b></div>
          <div><span className="muted">負傷</span><b className={injured ? 'text-red' : ''}>{injured}</b></div>
        </div>
      </div>

      {completed.length > 0 && (
        <>
          <SectionTitle right={<button className="btn btn-gold btn-sm" onClick={onClaimAll} data-testid="claim-all">すべて受け取る</button>}>
            帰還報告 <span className="badge">{completed.length}</span>
          </SectionTitle>
          <div className="list">
            {completed.map((a) => (
              <button key={a.id} className={`card row report-row o-${a.result!.outcome}`} onClick={() => onClaim(a.id)} data-testid="claim">
                <QuestIcon type={a.quest.type} size={22} />
                <div className="grow">
                  <div className="title">{a.quest.name}</div>
                  <div className="muted small">{a.members.map(nameOf).join('・')}</div>
                </div>
                <div className="right">
                  <div className={`outcome o-${a.result!.outcome}`}>{OUTCOME_LABEL[a.result!.outcome]}</div>
                  <Gold value={a.result!.gold} />
                </div>
              </button>
            ))}
          </div>
        </>
      )}

      <SectionTitle>遂行中の依頼</SectionTitle>
      {running.length === 0 ? (
        <Empty>
          派遣中の依頼はありません。
          <button className="btn btn-gold mt" onClick={() => goto('quests')}>依頼掲示板へ</button>
        </Empty>
      ) : (
        <div className="list">
          {running.map((a) => {
            const total = a.endsAt - a.startedAt;
            const done = Math.min(total, now - a.startedAt);
            return (
              <div key={a.id} className="card" data-testid="running">
                <div className="row">
                  <QuestIcon type={a.quest.type} size={22} />
                  <div className="grow">
                    <div className="title">{a.quest.name} <span className="tier">★{a.quest.tier}</span></div>
                    <div className="muted small">{QUEST_TYPES[a.quest.type].name}・{a.members.map(nameOf).join('・')}</div>
                  </div>
                  <div className="right mono">{fmtDuration(a.endsAt - now)}</div>
                </div>
                <Bar value={done} max={total} />
              </div>
            );
          })}
        </div>
      )}

      {s.log.length > 0 && (
        <>
          <SectionTitle>最近の記録</SectionTitle>
          <div className="card log">
            {s.log.slice(0, 8).map((r) => (
              <div key={r.id} className="log-row">
                <span className={`outcome o-${r.outcome}`}>{OUTCOME_LABEL[r.outcome]}</span>
                <span className="grow ellipsis">{r.questName}</span>
                <Gold value={r.gold} />
              </div>
            ))}
          </div>
        </>
      )}

      <div className="card hint">
        <b>ギルド運営のコツ</b>
        <ul>
          <li>依頼の種類ごとに活躍する職業が違います。戦士は討伐・護衛、斥候は採取・遺跡が得意。</li>
          <li>職業がばらけたパーティーにはボーナス。僧侶がいると疲労と負傷が減ります。</li>
          <li>名声を貯めてギルドランクを上げると、施設をさらに強化できます。</li>
        </ul>
      </div>

      {reports && <ReportSheet reports={reports} onClose={() => setReports(null)} />}
    </div>
  );
}
