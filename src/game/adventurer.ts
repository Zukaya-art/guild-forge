import { ADV_RANK_THRESHOLDS, FAMILY_NAMES, GIVEN_NAMES, JOBS, JOB_IDS, MAX_LEVEL, STAT_KEYS, TRAIT_IDS, rankFromValue } from './data';
import { itemEffectiveStats } from './equipment';
import { pick, randRange, weighted } from './rng';
import type { Adventurer, Equipment, JobId, Rank, Rng, Stats, TraitId } from './types';

export interface GenOptions {
  id: string;
  now: number;
  job?: JobId;
  talent?: number;
  quality?: number; // 酒場の高才能倍率
}

const TALENT_WEIGHTS = [30, 35, 22, 10, 3];

export function rollTalent(rng: Rng, quality = 1): number {
  const weights = TALENT_WEIGHTS.map((w, i) => w * Math.pow(quality, i));
  return weighted(rng, [1, 2, 3, 4, 5], weights);
}

export function generateAdventurer(rng: Rng, opts: GenOptions): Adventurer {
  const job = opts.job ?? pick(rng, JOB_IDS);
  const talent = opts.talent ?? rollTalent(rng, opts.quality ?? 1);
  // 才能が低いほど特性が多い (叩き上げ) → 才能だけで優劣が決まらない
  const traitCount = talent <= 2 ? 2 : talent === 5 ? (rng() < 0.5 ? 1 : 0) : 1;
  const traits: TraitId[] = [];
  while (traits.length < traitCount) {
    const t = pick(rng, TRAIT_IDS);
    if (traits.includes(t)) continue;
    if ((t === 'lateBloomer' && traits.includes('prodigy')) || (t === 'prodigy' && traits.includes('lateBloomer'))) continue;
    traits.push(t);
  }
  let baseMult = 0.8 + 0.1 * talent;
  let growth = randRange(rng, 0.8, 1.2) * (0.9 + 0.05 * talent);
  if (traits.includes('lateBloomer')) { baseMult *= 0.85; growth *= 1.35; }
  if (traits.includes('prodigy')) { baseMult *= 1.15; growth *= 0.75; }
  const def = JOBS[job];
  const baseStats = {} as Stats;
  for (const k of STAT_KEYS) {
    baseStats[k] = Math.max(1, Math.round(def.base[k] * baseMult * randRange(rng, 0.85, 1.15)));
  }
  return {
    id: opts.id,
    name: `${pick(rng, GIVEN_NAMES)}・${pick(rng, FAMILY_NAMES)}`,
    job,
    level: 1,
    exp: 0,
    talent,
    growth: Math.round(growth * 100) / 100,
    baseStats,
    traits,
    equipment: {},
    status: 'idle',
    fatigue: 0,
    hiredAt: opts.now,
    questsDone: 0,
  };
}

/** 装備を除いた能力値 (レベル・成長率・特性込み) */
export function baseStatsAt(adv: Adventurer): Stats {
  const grow = JOBS[adv.job].grow;
  const s = {} as Stats;
  for (const k of STAT_KEYS) {
    s[k] = adv.baseStats[k] + grow[k] * adv.growth * (adv.level - 1);
  }
  if (adv.traits.includes('strongArm')) s.power *= 1.15;
  if (adv.traits.includes('sturdy')) s.vitality *= 1.15;
  for (const k of STAT_KEYS) s[k] = Math.round(s[k]);
  return s;
}

export function equippedItems(adv: Adventurer, inventory: Equipment[]): Equipment[] {
  const ids = Object.values(adv.equipment).filter(Boolean) as string[];
  return inventory.filter((e) => ids.includes(e.id));
}

/** 装備込みの能力値 */
export function effectiveStats(adv: Adventurer, inventory: Equipment[]): Stats {
  const s = baseStatsAt(adv);
  for (const item of equippedItems(adv, inventory)) {
    const st = itemEffectiveStats(item, adv.job);
    for (const k of STAT_KEYS) s[k] += st[k] ?? 0;
  }
  return s;
}

/** 装備の率系追加効果の合計 (%) */
export function affixTotal(adv: Adventurer, inventory: Equipment[], kind: string): number {
  let total = 0;
  for (const item of equippedItems(adv, inventory)) {
    for (const a of item.affixes) if (a.kind === kind) total += a.value;
  }
  return total;
}

export function adventurerRank(adv: Adventurer): Rank {
  const s = baseStatsAt(adv);
  return rankFromValue(s.power + s.explore + s.vitality + s.luck, ADV_RANK_THRESHOLDS);
}

export function expToNext(level: number): number {
  return Math.round(25 * Math.pow(level, 1.5));
}

export function hireCost(adv: Adventurer): number {
  const levelPart = (adv.level - 1) * 40;
  return Math.round((120 + 80 * Math.pow(adv.talent, 1.6) + levelPart) / 10) * 10;
}

/** 経験値を付与し、レベルアップ回数を返す */
export function gainExp(adv: Adventurer, amount: number): { adv: Adventurer; levelUps: number } {
  let { level, exp } = adv;
  exp += Math.max(0, Math.floor(amount));
  let levelUps = 0;
  while (level < MAX_LEVEL && exp >= expToNext(level)) {
    exp -= expToNext(level);
    level++;
    levelUps++;
  }
  if (level >= MAX_LEVEL) exp = 0;
  return { adv: { ...adv, level, exp }, levelUps };
}

export function powerRating(adv: Adventurer, inventory: Equipment[]): number {
  const s = effectiveStats(adv, inventory);
  return s.power + s.explore + s.vitality + s.luck;
}
