import { useMemo, useState } from 'react';
import { Bar, Empty, Gold, SectionTitle, Sheet, fmtDuration, pct } from '../components/common';
import { JobIcon, QuestIcon } from '../components/Icons';
import { BALANCE, JOBS, QUEST_TYPES, STAT_LABEL } from '../game/data';
import { facilityEffects } from '../game/facility';
import { ctx, dispatch, rerollBoard } from '../game/game';
import { calcChance, memberScore } from '../game/quest';
import type { Adventurer, GameState, Quest } from '../game/types';
import { store, useGame, useNow } from '../store';

export function Quests() {
  const s = useGame();
  const now = useNow();
  const [selected, setSelected] = useState<Quest | null>(null);
  const idle = s.adventurers.filter((a) => a.status === 'idle');
  const maxTier = facilityEffects.maxTier(s.facilities.board);
  const slots = facilityEffects.boardSlots(s.facilities.board);

  return (
    <div className="page">
      <SectionTitle
        right={
          <button className="btn btn-sm" onClick={() => store.apply(rerollBoard(s, ctx()), '依頼を入れ替えました')}>
            入替 <Gold value={BALANCE.boardRerollCost} />
          </button>
        }
      >
        依頼掲示板
      </SectionTitle>
      <div className="muted small mb">
        最大難度 ★{maxTier}・掲示 {s.board.length}/{slots}件
        {s.board.length < slots && `・補充まで ${fmtDuration(s.boardRefreshAt - now)}`}
        ・待機中 {idle.length}人
      </div>
      {s.board.length === 0 ? (
        <Empty>掲示中の依頼はありません。しばらくすると新しい依頼が届きます。</Empty>
      ) : (
        <div className="list">
          {s.board.map((q) => (
            <QuestCard key={q.id} quest={q} best={bestChance(s, q)} onClick={() => setSelected(q)} />
          ))}
        </div>
      )}
      {selected && <DispatchSheet quest={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

function bestChance(s: GameState, q: Quest): number {
  const party = autoParty(s, q);
  return party.length ? calcChance(party, q, s.inventory).success : 0;
}

/** おまかせ編成: スコアが高い順に、成功率90%に達するか最大人数まで */
export function autoParty(s: GameState, q: Quest): Adventurer[] {
  const pool = s.adventurers.filter((a) => a.status === 'idle' && a.fatigue <= BALANCE.maxFatigueToDispatch);
  const party: Adventurer[] = [];
  while (party.length < q.maxParty && pool.length) {
    pool.sort((a, b) => calcChance([...party, b], q, s.inventory).success - calcChance([...party, a], q, s.inventory).success);
    party.push(pool.shift()!);
    if (calcChance(party, q, s.inventory).success >= 0.9) break;
  }
  return party;
}

function QuestCard({ quest: q, best, onClick }: { quest: Quest; best: number; onClick: () => void }) {
  const def = QUEST_TYPES[q.type];
  return (
    <button className={`card quest-card qt-${q.type}`} onClick={onClick} data-testid="quest">
      <div className="row">
        <div className="quest-icon"><QuestIcon type={q.type} size={24} /></div>
        <div className="grow">
          <div className="title">{q.name}</div>
          <div className="muted small">{def.name}・★{q.tier}・{fmtDuration(q.durationSec * 1000)}・推奨{q.recParty}人(最大{q.maxParty})</div>
        </div>
      </div>
      <div className="quest-meta">
        <span className="chip">{STAT_LABEL[def.primary]}重視</span>
        <span className="chip">必要 {q.requirement}</span>
        <span className="chip">EXP {q.rewardExp}</span>
        <Gold value={q.rewardGold} />
      </div>
      <div className="quest-chance">
        <span className="muted small">見込み</span>
        <Bar value={best} max={1} kind={best >= 0.75 ? 'green' : best >= 0.5 ? 'gold' : 'fatigue'} />
        <b className="small">{best ? pct(best) : '—'}</b>
      </div>
    </button>
  );
}

function DispatchSheet({ quest: q, onClose }: { quest: Quest; onClose: () => void }) {
  const s = useGame();
  const [picked, setPicked] = useState<string[]>(() => autoParty(s, q).map((a) => a.id));
  const def = QUEST_TYPES[q.type];
  const stillOnBoard = s.board.some((b) => b.id === q.id);
  const members = picked.map((id) => s.adventurers.find((a) => a.id === id)).filter(Boolean) as Adventurer[];
  const chance = useMemo(() => calcChance(members, q, s.inventory), [members, q, s.inventory]);
  const candidates = [...s.adventurers].sort((a, b) => {
    const av = a.status === 'idle' ? 0 : 1;
    const bv = b.status === 'idle' ? 0 : 1;
    return av - bv || memberScore(b, q, s.inventory, 1) - memberScore(a, q, s.inventory, 1);
  });

  const toggle = (adv: Adventurer) => {
    if (picked.includes(adv.id)) setPicked(picked.filter((x) => x !== adv.id));
    else if (picked.length >= q.maxParty) store.toast(`最大${q.maxParty}人までです`, 'error');
    else setPicked([...picked, adv.id]);
  };

  const go = () => {
    if (store.apply(dispatch(s, q.id, picked, ctx()), `「${q.name}」へ出発しました`)) onClose();
  };

  if (!stillOnBoard) {
    return <Sheet title={q.name} onClose={onClose}><Empty>この依頼はすでに受注済みです。</Empty></Sheet>;
  }

  return (
    <Sheet
      title={<span className="row"><QuestIcon type={q.type} size={20} /> {q.name}</span>}
      onClose={onClose}
      footer={
        <div className="dispatch-foot">
          <div className="chance-box">
            <div><span className="muted small">成功率</span><b className="big-num" data-testid="success-rate">{pct(chance.success)}</b></div>
            <div><span className="muted small">大成功</span><b className="big-num text-gold">{pct(chance.great)}</b></div>
            <div><span className="muted small">スコア</span><b className="big-num">{chance.score}<span className="muted small">/{q.requirement}</span></b></div>
          </div>
          <div className="row gap">
            <button className="btn" onClick={() => setPicked(autoParty(s, q).map((a) => a.id))}>おまかせ</button>
            <button className="btn btn-gold grow" disabled={picked.length === 0} onClick={go} data-testid="dispatch">
              {picked.length}人で派遣する
            </button>
          </div>
        </div>
      }
    >
      <div className="card">
        <div className="muted small">{def.name}・★{q.tier}・所要 {fmtDuration(q.durationSec * 1000)}</div>
        <div className="small mt-s">
          推奨能力: <b>{STAT_LABEL[def.primary]}</b>＞{STAT_LABEL[def.secondary]}
          ・得意職: {Object.keys(def.jobBonus).map((j) => JOBS[j as keyof typeof JOBS].name).join('・')}
        </div>
        <div className="quest-meta mt-s">
          <Gold value={q.rewardGold} />
          <span className="chip">EXP {q.rewardExp}</span>
          <span className="chip">名声 {q.rewardFame}</span>
          <span className="chip">装備 {pct(q.dropChance)}</span>
        </div>
      </div>
      <div className="muted small mb">メンバーを選択 ({picked.length}/{q.maxParty})</div>
      <div className="list">
        {candidates.map((a) => {
          const disabled = a.status !== 'idle' || a.fatigue > BALANCE.maxFatigueToDispatch;
          const on = picked.includes(a.id);
          return (
            <button
              key={a.id}
              className={`card member-row ${on ? 'on' : ''}`}
              disabled={disabled}
              onClick={() => toggle(a)}
              data-testid="member"
            >
              <div className={`job-badge j-${a.job}`}><JobIcon job={a.job} size={18} /></div>
              <div className="grow">
                <div className="title">{a.name} <span className="muted small">Lv.{a.level}</span></div>
                <div className="muted small">
                  {JOBS[a.job].name}・貢献 {Math.round(memberScore(a, q, s.inventory, Math.max(2, picked.length)))}
                  {a.status === 'questing' && '・派遣中'}
                  {a.status === 'injured' && '・負傷中'}
                  {a.status === 'idle' && a.fatigue > BALANCE.maxFatigueToDispatch && '・疲労困憊'}
                </div>
              </div>
              <div className="fatigue-mini">
                <span className="muted small">疲労</span>
                <Bar value={a.fatigue} max={100} kind="fatigue" />
              </div>
              <div className={`check ${on ? 'on' : ''}`}>{on ? '✓' : ''}</div>
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}
