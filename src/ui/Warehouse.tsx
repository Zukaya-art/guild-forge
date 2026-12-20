import { useState } from 'react';
import { Empty, Gold, RarityTag, Sheet } from '../components/common';
import { ItemIcon, Portrait } from '../components/Pixel';
import { JOBS, RARITIES, RARITY_ORDER, SLOTS, SLOT_LABEL, STAT_KEYS, STAT_LABEL } from '../game/data';
import { affixLabel, enhanceCost, enhanceItem, equipItem, itemEffectiveStats, itemScore, sellItems, sellPrice } from '../game/equipment';
import { facilityEffects } from '../game/facility';
import { INVENTORY_LIMIT } from '../game/game';
import type { Equipment, JobId, Rarity, Slot } from '../game/types';
import { store, useGame } from '../store';

export function ItemLine({ item, job }: { item: Equipment; job?: JobId }) {
  const st = itemEffectiveStats(item, job);
  const extra = item.affixes.filter((a) => !(STAT_KEYS as string[]).includes(a.kind));
  return (
    <div className="item-line">
      <div className="row">
        <span className={`icon-frame if-${item.rarity}`}><ItemIcon baseId={item.baseId} rarity={item.rarity} scale={2} /></span>
        <div className="grow">
          <div className={`title r-text-${item.rarity}`}>{item.name}{item.enhance > 0 && <span className="enh"> +{item.enhance}</span>}</div>
          <div className="small">
            <RarityTag rarity={item.rarity} /> <span className="muted">★{item.itemLevel}</span>
            {item.affinity && <span className={`muted aff ${job && job === item.affinity ? 'text-gold' : ''}`}> 適性:{JOBS[item.affinity].name}</span>}
          </div>
        </div>
      </div>
      <div className="stat-chips">
        {STAT_KEYS.filter((k) => st[k]).map((k) => <span key={k}>{STAT_LABEL[k]} <b>+{st[k]}</b></span>)}
      </div>
      {extra.length > 0 && <div className="affixes">{extra.map((a, i) => <span key={i} className="affix">{affixLabel(a)}</span>)}</div>}
    </div>
  );
}

type Filter = 'all' | Slot;
type Sort = 'rarity' | 'new' | 'score';

export function Warehouse() {
  const s = useGame();
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('rarity');
  const [openId, setOpenId] = useState<string | null>(null);
  const [bulk, setBulk] = useState(false);

  const items = s.inventory
    .filter((i) => filter === 'all' || i.slot === filter)
    .sort((a, b) => {
      if (sort === 'new') return b.createdAt - a.createdAt || b.id.localeCompare(a.id);
      if (sort === 'score') return itemScore(b) - itemScore(a);
      return RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity) || itemScore(b) - itemScore(a);
    });

  return (
    <div className="page">
      <div className="board-head panel">
        <div className="grow">
          <div className="title">装備倉庫</div>
          <div className="muted small">{s.inventory.length}/{INVENTORY_LIMIT} 個</div>
        </div>
        <button className="btn btn-sm" onClick={() => setBulk(true)}>一括売却</button>
      </div>
      <div className="seg">
        <button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>すべて</button>
        {SLOTS.map((sl) => <button key={sl} className={filter === sl ? 'on' : ''} onClick={() => setFilter(sl)}>{SLOT_LABEL[sl]}</button>)}
      </div>
      <div className="sort-row small">
        <span className="muted">並び順:</span>
        {(['rarity', 'score', 'new'] as Sort[]).map((k) => (
          <button key={k} className={`link ${sort === k ? 'on' : ''}`} onClick={() => setSort(k)}>{{ rarity: 'レア度', score: '性能', new: '新着' }[k]}</button>
        ))}
      </div>
      {items.length === 0 ? <Empty>装備がありません。依頼を成功させると入手できます。</Empty> : (
        <div className="item-grid">
          {items.map((it) => {
            const owner = it.equippedBy ? s.adventurers.find((a) => a.id === it.equippedBy) : undefined;
            return (
              <button key={it.id} className={`item-tile it-${it.rarity}`} onClick={() => setOpenId(it.id)} data-testid="item" aria-label={it.name}>
                <span className="tile-icon"><ItemIcon baseId={it.baseId} rarity={it.rarity} scale={3} /></span>
                {it.enhance > 0 && <span className="tile-enh">+{it.enhance}</span>}
                <span className="tile-lv">★{it.itemLevel}</span>
                <span className={`tile-name r-text-${it.rarity}`}>{it.name}</span>
                {owner && <span className="tile-eq">装備中</span>}
              </button>
            );
          })}
        </div>
      )}
      {openId && <ItemSheet id={openId} onClose={() => setOpenId(null)} />}
      {bulk && <BulkSell onClose={() => setBulk(false)} />}
    </div>
  );
}

function ItemSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const s = useGame();
  const [pickOwner, setPickOwner] = useState(false);
  const item = s.inventory.find((i) => i.id === id);
  if (!item) return null;
  const owner = item.equippedBy ? s.adventurers.find((a) => a.id === item.equippedBy) : undefined;
  const maxEnh = facilityEffects.maxEnhance(s.facilities.smithy);
  const cost = enhanceCost(item);
  const price = sellPrice(item, s.facilities.smithy);

  if (pickOwner) {
    const cands = [...s.adventurers].sort((a, b) => itemScore(item, b.job) - itemScore(item, a.job));
    return (
      <Sheet title="誰に装備させますか？" onClose={() => setPickOwner(false)}>
        <div className="list">
          {cands.map((a) => {
            const cur = s.inventory.find((i) => i.id === a.equipment[item.slot]);
            const diff = itemScore(item, a.job) - (cur ? itemScore(cur, a.job) : 0);
            return (
              <button key={a.id} className="panel member-row" disabled={a.status === 'questing' || a.id === item.equippedBy}
                onClick={() => { if (store.apply(equipItem(s, a.id, item.id), `${a.name}に装備した`)) setPickOwner(false); }} data-testid="equip-to">
                <Portrait adv={a} inventory={s.inventory} size={44} />
                <div className="grow">
                  <div className="title ellipsis">{a.name} <span className="lv small">Lv.{a.level}</span></div>
                  <div className="muted small ellipsis">現在: {cur ? cur.name : 'なし'}{a.status === 'questing' && '・遠征中'}</div>
                </div>
                <b className={diff >= 0 ? 'text-green' : 'text-red'}>{diff >= 0 ? '▲' : '▼'}{Math.abs(diff)}</b>
              </button>
            );
          })}
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title="装備の詳細" onClose={onClose}>
      <div className={`item-showcase sc-${item.rarity}`}>
        <div className="sc-rays" />
        <div className="sc-icon" key={item.enhance}><ItemIcon baseId={item.baseId} rarity={item.rarity} scale={6} /></div>
        <div className={`sc-name r-text-${item.rarity}`}>{item.name}{item.enhance > 0 && <span className="enh"> +{item.enhance}</span>}</div>
        <div className="sc-rarity">{RARITIES[item.rarity].name}・{SLOT_LABEL[item.slot]}・★{item.itemLevel}</div>
      </div>
      <div className="panel">
        <ItemLine item={item} job={owner?.job} />
        <div className="muted small mt-s">
          {item.affinity ? `適性職業（${JOBS[item.affinity].name}）が装備すると基本性能+20%。` : '全職業向けの装備です。'}
          強化値 +{item.enhance} / 上限 +{maxEnh}
        </div>
        {owner && <div className="equipped-by small mt-s">{owner.name} が装備中</div>}
      </div>
      <div className="list">
        <button className="btn btn-gold btn-block" onClick={() => setPickOwner(true)} data-testid="equip-item">装備させる</button>
        <button className="btn btn-block" disabled={item.enhance >= maxEnh || s.gold < cost} onClick={() => store.apply(enhanceItem(s, item.id), `カーン！ +${item.enhance + 1}に強化成功！`)} data-testid="enhance">
          {item.enhance >= maxEnh ? '強化上限です（鍛冶屋Lvで上昇）' : <>鍛冶屋で強化 +{item.enhance + 1}　<Gold value={cost} /></>}
        </button>
        <button className="btn btn-danger btn-block" disabled={!!item.equippedBy}
          onClick={() => { if (store.apply(sellItems(s, [item.id]), `${price}Gで売却しました`)) onClose(); }} data-testid="sell">
          {item.equippedBy ? '装備中は売却できません' : <>売却する　<Gold value={price} /></>}
        </button>
      </div>
    </Sheet>
  );
}

function BulkSell({ onClose }: { onClose: () => void }) {
  const s = useGame();
  const [upTo, setUpTo] = useState<Rarity>('common');
  const maxIdx = RARITY_ORDER.indexOf(upTo);
  const targets = s.inventory.filter((i) => !i.equippedBy && RARITY_ORDER.indexOf(i.rarity) <= maxIdx);
  const total = targets.reduce((sum, i) => sum + sellPrice(i, s.facilities.smithy), 0);
  return (
    <Sheet title="一括売却" onClose={onClose}
      footer={<button className="btn btn-danger btn-block" disabled={!targets.length}
        onClick={() => { if (store.apply(sellItems(s, targets.map((t) => t.id)), `${targets.length}個を売却しました`)) onClose(); }} data-testid="bulk-sell">
        {targets.length}個を売却　<Gold value={total} />
      </button>}>
      <div className="muted small">装備中のアイテムは対象外です。売却するレアリティの上限を選んでください。</div>
      <div className="list">
        {RARITY_ORDER.slice(0, 3).map((r) => (
          <label key={r} className={`panel row radio ${upTo === r ? 'on' : ''}`}>
            <input type="radio" name="upto" checked={upTo === r} onChange={() => setUpTo(r)} />
            <RarityTag rarity={r} /> 以下
          </label>
        ))}
      </div>
    </Sheet>
  );
}
