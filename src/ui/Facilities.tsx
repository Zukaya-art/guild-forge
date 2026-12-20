import { Gold, SectionTitle } from '../components/common';
import { FacilityIcon } from '../components/Icons';
import { FACILITIES, FACILITY_IDS, GUILD_RANK_THRESHOLDS, RANKS } from '../game/data';
import { describeFacility, facilityLevelCap, guildRank, upgradeCost, upgradeFacility } from '../game/facility';
import { ctx, topUp } from '../game/game';
import type { FacilityId } from '../game/types';
import { store, useGame } from '../store';

export function Facilities() {
  const s = useGame();
  const rank = guildRank(s.fame);

  const upgrade = (id: FacilityId) => {
    const res = upgradeFacility(s, id);
    if (res.ok) {
      store.set(topUp(res.state, ctx()));
      store.toast(`${FACILITIES[id].name}を Lv.${res.state.facilities[id]} に強化しました`, 'success');
    } else {
      store.toast(res.error, 'error');
    }
  };

  const nextRankIdx = RANKS.indexOf(rank) + 1;

  return (
    <div className="page">
      <SectionTitle>ギルド施設</SectionTitle>
      <div className="muted small mb">
        ギルドランク{rank}：施設Lv上限 {facilityLevelCap('hq', s.fame)}
        {nextRankIdx < RANKS.length && `（名声${GUILD_RANK_THRESHOLDS[nextRankIdx]}でランク${RANKS[nextRankIdx]}・上限 ${facilityLevelCap('hq', GUILD_RANK_THRESHOLDS[nextRankIdx])}）`}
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
            <div key={id} className="card facility" data-testid={`facility-${id}`}>
              <div className="row">
                <div className="fac-icon"><FacilityIcon id={id} size={26} /></div>
                <div className="grow">
                  <div className="title">{def.name} <span className="lv">Lv.{lv}</span></div>
                  <div className="muted small">{def.desc}</div>
                </div>
              </div>
              <div className="fac-effect small">
                <div><span className="muted">現在</span> {describeFacility(id, lv)}</div>
                {!maxed && <div><span className="text-gold">次Lv</span> {describeFacility(id, lv + 1)}</div>}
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
