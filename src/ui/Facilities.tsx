import { useState } from 'react';
import { Gold } from '../components/common';
import { FacilityIcon } from '../components/Icons';
import { FACILITIES, FACILITY_IDS, GUILD_RANK_THRESHOLDS, RANKS } from '../game/data';
import { describeFacility, facilityLevelCap, guildRank, upgradeCost, upgradeFacility } from '../game/facility';
import { ctx, topUp } from '../game/game';
import type { FacilityId } from '../game/types';
import { store, useGame } from '../store';
import { Confetti } from './ResultCinematic';

const HALL_EFFECT: Record<FacilityId, string> = {
  hq: 'ホールの旗が増える',
  tavern: '酒棚とテーブルが増える',
  training: 'Lv2で訓練人形が置かれる',
  smithy: 'Lv2で金床が置かれる',
  barracks: '休憩用の寝具が増える',
  board: '掲示板の貼り紙が増える',
};

export function Facilities() {
  const s = useGame();
  const rank = guildRank(s.fame);
  const [flash, setFlash] = useState<FacilityId | null>(null);

  const upgrade = (id: FacilityId) => {
    const res = upgradeFacility(s, id);
    if (res.ok) {
      store.set(topUp(res.state, ctx()));
      store.toast(`${FACILITIES[id].name}が Lv.${res.state.facilities[id]} になった！`, 'success');
      setFlash(id);
      window.setTimeout(() => setFlash((f) => (f === id ? null : f)), 1600);
    } else {
      store.toast(res.error, 'error');
    }
  };

  const nextRankIdx = RANKS.indexOf(rank) + 1;

  return (
    <div className="page">
      <div className="board-head panel">
        <div className="grow">
          <div className="title">ギルド施設</div>
          <div className="muted small">
            ランク{rank}：施設Lv上限 {facilityLevelCap('hq', s.fame)}
            {nextRankIdx < RANKS.length && `（名声${GUILD_RANK_THRESHOLDS[nextRankIdx]}でランク${RANKS[nextRankIdx]}）`}
          </div>
        </div>
      </div>
      <div className="list">
        {FACILITY_IDS.map((id) => {
          const def = FACILITIES[id];
          const lv = s.facilities[id];
          const cap = facilityLevelCap(id, s.fame);
          const maxed = lv >= def.maxLevel;
          const capped = lv >= cap;
          const cost = upgradeCost(id, lv);
          return (
            <div key={id} className={`panel facility ${flash === id ? 'just-upgraded' : ''}`} data-testid={`facility-${id}`}>
              {flash === id && <Confetti n={20} gold />}
              <div className="row">
                <div className="fac-icon"><FacilityIcon id={id} size={28} /></div>
                <div className="grow">
                  <div className="title">{def.name} <span className="lv">Lv.{lv}</span></div>
                  <div className="pips">{Array.from({ length: def.maxLevel }, (_, i) => <i key={i} className={i < lv ? 'on' : i < cap ? 'open' : ''} />)}</div>
                </div>
              </div>
              <div className="fac-effect small">
                <div><span className="muted">現在</span> {describeFacility(id, lv)}</div>
                {!maxed && <div><span className="text-gold">次Lv</span> {describeFacility(id, lv + 1)}</div>}
                <div className="muted tiny">ホール: {HALL_EFFECT[id]}</div>
              </div>
              <button className="btn btn-gold btn-block" disabled={maxed || capped || s.gold < cost} onClick={() => upgrade(id)} data-testid={`upgrade-${id}`}>
                {maxed ? '最大レベル' : capped ? 'ギルドランク不足' : <>強化する <Gold value={cost} /></>}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
