import { useState } from 'react';
import { Bar, Empty, Gold, Sheet, Stars, fmtDuration } from '../components/common';
import { AdvSprite, ItemIcon, Portrait } from '../components/Pixel';
import { adventurerRank, baseStatsAt, effectiveStats, expToNext, hireCost } from '../game/adventurer';
import { BALANCE, JOBS, MAX_LEVEL, SLOTS, SLOT_LABEL, STAT_KEYS, STAT_LABEL, TRAITS } from '../game/data';
import { equipItem, itemScore, unequipItem } from '../game/equipment';
import { facilityEffects } from '../game/facility';
import { ctx, dismiss, hire, rerollRecruits } from '../game/game';
import type { Adventurer, Slot } from '../game/types';
import { store, useGame, useNow } from '../store';
import { ItemLine } from './Warehouse';

export const STATUS_LABEL = { idle: '待機中', questing: '遠征中', injured: '負傷中' } as const;
const STAT_COLOR = { power: '#e0604a', explore: '#5ab0e0', vitality: '#6fcf6a', luck: '#f0c040' } as const;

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
          {s.adventurers.map((a) => <AdventurerCard key={a.id} adv={a} onClick={() => setOpenId(a.id)} />)}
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
    <button className={`panel adv-card st-${a.status}`} onClick={onClick} data-testid="adventurer">
      <Portrait adv={a} inventory={s.inventory} size={56} />
      <div className="grow">
        <div className="row tight">
          <span className="title ellipsis">{a.name}</span>
          <span className="rank-chip">{adventurerRank(a)}</span>
        </div>
        <div className="small muted">{JOBS[a.job].name} <span className="lv">Lv.{a.level}</span> <Stars n={a.talent} /></div>
        <div className="stat-mini">
          {STAT_KEYS.map((k) => (
            <span key={k}><i style={{ background: STAT_COLOR[k] }} />{st[k]}</span>
          ))}
        </div>
      </div>
      <div className="right">
        <div className={`status s-${a.status}`}>
          {STATUS_LABEL[a.status]}
          {a.status === 'injured' && a.injuredUntil ? <><br />{fmtDuration(a.injuredUntil - now)}</> : null}
        </div>
        <div className="fatigue-mini" title="疲労">
          <Bar value={a.fatigue} max={100} kind="fatigue" />
        </div>
      </div>
    </button>
  );
}

export function AdventurerSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const s = useGame();
  const [slotPick, setSlotPick] = useState<Slot | null>(null);
  const [confirmDismiss, setConfirmDismiss] = useState(false);
  const a = s.adventurers.find((x) => x.id === id);
  if (!a) return null;
  const base = baseStatsAt(a);
  const eff = effectiveStats(a, s.inventory);
  const need = expToNext(a.level);
  const locked = a.status === 'questing';
  const maxStat = Math.max(60, ...STAT_KEYS.map((k) => eff[k]));

  if (slotPick) {
    const items = s.inventory
      .filter((i) => i.slot === slotPick && i.id !== a.equipment[slotPick])
      .sort((x, y) => itemScore(y, a.job) - itemScore(x, a.job));
    const current = s.inventory.find((i) => i.id === a.equipment[slotPick]);
    return (
      <Sheet title={`${SLOT_LABEL[slotPick]}を選択`} onClose={() => setSlotPick(null)}>
        {current && (
          <>
            <div className="muted small">装備中</div>
            <div className="panel"><ItemLine item={current} job={a.job} /></div>
            <button className="btn btn-block" onClick={() => { store.apply(unequipItem(s, a.id, slotPick)); setSlotPick(null); }}>外す</button>
          </>
        )}
        {items.length === 0 ? <Empty>装備できるアイテムがありません</Empty> : (
          <div className="list">
            {items.map((it) => {
              const owner = it.equippedBy ? s.adventurers.find((x) => x.id === it.equippedBy) : undefined;
              const diff = itemScore(it, a.job) - (current ? itemScore(current, a.job) : 0);
              return (
                <button key={it.id} className={`panel item-pick r-edge-${it.rarity}`} data-testid="equip-option" onClick={() => { if (store.apply(equipItem(s, a.id, it.id), `${it.name}を装備した`)) setSlotPick(null); }}>
                  <ItemLine item={it} job={a.job} />
                  <div className="row small">
                    <span className={diff >= 0 ? 'text-green' : 'text-red'}>総合 {diff >= 0 ? '▲' : '▼'}{Math.abs(diff)}</span>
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
    <Sheet title={a.name} onClose={onClose}>
      <div className={`hero-stage j-${a.job}`}>
        <div className="hero-rank"><span>{adventurerRank(a)}</span></div>
        <div className="hero-sprite"><AdvSprite adv={a} inventory={s.inventory} scale={5} pose={a.status === 'injured' ? 'rest' : 'idle'} /></div>
        <div className="hero-plate">
          <div className="hero-job">{JOBS[a.job].name}</div>
          <div className="hero-lv">Lv.<b>{a.level}</b>{a.level >= MAX_LEVEL ? ' MAX' : ''}</div>
        </div>
        <div className={`hero-status s-${a.status}`}>{STATUS_LABEL[a.status]}</div>
      </div>

      <div className="panel">
        <div className="row small">
          <span className="muted">才能</span> <Stars n={a.talent} />
          <span className="grow" />
          <span className="muted">成長率</span> <b>×{a.growth.toFixed(2)}</b>
        </div>
        <div className="gauge-row"><span className="gl">EXP</span><Bar value={a.exp} max={need} kind="exp" /><span className="num small">{a.exp}/{need}</span></div>
        <div className="gauge-row"><span className="gl">疲労</span><Bar value={a.fatigue} max={100} kind="fatigue" /><span className="num small">{Math.round(a.fatigue)}</span></div>
        <div className="muted small">{JOBS[a.job].desc}</div>
      </div>

      <div className="panel">
        {STAT_KEYS.map((k) => (
          <div key={k} className="stat-bar">
            <span className="sl">{STAT_LABEL[k]}</span>
            <div className="sb"><i style={{ width: `${(base[k] / maxStat) * 100}%`, background: STAT_COLOR[k] }} /><i className="bonus" style={{ width: `${((eff[k] - base[k]) / maxStat) * 100}%`, background: STAT_COLOR[k] }} /></div>
            <b className="num">{eff[k]}</b>
            <span className="muted tiny sbx">{eff[k] > base[k] ? `+${eff[k] - base[k]}` : ''}</span>
          </div>
        ))}
      </div>

      <div className="panel">
        <div className="panel-title">装備{locked && '（遠征中は変更不可）'}</div>
        <div className="equip-grid">
          {SLOTS.map((slot) => {
            const it = s.inventory.find((i) => i.id === a.equipment[slot]);
            return (
              <button key={slot} className={`equip-slot ${it ? `es-${it.rarity}` : ''}`} disabled={locked} onClick={() => setSlotPick(slot)} data-testid={`slot-${slot}`}>
                <div className="es-icon">{it ? <ItemIcon baseId={it.baseId} rarity={it.rarity} scale={3} /> : <span className="muted">—</span>}</div>
                <div className="tiny muted">{SLOT_LABEL[slot]}</div>
                <div className={`es-name ${it ? `r-text-${it.rarity}` : 'muted'}`}>{it ? `${it.name}${it.enhance ? ` +${it.enhance}` : ''}` : '未装備'}</div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="panel">
        <div className="panel-title">個体特性</div>
        {a.traits.length === 0 ? <div className="muted small">なし</div> : a.traits.map((t) => (
          <div key={t} className="trait"><b>{TRAITS[t].name}</b><span className="muted small">{TRAITS[t].desc}</span></div>
        ))}
        <div className="muted tiny mt-s">依頼達成数 {a.questsDone}</div>
      </div>

      {!confirmDismiss ? (
        <button className="btn btn-danger btn-block" disabled={locked} onClick={() => setConfirmDismiss(true)}>解雇する</button>
      ) : (
        <div className="panel danger-box">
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
      <div className="tavern-head panel">
        <div className="grow">
          <div className="title">酒場の求職者たち</div>
          <div className="muted small">次の入れ替えまで {fmtDuration(s.recruitsRefreshAt - now)}{full && '・雇用上限です（本部を強化）'}</div>
        </div>
        <button className="btn btn-sm" onClick={() => store.apply(rerollRecruits(s, ctx()), '新しい冒険者がやってきた')}>入替 <Gold value={BALANCE.recruitRerollCost} /></button>
      </div>
      {s.recruits.length === 0 ? <Empty>候補者はいません</Empty> : (
        <div className="recruit-grid">
          {s.recruits.map((r) => {
            const cost = hireCost(r);
            const st = baseStatsAt(r);
            return (
              <div key={r.id} className={`panel recruit j-${r.job}`} data-testid="recruit">
                <div className="recruit-top">
                  <div className="recruit-sprite"><AdvSprite adv={r} inventory={[]} scale={3} /></div>
                  <div className="grow">
                    <div className="title">{r.name}</div>
                    <div className="small">{JOBS[r.job].name}・<Stars n={r.talent} /></div>
                    <div className="tiny muted">成長 ×{r.growth.toFixed(2)}・ランク {adventurerRank(r)}</div>
                  </div>
                </div>
                <div className="stat-mini">
                  {STAT_KEYS.map((k) => <span key={k}><i style={{ background: STAT_COLOR[k] }} />{STAT_LABEL[k].slice(0, 2)} {st[k]}</span>)}
                </div>
                <div className="traits-inline">
                  {r.traits.map((t) => <span key={t} className="chip" title={TRAITS[t].desc}>{TRAITS[t].name}<small>：{TRAITS[t].desc}</small></span>)}
                </div>
                <button className="btn btn-gold btn-block" disabled={full || s.gold < cost} onClick={() => store.apply(hire(s, r.id, ctx()), `${r.name}がギルドに加わった！`)} data-testid="hire">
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
