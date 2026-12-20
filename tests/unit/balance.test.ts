import { describe, expect, it } from 'vitest';
import { hireCost } from '../../src/game/adventurer';
import { FACILITY_IDS } from '../../src/game/data';
import { equipItem, itemScore, sellItems } from '../../src/game/equipment';
import { facilityEffects, guildRank, upgradeCost, upgradeFacility } from '../../src/game/facility';
import { claimAll, dispatch, hire, newGame, tick, topUp } from '../../src/game/game';
import { calcChance } from '../../src/game/quest';
import { mulberry32 } from '../../src/game/rng';
import type { GameState } from '../../src/game/types';

/** 簡易AIで一定時間プレイし、進行速度と破綻がないことを確認する */
function simulate(minutes: number, seed: number) {
  const rng = mulberry32(seed);
  let now = 0;
  let s: GameState = newGame({ now, rng });
  const c = () => ({ now, rng });
  for (let t = 0; t < minutes * 12; t++) {
    now += 5000;
    s = tick(s, c());
    s = claimAll(s, c()).state;
    // 装備最適化
    for (const adv of s.adventurers) {
      if (adv.status === 'questing') continue;
      for (const slot of ['weapon', 'armor', 'accessory'] as const) {
        const cur = s.inventory.find((i) => i.id === adv.equipment[slot]);
        const best = s.inventory
          .filter((i) => i.slot === slot && !i.equippedBy)
          .sort((a, b) => itemScore(b, adv.job) - itemScore(a, adv.job))[0];
        if (best && (!cur || itemScore(best, adv.job) > itemScore(cur, adv.job))) {
          s = equipItem(s, adv.id, best.id).state;
        }
      }
    }
    // 不要装備の売却
    const junk = s.inventory.filter((i) => !i.equippedBy).sort((a, b) => itemScore(a) - itemScore(b)).slice(0, Math.max(0, s.inventory.length - 25));
    if (junk.length) s = sellItems(s, junk.map((i) => i.id)).state;
    // 派遣 (高ティアから、成功率65%以上になる最小編成)
    for (const q of [...s.board].sort((a, b) => b.tier - a.tier)) {
      const idle = s.adventurers.filter((a) => a.status === 'idle' && a.fatigue <= 60);
      const party: typeof idle = [];
      const pool = [...idle];
      while (party.length < q.maxParty && pool.length) {
        pool.sort((a, b) => calcChance([...party, b], q, s.inventory).success - calcChance([...party, a], q, s.inventory).success);
        party.push(pool.shift()!);
        if (calcChance(party, q, s.inventory).success >= 0.8) break;
      }
      if (party.length && calcChance(party, q, s.inventory).success >= 0.65) {
        const r = dispatch(s, q.id, party.map((p) => p.id), c());
        if (r.ok) s = r.state;
      }
    }
    // 雇用
    const cheapest = [...s.recruits].sort((a, b) => hireCost(a) - hireCost(b))[0];
    if (cheapest && s.adventurers.length < facilityEffects.maxRoster(s.facilities.hq) && s.gold > hireCost(cheapest) + 300) {
      s = hire(s, cheapest.id, c()).state;
    }
    // 施設強化 (一番安いもの)
    const fid = [...FACILITY_IDS].sort((a, b) => upgradeCost(a, s.facilities[a]) - upgradeCost(b, s.facilities[b]))
      .find((id) => upgradeFacility(s, id).ok);
    if (fid) s = topUp(upgradeFacility(s, fid).state, c());
    expect(s.gold).toBeGreaterThanOrEqual(0);
  }
  return s;
}

describe('ゲームバランス (自動プレイ)', () => {
  it('30分のプレイでギルドが成長し、資金が破綻しない', () => {
    for (const seed of [1, 2, 3]) {
      const s = simulate(30, seed);
      const lv = Object.values(s.facilities).reduce((a, b) => a + b, 0);
      const maxAdvLv = Math.max(...s.adventurers.map((a) => a.level));
      // 進行の目安をログ出力
      console.log(`[seed ${seed}] 30分: rank=${guildRank(s.fame)} fame=${s.fame} gold=${s.gold} adv=${s.adventurers.length} maxLv=${maxAdvLv} facilityLv=${lv} items=${s.stats.itemsFound} quests=${s.stats.questsCompleted}`);
      expect(s.stats.questsCompleted).toBeGreaterThan(20);
      expect(guildRank(s.fame)).not.toBe('F');
      expect(maxAdvLv).toBeGreaterThan(3);
    }
  });

  it('2時間のプレイで中盤ランクに到達する', () => {
    const s = simulate(120, 7);
    const maxAdvLv = Math.max(...s.adventurers.map((a) => a.level));
    console.log(`[seed 7] 120分: rank=${guildRank(s.fame)} fame=${s.fame} gold=${s.gold} adv=${s.adventurers.length} maxLv=${maxAdvLv} facilities=${JSON.stringify(s.facilities)} quests=${s.stats.questsCompleted}`);
    expect(['C', 'B', 'A', 'S', 'D']).toContain(guildRank(s.fame));
  });
});
