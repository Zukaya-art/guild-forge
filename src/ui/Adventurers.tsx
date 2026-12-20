import { useState } from 'react';
import { Bar, Empty, Gold, SectionTitle, Sheet, Stars, fmtDuration } from '../components/common';
import { JobIcon, SlotIcon } from '../components/Icons';
import { adventurerRank, baseStatsAt, effectiveStats, expToNext, hireCost } from '../game/adventurer';
import { BALANCE, JOBS, MAX_LEVEL, SLOTS, SLOT_LABEL, STAT_KEYS, STAT_LABEL, TRAITS } from '../game/data';
import { equipItem, itemScore, unequipItem } from '../game/equipment';
import { facilityEffects } from '../game/facility';
import { ctx, dismiss, hire, rerollRecruits } from '../game/game';
import type { Adventurer, Slot } from '../game/types';
import { store, useGame, useNow } from '../store';
import { ItemLine } from './Warehouse';

export const STATUS_LABEL = { idle: '待機中', questing: '派遣中', injured: '負傷中' } as const;

export function Adventurers() {
  const s = useGame();
  const [tab, setTab] = useState<'roster' | 'tavern'>('roster');
  const [openId, setOpenId] = useState<string | null>(null);
  const max = facilityEffects.maxRoster(s.facilities.hq);

  return (
    <div className="page">
      <div className="seg">
        <button className={tab === 'roster' ? 'on' : ''} onClick={() => setTab('roster')}>所属冒険者 {s.adventurers.length}/{max}</button>
        <button className={tab === 'tavern' ? 'on' : ''} onClick={() => setTab('tavern')} data-testid="tab-tavern">酒場で雇用</button>
      </div>
      {tab === 'roster' ? (
        <div className="list">
          {s.adventurers.map((a) => (
            <AdventurerCard key={a.id} adv={a} onClick={() => setOpenId(a.id)} />
          ))}
        </div>
      ) : (
        <Tavern />
      )}
      {openId && <AdventurerSheet id={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function AdventurerCard({ adv: a, onClick }: { adv: Adventurer; onClick: () => void }) {
  const s = useGame();
  const now = useNow();
  const st = effectiveStats(a, s.inventory);
  return (
    <button className="card adv-card" onClick={onClick} data-testid="adventurer">
      <div className="row">
        <div className={`job-badge j-${a.job}`}><JobIcon job={a.job} size={20} /></div>
        <div className="grow">
          <div className="title">{a.name}</div>
          <div className="muted small">{JOBS[a.job].name}・Lv.{a.level}・<Stars n={a.talent} /></div>
        </div>
        <div className="right">
          <div className="rank-badge">{adventurerRank(a)}</div>
          <div className={`status s-${a.status}`}>
            {STATUS_LABEL[a.status]}
            {a.status === 'injured' && a.injuredUntil ? ` ${fmtDuration(a.injuredUntil - now)}` : ''}
          </div>
        </div>
      </div>
      <div className="stat-mini">
        {STAT_KEYS.map((k) => (
          <span key={k}><span className="muted">{STAT_LABEL[k]}</span> {st[k]}</span>
        ))}
      </div>
      <div className="row small">
        <span className="muted">疲労</span>
        <Bar value={a.fatigue} max={100} kind="fatigue" />
        <span className="mono">{Math.round(a.fatigue)}</span>
      </div>
    </button>
  );
}

function AdventurerSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const s = useGame();
  const [slotPick, setSlotPick] = useState<Slot | null>(null);
  const [confirmDismiss, setConfirmDismiss] = useState(false);
  const a = s.adventurers.find((x) => x.id === id);
  if (!a) return null;
  const base = baseStatsAt(a);
  const eff = effectiveStats(a, s.inventory);
  const need = expToNext(a.level);
  const locked = a.status === 'questing';

  if (slotPick) {
    const items = s.inventory
      .filter((i) => i.slot === slotPick && i.id !== a.equipment[slotPick])
      .sort((x, y) => itemScore(y, a.job) - itemScore(x, a.job));
    const current = s.inventory.find((i) => i.id === a.equipment[slotPick]);
    return (
      <Sheet title={`${SLOT_LABEL[slotPick]}を選択`} onClose={() => setSlotPick(null)}>
        {current && (
          <>
            <div className="muted small mb">装備中</div>
            <div className="card"><ItemLine item={current} job={a.job} /></div>
            <button className="btn btn-block mb" onClick={() => { store.apply(unequipItem(s, a.id, slotPick)); setSlotPick(null); }}>外す</button>
          </>
        )}
        {items.length === 0 ? <Empty>装備できるアイテムがありません</Empty> : (
          <div className="list">
            {items.map((it) => {
              const owner = it.equippedBy ? s.adventurers.find((x) => x.id === it.equippedBy) : undefined;
              const diff = itemScore(it, a.job) - (current ? itemScore(current, a.job) : 0);
              return (
                <button key={it.id} className="card" data-testid="equip-option" onClick={() => {
                  if (store.apply(equipItem(s, a.id, it.id))) setSlotPick(null);
                }}>
                  <ItemLine item={it} job={a.job} />
                  <div className="row small">
                    <span className={diff >= 0 ? 'text-green' : 'text-red'}>総合 {diff >= 0 ? '+' : ''}{diff}</span>
                    {owner && <span className="muted">（{owner.name}が装備中）</span>}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </Sheet>
    );
  }

  return (
    <Sheet title={<span className="row"><span className={`job-badge sm j-${a.job}`}><JobIcon job={a.job} size={16} /></span>{a.name}</span>} onClose={onClose}>
      <div className="card">
        <div className="row">
          <div className="rank-badge big">{adventurerRank(a)}</div>
          <div className="grow">
            <div>{JOBS[a.job].name}・Lv.{a.level}{a.level >= MAX_LEVEL ? ' (MAX)' : ''}</div>
            <div className="muted small">才能 <Stars n={a.talent} />・成長率 ×{a.growth.toFixed(2)}</div>
          </div>
          <div className={`status s-${a.status}`}>{STATUS_LABEL[a.status]}</div>
        </div>
        <div className="row small mt-s">
          <span className="muted">EXP</span>
          <Bar value={a.exp} max={need} kind="exp" />
          <span className="mono">{a.exp}/{need}</span>
        </div>
        <div className="row small">
          <span className="muted">疲労</span>
          <Bar value={a.fatigue} max={100} kind="fatigue" />
          <span className="mono">{Math.round(a.fatigue)}</span>
        </div>
        <div className="muted small mt-s">{JOBS[a.job].desc}</div>
      </div>

      <div className="card">
        <table className="stat-table">
          <tbody>
            {STAT_KEYS.map((k) => (
              <tr key={k}>
                <th>{STAT_LABEL[k]}</th>
                <td className="mono">{eff[k]}</td>
                <td className="muted small">{eff[k] > base[k] ? `(素${base[k]} +${eff[k] - base[k]})` : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card">
        <div className="muted small mb">個体特性</div>
        {a.traits.length === 0 ? <div className="muted small">なし</div> : a.traits.map((t) => (
          <div key={t} className="trait"><b>{TRAITS[t].name}</b><span className="muted small">{TRAITS[t].desc}</span></div>
        ))}
      </div>

      <div className="card">
        <div className="muted small mb">装備{locked && '（派遣中は変更不可）'}</div>
        {SLOTS.map((slot) => {
          const it = s.inventory.find((i) => i.id === a.equipment[slot]);
          return (
            <button key={slot} className="slot-row" disabled={locked} onClick={() => setSlotPick(slot)} data-testid={`slot-${slot}`}>
              <SlotIcon slot={slot} size={18} />
              <span className="muted small slot-label">{SLOT_LABEL[slot]}</span>
              {it ? <span className={`grow r-text-${it.rarity}`}>{it.name}{it.enhance ? ` +${it.enhance}` : ''}</span> : <span className="grow muted">— 未装備 —</span>}
              <span className="muted">›</span>
            </button>
          );
        })}
      </div>

      <div className="muted small center">依頼達成数 {a.questsDone}</div>
      {!confirmDismiss ? (
        <button className="btn btn-danger btn-block mt" disabled={locked} onClick={() => setConfirmDismiss(true)}>解雇する</button>
      ) : (
        <div className="card danger-box">
          <div>本当に{a.name}を解雇しますか？装備は倉庫に戻ります。</div>
          <div className="row gap mt-s">
            <button className="btn grow" onClick={() => setConfirmDismiss(false)}>やめる</button>
            <button className="btn btn-danger grow" onClick={() => { if (store.apply(dismiss(s, a.id), '解雇しました')) onClose(); }}>解雇</button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

function Tavern() {
  const s = useGame();
  const now = useNow();
  const max = facilityEffects.maxRoster(s.facilities.hq);
  const full = s.adventurers.length >= max;
  return (
    <>
      <SectionTitle right={<button className="btn btn-sm" onClick={() => store.apply(rerollRecruits(s, ctx()), '新しい候補が来ました')}>入替 <Gold value={BALANCE.recruitRerollCost} /></button>}>
        雇用候補
      </SectionTitle>
      <div className="muted small mb">次の入れ替えまで {fmtDuration(s.recruitsRefreshAt - now)}{full && '・雇用上限に達しています（ギルド本部を強化）'}</div>
      {s.recruits.length === 0 ? <Empty>候補者はいません</Empty> : (
        <div className="list">
          {s.recruits.map((r) => {
            const cost = hireCost(r);
            const st = baseStatsAt(r);
            return (
              <div key={r.id} className="card" data-testid="recruit">
                <div className="row">
                  <div className={`job-badge j-${r.job}`}><JobIcon job={r.job} size={20} /></div>
                  <div className="grow">
                    <div className="title">{r.name}</div>
                    <div className="muted small">{JOBS[r.job].name}・<Stars n={r.talent} />・成長 ×{r.growth.toFixed(2)}</div>
                  </div>
                  <div className="rank-badge">{adventurerRank(r)}</div>
                </div>
                <div className="stat-mini">
                  {STAT_KEYS.map((k) => <span key={k}><span className="muted">{STAT_LABEL[k]}</span> {st[k]}</span>)}
                </div>
                <div className="traits-inline">
                  {r.traits.map((t) => <span key={t} className="chip" title={TRAITS[t].desc}>{TRAITS[t].name}<small>：{TRAITS[t].desc}</small></span>)}
                </div>
                <button className="btn btn-gold btn-block mt-s" disabled={full || s.gold < cost} onClick={() => store.apply(hire(s, r.id, ctx()), `${r.name}を雇用しました`)} data-testid="hire">
                  雇用する <Gold value={cost} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
