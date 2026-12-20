import { describe, expect, it } from 'vitest';
import {
  adventurerRank, baseStatsAt, effectiveStats, expToNext, gainExp, generateAdventurer, hireCost, rollTalent,
} from '../../src/game/adventurer';
import { JOB_IDS, MAX_LEVEL, RANKS, TRAITS } from '../../src/game/data';
import { hire, dismiss } from '../../src/game/game';
import { mulberry32 } from '../../src/game/rng';
import { freshGame, mkCtx, T0 } from './helpers';

describe('冒険者のランダム生成', () => {
  it('必須項目がすべて妥当な範囲で生成される', () => {
    const rng = mulberry32(123);
    for (let i = 0; i < 300; i++) {
      const a = generateAdventurer(rng, { id: `a${i}`, now: T0 });
      expect(a.name).toMatch(/・/);
      expect(JOB_IDS).toContain(a.job);
      expect(a.level).toBe(1);
      expect(a.exp).toBe(0);
      expect(a.talent).toBeGreaterThanOrEqual(1);
      expect(a.talent).toBeLessThanOrEqual(5);
      expect(a.growth).toBeGreaterThan(0.5);
      expect(a.growth).toBeLessThan(2);
      for (const v of Object.values(a.baseStats)) expect(v).toBeGreaterThanOrEqual(1);
      for (const t of a.traits) expect(TRAITS[t]).toBeDefined();
      expect(new Set(a.traits).size).toBe(a.traits.length);
      expect(a.traits.includes('prodigy') && a.traits.includes('lateBloomer')).toBe(false);
      expect(RANKS).toContain(adventurerRank(a));
      expect(a.status).toBe('idle');
      expect(a.fatigue).toBe(0);
    }
  });

  it('同じシードなら同じ冒険者が生成される', () => {
    const a = generateAdventurer(mulberry32(5), { id: 'x', now: T0 });
    const b = generateAdventurer(mulberry32(5), { id: 'x', now: T0 });
    expect(a).toEqual(b);
  });

  it('4職業すべてが出現し、職業ごとに得意能力が異なる', () => {
    const rng = mulberry32(9);
    const jobs = new Set<string>();
    for (let i = 0; i < 100; i++) jobs.add(generateAdventurer(rng, { id: `a${i}`, now: T0 }).job);
    expect(jobs.size).toBe(4);
    const w = generateAdventurer(mulberry32(1), { id: 'w', now: T0, job: 'warrior', talent: 3 });
    const s = generateAdventurer(mulberry32(1), { id: 's', now: T0, job: 'scout', talent: 3 });
    expect(w.baseStats.power).toBeGreaterThan(s.baseStats.power);
    expect(s.baseStats.explore).toBeGreaterThan(w.baseStats.explore);
  });

  it('才能が低い冒険者ほど特性を多く持つ (才能だけで優劣が決まらない)', () => {
    const rng = mulberry32(77);
    const lows = Array.from({ length: 30 }, (_, i) => generateAdventurer(rng, { id: `l${i}`, now: T0, talent: 1 }));
    const highs = Array.from({ length: 30 }, (_, i) => generateAdventurer(rng, { id: `h${i}`, now: T0, talent: 5 }));
    const avg = (xs: typeof lows) => xs.reduce((s, a) => s + a.traits.length, 0) / xs.length;
    expect(avg(lows)).toBeGreaterThan(avg(highs));
  });

  it('酒場の品質が高いほど高才能が出やすい', () => {
    const count = (q: number) => {
      const rng = mulberry32(3);
      let sum = 0;
      for (let i = 0; i < 2000; i++) sum += rollTalent(rng, q);
      return sum / 2000;
    };
    expect(count(2)).toBeGreaterThan(count(1));
  });
});

describe('経験値・レベルアップ', () => {
  const base = generateAdventurer(mulberry32(1), { id: 'a', now: T0, job: 'warrior', talent: 3 });

  it('必要経験値に達するとレベルアップし、余剰は持ち越す', () => {
    const need = expToNext(1);
    const { adv, levelUps } = gainExp(base, need + 3);
    expect(levelUps).toBe(1);
    expect(adv.level).toBe(2);
    expect(adv.exp).toBe(3);
  });

  it('一度に複数レベル上がる', () => {
    const { adv, levelUps } = gainExp(base, expToNext(1) + expToNext(2) + expToNext(3));
    expect(levelUps).toBe(3);
    expect(adv.level).toBe(4);
  });

  it('最大レベルを超えない', () => {
    const { adv } = gainExp(base, 1e9);
    expect(adv.level).toBe(MAX_LEVEL);
    expect(adv.exp).toBe(0);
  });

  it('負の経験値は無視される', () => {
    const { adv } = gainExp(base, -100);
    expect(adv.exp).toBe(0);
    expect(adv.level).toBe(1);
  });

  it('レベルが上がると能力値が上がる', () => {
    const lv10 = { ...base, level: 10 };
    const s1 = baseStatsAt(base);
    const s10 = baseStatsAt(lv10);
    expect(s10.power).toBeGreaterThan(s1.power);
    expect(s10.vitality).toBeGreaterThan(s1.vitality);
  });

  it('装備で能力値が上昇する', () => {
    const state = freshGame(2);
    const adv = state.adventurers[0];
    const bare = baseStatsAt(adv);
    const eff = effectiveStats(adv, state.inventory);
    const sum = (s: typeof bare) => s.power + s.explore + s.vitality + s.luck;
    expect(sum(eff)).toBeGreaterThan(sum(bare));
  });
});

describe('雇用・資金消費', () => {
  it('雇用で資金が減り、冒険者が加入する', () => {
    const s = freshGame();
    const r = s.recruits[0];
    const cost = hireCost(r);
    const res = hire(s, r.id, mkCtx());
    expect(res.ok).toBe(true);
    expect(res.state.gold).toBe(s.gold - cost);
    expect(res.state.adventurers).toHaveLength(4);
    expect(res.state.recruits.find((x) => x.id === r.id)).toBeUndefined();
  });

  it('資金不足では雇用できず、資金はマイナスにならない', () => {
    const s = { ...freshGame(), gold: 10 };
    const res = hire(s, s.recruits[0].id, mkCtx());
    expect(res.ok).toBe(false);
    expect(res.state.gold).toBe(10);
    expect(res.state.adventurers).toHaveLength(3);
  });

  it('雇用上限を超えて雇用できない', () => {
    let s = { ...freshGame(), gold: 1_000_000 };
    s = hire(s, s.recruits[0].id, mkCtx()).state;
    s = hire(s, s.recruits[0].id, mkCtx()).state;
    expect(s.adventurers).toHaveLength(5);
    const res = hire(s, s.recruits[0].id, mkCtx());
    expect(res.ok).toBe(false);
    expect(res.state.adventurers).toHaveLength(5);
  });

  it('存在しない候補は雇用できない / 同じ候補を二度雇えない', () => {
    const s = { ...freshGame(), gold: 100_000 };
    expect(hire(s, 'nope', mkCtx()).ok).toBe(false);
    const once = hire(s, s.recruits[0].id, mkCtx());
    expect(hire(once.state, s.recruits[0].id, mkCtx()).ok).toBe(false);
  });

  it('才能が高いほど雇用費が高い', () => {
    const low = generateAdventurer(mulberry32(1), { id: 'l', now: T0, talent: 1 });
    const high = generateAdventurer(mulberry32(1), { id: 'h', now: T0, talent: 5 });
    expect(hireCost(high)).toBeGreaterThan(hireCost(low));
  });

  it('解雇すると装備は倉庫に戻る', () => {
    const s = freshGame();
    const adv = s.adventurers[0];
    const res = dismiss(s, adv.id);
    expect(res.ok).toBe(true);
    expect(res.state.adventurers).toHaveLength(2);
    expect(res.state.inventory.some((i) => i.equippedBy === adv.id)).toBe(false);
    expect(res.state.inventory).toHaveLength(s.inventory.length);
  });
});
