import { useState } from 'react';
import { Bar, Gold, fmtDuration, fmtGold } from '../components/common';
import { UiIcon } from '../components/Pixel';
import { QUEST_TYPES } from '../game/data';
import { facilityEffects, guildRank, nextGuildRankFame } from '../game/facility';
import { claim, claimAll, ctx } from '../game/game';
import type { ActiveQuest, Report } from '../game/types';
import { store, useGame, useNow } from '../store';
import { AdventurerSheet } from './Adventurers';
import { ResultCinematic } from './ResultCinematic';
import { ExpeditionView, GuildHallView, expeditionStatus } from './Scenes';

export const OUTCOME_LABEL = { great: '大成功', success: '成功', failure: '失敗' } as const;

export function Home({ goto }: { goto: (tab: 'quests' | 'adventurers') => void }) {
  const s = useGame();
  const [reports, setReports] = useState<Report[] | null>(null);
  const [advId, setAdvId] = useState<string | null>(null);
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
    <div className="page home">
      <div className="hall-frame">
        <GuildHallView onSelect={setAdvId} selected={advId} />
        <div className="hall-hud">
          <div className="hall-rank">
            <div className="rank-shield"><span>{rank}</span></div>
            <div className="hall-fame">
              <div className="small">名声 {fmtGold(s.fame)}{nextFame ? ` / ${fmtGold(nextFame)}` : ''}</div>
              {nextFame && <Bar value={s.fame} max={nextFame} />}
            </div>
          </div>
        </div>
        <div className="hall-stats">
          <span>所属 <b>{s.adventurers.length}/{facilityEffects.maxRoster(s.facilities.hq)}</b></span>
          <span className="c-green">待機 <b>{idle}</b></span>
          <span className="c-blue">遠征 <b>{running.reduce((n, a) => n + a.members.length, 0)}</b></span>
          <span className={injured ? 'c-red' : ''}>負傷 <b>{injured}</b></span>
        </div>
      </div>
      <div className="muted tiny center hall-tip">冒険者をタップすると詳しく見られます</div>

      {completed.length > 0 && (
        <div className="returns">
          <button className="return-banner" onClick={onClaimAll} data-testid="claim-all">
            <UiIcon id="chest" scale={3} />
            <span className="grow">
              <b>冒険者が帰還しました！</b>
              <span className="small">{completed.length}件の報告 — タップで報酬を受け取る</span>
            </span>
            <span className="badge">{completed.length}</span>
          </button>
          <div className="list">
            {completed.map((a) => (
              <button key={a.id} className={`panel row report-row o-${a.result!.outcome}`} onClick={() => onClaim(a.id)} data-testid="claim">
                <span className={`seal qt-${a.quest.type}`}>{QUEST_TYPES[a.quest.type].name.slice(0, 2)}</span>
                <div className="grow">
                  <div className="title ellipsis">{a.quest.name}</div>
                  <div className="muted small ellipsis">{a.members.map(nameOf).join('・')}</div>
                </div>
                <div className="right">
                  <div className={`outcome o-${a.result!.outcome}`}>{OUTCOME_LABEL[a.result!.outcome]}</div>
                  <Gold value={a.result!.gold} />
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      <h2 className="heading">遠征中のパーティー</h2>
      {running.length === 0 ? (
        <div className="panel empty-hero">
          <div>ギルドは静かだ……。冒険者たちが依頼を待っている。</div>
          <button className="btn btn-gold mt" onClick={() => goto('quests')}>依頼掲示板へ</button>
        </div>
      ) : (
        <div className="list">
          {running.map((a) => <ExpeditionCard key={a.id} aq={a} nameOf={nameOf} />)}
        </div>
      )}

      {s.log.length > 0 && (
        <>
          <h2 className="heading">冒険の記録</h2>
          <div className="panel log">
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

      {reports && <ResultCinematic reports={reports} onClose={() => setReports(null)} />}
      {advId && <AdventurerSheet id={advId} onClose={() => setAdvId(null)} />}
    </div>
  );
}

function ExpeditionCard({ aq, nameOf }: { aq: ActiveQuest; nameOf: (id: string) => string }) {
  const now = useNow();
  const total = aq.endsAt - aq.startedAt;
  const done = Math.min(total, now - aq.startedAt);
  return (
    <div className={`panel exp-card qt-${aq.quest.type}`} data-testid="running">
      <div className="exp-head">
        <span className={`seal qt-${aq.quest.type}`}>{QUEST_TYPES[aq.quest.type].name.slice(0, 2)}</span>
        <div className="grow">
          <div className="title ellipsis">{aq.quest.name} <span className="tier">{'★'.repeat(Math.min(aq.quest.tier, 5))}{aq.quest.tier > 5 ? `+${aq.quest.tier - 5}` : ''}</span></div>
          <div className="muted small ellipsis">{aq.members.map(nameOf).join('・')}</div>
        </div>
        <div className="exp-time num">{fmtDuration(aq.endsAt - now)}</div>
      </div>
      <ExpeditionView aq={aq} />
      <div className="exp-foot">
        <span className="exp-status">{expeditionStatus(aq, now)}</span>
        <Bar value={done} max={total} />
      </div>
    </div>
  );
}
