import { FACILITIES, GUILD_RANK_THRESHOLDS, RANKS, rankFromValue } from './data';
import type { FacilityId, Facilities, GameState, Rank } from './types';

export const facilityEffects = {
  maxRoster: (lv: number) => Math.floor(5 + (lv - 1) * 1.5),
  recruitCount: (lv: number) => Math.min(8, 2 + lv),
  /** 酒場: 高才能の出現重み倍率 (才能が1上がるごとに乗算) */
  recruitQuality: (lv: number) => 1 + 0.18 * (lv - 1),
  expMult: (lv: number) => 1 + 0.15 * (lv - 1),
  maxEnhance: (lv: number) => 1 + lv * 2,
  sellMult: (lv: number) => 1 + 0.08 * (lv - 1),
  fatigueRecoveryMult: (lv: number) => 1 + 0.25 * (lv - 1),
  injuryMult: (lv: number) => Math.max(0.3, 1 - 0.07 * (lv - 1)),
  maxTier: (lv: number) => Math.min(10, lv + 1),
  boardSlots: (lv: number) => Math.min(10, 3 + lv),
};

/** ギルドランクごとの施設レベル上限 */
const LEVEL_CAP_BY_RANK = [2, 3, 4, 5, 7, 9, 10];

export function guildRank(fame: number): Rank {
  return rankFromValue(fame, GUILD_RANK_THRESHOLDS);
}

export function guildRankIndex(fame: number): number {
  return RANKS.indexOf(guildRank(fame));
}

export function nextGuildRankFame(fame: number): number | null {
  const idx = guildRankIndex(fame);
  return idx + 1 < GUILD_RANK_THRESHOLDS.length ? GUILD_RANK_THRESHOLDS[idx + 1] : null;
}

export function facilityLevelCap(id: FacilityId, fame: number): number {
  return Math.min(FACILITIES[id].maxLevel, LEVEL_CAP_BY_RANK[guildRankIndex(fame)]);
}

export function upgradeCost(id: FacilityId, currentLevel: number): number {
  const def = FACILITIES[id];
  return Math.round((def.baseCost * Math.pow(def.costGrowth, currentLevel - 1)) / 10) * 10;
}

export function initialFacilities(): Facilities {
  return { hq: 1, tavern: 1, training: 1, smithy: 1, barracks: 1, board: 1 };
}

export function describeFacility(id: FacilityId, lv: number): string {
  const e = facilityEffects;
  switch (id) {
    case 'hq': return `雇用上限 ${e.maxRoster(lv)}人`;
    case 'tavern': return `雇用候補 ${e.recruitCount(lv)}人 / 高才能率 ×${e.recruitQuality(lv).toFixed(2)}`;
    case 'training': return `獲得経験値 ×${e.expMult(lv).toFixed(2)}`;
    case 'smithy': return `強化上限 +${e.maxEnhance(lv)} / 売却額 ×${e.sellMult(lv).toFixed(2)}`;
    case 'barracks': return `疲労回復 ×${e.fatigueRecoveryMult(lv).toFixed(2)} / 負傷期間 ×${e.injuryMult(lv).toFixed(2)}`;
    case 'board': return `最大難度 ★${e.maxTier(lv)} / 掲示数 ${e.boardSlots(lv)}件`;
  }
}

export function upgradeFacility(state: GameState, id: FacilityId):
  { ok: true; state: GameState } | { ok: false; state: GameState; error: string } {
  const lv = state.facilities[id];
  if (lv >= facilityLevelCap(id, state.fame)) {
    return { ok: false, state, error: lv >= FACILITIES[id].maxLevel ? '最大レベルです' : 'ギルドランクを上げると強化できます' };
  }
  const cost = upgradeCost(id, lv);
  if (state.gold < cost) return { ok: false, state, error: 'ゴールドが足りません' };
  const next: GameState = {
    ...state,
    gold: state.gold - cost,
    facilities: { ...state.facilities, [id]: lv + 1 },
  };
  return { ok: true, state: next };
}
