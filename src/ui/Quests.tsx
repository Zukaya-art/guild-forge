import { useMemo, useState } from 'react';
import { Bar, Empty, Gold, Sheet, fmtDuration, pct } from '../components/common';
import { CharSprite, Portrait, QuestEmblem } from '../components/Pixel';
import { BALANCE, JOBS, QUEST_TYPES, STAT_LABEL } from '../game/data';
import { facilityEffects } from '../game/facility';
import { ctx, dispatch, rerollBoard } from '../game/game';
import { calcChance, memberScore } from '../game/quest';
import { lookOf } from '../gfx/draw';
import type { Adventurer, GameState, Quest } from '../game/types';
import { store, useGame, useNow } from '../store';
import { Departure } from './Departure';

export function Quests() {
  const s = useGame();
  const now = useNow();
  const [selected, setSelected] = useState<Quest | null>(null);
  const [departing, setDeparting] = useState<string | null>(null);
  const idle = s.adventurers.filter((a) => a.status === 'idle');
  const maxTier = facilityEffects.maxTier(s.facilities.board);
  const slots = facilityEffects.boardSlots(s.facilities.board);

  return (
    <div className="page">
      <div className="board-head panel">
        <div className="grow">
          <div className="title">依頼掲示板</div>
          <div className="muted small">
            最大難度 ★{maxTier}・掲示 {s.board.length}/{slots}件
            {s.board.length < slots && `・補充まで ${fmtDuration(s.boardRefreshAt - now)}`}
            ・待機 {idle.length}人
          </div>
        </div>
        <button className="btn btn-sm" onClick={() => store.apply(rerollBoard(s, ctx()), '依頼を張り替えました')}>
          張替 <Gold value={BALANCE.boardRerollCost} />
        </button>
      </div>
      {s.board.length === 0 ? (
        <Empty>掲示中の依頼はありません。しばらくすると新しい依頼が届きます。</Empty>
      ) : (
        <div className="quest-board">
          {s.board.map((q, i) => (
            <QuestCard key={q.id} quest={q} best={bestChance(s, q)} tilt={(i % 3) - 1} onClick={() => setSelected(q)} />
          ))}
        </div>
      )}
      {selected && <DispatchSheet quest={selected} onClose={() => setSelected(null)} onDispatched={(id) => { setSelected(null); setDeparting(id); }} />}
      {departing && <Departure activeId={departing} onDone={() => setDeparting(null)} />}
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

function Tier({ n }: { n: number }) {
  return <span className="tier-stars">{'★'.repeat(Math.min(n, 5))}{n > 5 && <b>+{n - 5}</b>}</span>;
}

function QuestCard({ quest: q, best, onClick, tilt }: { quest: Quest; best: number; onClick: () => void; tilt: number }) {
  const def = QUEST_TYPES[q.type];
  const danger = best < 0.5 ? 'hard' : best < 0.75 ? 'mid' : 'easy';
  return (
    <button className={`notice qt-${q.type}`} style={{ ['--tilt' as string]: `${tilt * 0.6}deg` }} onClick={onClick} data-testid="quest">
      <span className="pin" />
      <div className="notice-top">
        <div className="notice-art"><QuestEmblem quest={q} scale={q.type === 'escort' ? 2 : 3} /></div>
        <div className="grow">
          <div className={`notice-type qt-${q.type}`}>{def.name}</div>
          <div className="notice-title">{q.name}</div>
          <Tier n={q.tier} />
        </div>
      </div>
      <div className="notice-meta">
        <span>⏱ {fmtDuration(q.durationSec * 1000)}</span>
        <span>推奨{q.recParty}人</span>
        <span>{STAT_LABEL[def.primary]}重視</span>
      </div>
      <div className="notice-reward">
        <Gold value={q.rewardGold} />
        <span className="exp-tag">EXP {q.rewardExp}</span>
        <span className={`chance-stamp ${danger}`}>{best ? pct(best) : '—'}</span>
      </div>
    </button>
  );
}

function DispatchSheet({ quest: q, onClose, onDispatched }: { quest: Quest; onClose: () => void; onDispatched: (id: string) => void }) {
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
    const res = store.applyValue(dispatch(s, q.id, picked, ctx()));
    if (res.ok && res.value) onDispatched(res.value);
  };

  if (!stillOnBoard) {
    return <Sheet title={q.name} onClose={onClose}><Empty>この依頼はすでに受注済みです。</Empty></Sheet>;
  }

  const gaugeClass = chance.success >= 0.75 ? 'good' : chance.success >= 0.5 ? 'mid' : 'bad';

  return (
    <Sheet
      title={q.name}
      onClose={onClose}
      footer={
        <div className="dispatch-foot">
          <div className="row gap">
            <button className="btn" onClick={() => setPicked(autoParty(s, q).map((a) => a.id))}>おまかせ</button>
            <button className="btn btn-gold btn-go grow" disabled={picked.length === 0} onClick={go} data-testid="dispatch">
              {picked.length}人で出発する！
            </button>
          </div>
        </div>
      }
    >
      <div className={`formation qt-${q.type}`}>
        <div className="formation-party">
          {Array.from({ length: q.maxParty }, (_, i) => {
            const m = members[i];
            return (
              <div key={i} className={`f-slot ${m ? 'filled' : ''}`}>
                {m ? <CharSprite look={lookOf(m, s.inventory)} pose="idle" scale={3} /> : <span className="f-empty">?</span>}
              </div>
            );
          })}
        </div>
        <div className="formation-vs">VS</div>
        <div className="formation-enemy"><QuestEmblem quest={q} scale={q.type === 'escort' ? 2 : 3} /></div>
      </div>

      <div className={`chance-panel ${gaugeClass}`}>
        <div className="cp-main">
          <span className="muted small">成功率</span>
          <b className="cp-num" data-testid="success-rate">{pct(chance.success)}</b>
        </div>
        <div className="cp-gauge"><i style={{ width: pct(chance.success) }} /><i className="great" style={{ width: pct(chance.great) }} /></div>
        <div className="cp-sub small">
          <span>大成功 <b className="text-gold">{pct(chance.great)}</b></span>
          <span>戦力 <b>{chance.score}</b> / 必要 {q.requirement}</span>
        </div>
      </div>

      <div className="panel small">
        <div>{def.name}・<Tier n={q.tier} />・所要 <b>{fmtDuration(q.durationSec * 1000)}</b></div>
        <div className="mt-s">推奨: <b>{STAT_LABEL[def.primary]}</b>＞{STAT_LABEL[def.secondary]}・得意職: {Object.keys(def.jobBonus).map((j) => JOBS[j as keyof typeof JOBS].name).join('・')}</div>
        <div className="notice-reward mt-s">
          <Gold value={q.rewardGold} />
          <span className="exp-tag">EXP {q.rewardExp}</span>
          <span className="exp-tag">名声 {q.rewardFame}</span>
          <span className="exp-tag">装備 {pct(q.dropChance)}</span>
        </div>
      </div>

      <div className="muted small">メンバーを選択 ({picked.length}/{q.maxParty})</div>
      <div className="list">
        {candidates.map((a) => {
          const disabled = a.status !== 'idle' || a.fatigue > BALANCE.maxFatigueToDispatch;
          const on = picked.includes(a.id);
          return (
            <button key={a.id} className={`panel member-row ${on ? 'on' : ''}`} disabled={disabled} onClick={() => toggle(a)} data-testid="member">
              <Portrait adv={a} inventory={s.inventory} size={44} />
              <div className="grow">
                <div className="title ellipsis">{a.name} <span className="lv small">Lv.{a.level}</span></div>
                <div className="muted small">
                  {JOBS[a.job].name}・貢献 <b className="text-gold">{Math.round(memberScore(a, q, s.inventory, Math.max(2, picked.length)))}</b>
                  {a.status === 'questing' && '・遠征中'}
                  {a.status === 'injured' && '・負傷中'}
                  {a.status === 'idle' && a.fatigue > BALANCE.maxFatigueToDispatch && '・疲労困憊'}
                </div>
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
