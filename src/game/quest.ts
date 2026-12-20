import { affixTotal, effectiveStats } from './adventurer';
import { BALANCE, QUEST_TYPES, QUEST_TYPE_IDS } from './data';
import { facilityEffects } from './facility';
import { clamp, pick, randInt, randRange } from './rng';
import type { Adventurer, Equipment, Quest, QuestType, Rng, TraitId } from './types';

/** ティアごとの必要スコア基準値 (1人分) */
export function tierRequirement(tier: number): number {
  return 20 * (1 + 0.55 * (tier - 1)) * (1 + 0.08 * (tier - 1));
}

export interface QuestGenOptions {
  id: string;
  tier: number;
  type?: QuestType;
  recParty?: number;
  durationSec?: number;
}

export function generateQuest(rng: Rng, opts: QuestGenOptions): Quest {
  const tier = clamp(Math.round(opts.tier), 1, 10);
  const type = opts.type ?? pick(rng, QUEST_TYPE_IDS);
  const def = QUEST_TYPES[type];
  const maxRec = Math.min(4, 1 + Math.floor(tier / 2));
  const recParty = opts.recParty ?? randInt(rng, 1, maxRec);
  const minDur = Math.min(240, 10 + tier * 8);
  const maxDur = Math.min(300, 40 + tier * 26);
  const durationSec = opts.durationSec ?? Math.round(randInt(rng, minDur, maxDur) / 5) * 5;
  const timeFactor = 0.6 + durationSec / 90;
  const partyFactor = 0.6 + 0.4 * recParty;
  const variance = randRange(rng, 0.9, 1.1);
  const requirement = Math.round(tierRequirement(tier) * 0.9 * recParty * variance);
  const rewardGold = Math.round(50 * Math.pow(1.55, tier - 1) * def.gold * timeFactor * partyFactor * randRange(rng, 0.9, 1.1));
  const rewardExp = Math.round(12 * Math.pow(1.5, tier - 1) * timeFactor * randRange(rng, 0.9, 1.1));
  const rewardFame = Math.round(4 * tier * (0.7 + 0.3 * recParty) * (0.7 + durationSec / 200));
  const nameIdx = clamp(tier - 1 + randInt(rng, -1, 0), 0, def.names.length - 1);
  return {
    id: opts.id,
    type,
    name: def.names[nameIdx],
    tier,
    requirement,
    durationSec,
    rewardGold,
    rewardExp,
    rewardFame,
    recParty,
    maxParty: Math.min(4, recParty + 1),
    dropChance: clamp(0.35 * def.drop + tier * 0.02, 0.05, 0.95),
  };
}

const TYPE_TRAIT: Partial<Record<QuestType, TraitId>> = {
  hunt: 'brave', gather: 'herbalist', escort: 'loyal', ruins: 'nightEye',
};
const TYPE_AFFIX: Record<QuestType, string> = {
  hunt: 'huntBonus', gather: 'gatherBonus', escort: 'escortBonus', ruins: 'ruinsBonus',
};

export function conditionFactor(fatigue: number): number {
  return 1 - clamp(fatigue, 0, 100) / 250;
}

/** 個人の依頼スコア */
export function memberScore(adv: Adventurer, quest: Quest, inventory: Equipment[], partySize: number): number {
  const def = QUEST_TYPES[quest.type];
  const s = effectiveStats(adv, inventory);
  let score = s[def.primary] + 0.5 * s[def.secondary];
  score *= def.jobBonus[adv.job] ?? 1;
  const tTrait = TYPE_TRAIT[quest.type];
  if (tTrait && adv.traits.includes(tTrait)) score *= quest.type === 'gather' ? 1.25 : 1.2;
  if (quest.type === 'hunt' && quest.tier >= 5 && adv.traits.includes('beastSlayer')) score *= 1.3;
  if (partySize >= 2 && adv.traits.includes('teamPlayer')) score *= 1.2;
  score *= 1 + affixTotal(adv, inventory, TYPE_AFFIX[quest.type]) / 100;
  score *= conditionFactor(adv.fatigue);
  return score;
}

/** パーティー編成ボーナス (職業の多様性・僧侶の支援) */
export function partyMultiplier(members: Adventurer[]): number {
  if (members.length <= 1) return 1;
  const jobs = new Set(members.map((m) => m.job));
  let mult = 1 + 0.06 * (jobs.size - 1);
  if (jobs.has('priest')) mult += 0.05;
  return mult;
}

export function partyScore(members: Adventurer[], quest: Quest, inventory: Equipment[]): number {
  const sum = members.reduce((s, m) => s + memberScore(m, quest, inventory, members.length), 0);
  return sum * partyMultiplier(members);
}

export interface Chance {
  success: number;
  great: number;
  score: number;
  ratio: number;
}

export function calcChance(members: Adventurer[], quest: Quest, inventory: Equipment[]): Chance {
  if (members.length === 0) return { success: 0, great: 0, score: 0, ratio: 0 };
  const score = partyScore(members, quest, inventory);
  const ratio = score / quest.requirement;
  const success = clamp(0.75 + (ratio - 1) * 1.0, 0.05, 0.97);
  const avgLuck = members.reduce((s, m) => s + effectiveStats(m, inventory).luck, 0) / members.length;
  const luckBonus = Math.min(0.12, avgLuck / (quest.tier * 40 + 60));
  const traitBonus = members.filter((m) => m.traits.includes('lucky')).length * 0.08;
  const affixBonus = members.reduce((s, m) => s + affixTotal(m, inventory, 'greatRate'), 0) / 100;
  const great = clamp(0.03 + Math.max(0, ratio - 1) * 0.35 + luckBonus + traitBonus + affixBonus, 0, 0.5);
  return { success: round3(success), great: round3(Math.min(great, success)), score: Math.round(score), ratio };
}

function round3(v: number) {
  return Math.round(v * 1000) / 1000;
}

export function outcomeFromRoll(roll: number, chance: { success: number; great: number }) {
  if (roll < chance.great) return 'great' as const;
  if (roll < chance.success) return 'success' as const;
  return 'failure' as const;
}

/** 依頼ごとの疲労量 */
export function questFatigue(adv: Adventurer, quest: Quest, members: Adventurer[], inventory: Equipment[], failed: boolean): number {
  let f = QUEST_TYPES[quest.type].fatigue * (0.6 + quest.durationSec / 200);
  if (members.length >= 2 && members.some((m) => m.job === 'priest')) f *= 0.75;
  if (adv.traits.includes('sturdy')) f *= 0.8;
  if (adv.traits.includes('tireless')) f *= 0.6;
  f *= 1 - Math.min(60, affixTotal(adv, inventory, 'fatigueCut')) / 100;
  if (failed) f *= 1.5;
  return Math.round(f);
}

export function injuryChance(adv: Adventurer, quest: Quest, members: Adventurer[]): number {
  let p = QUEST_TYPES[quest.type].injuryRisk;
  if (adv.traits.includes('cautious')) p *= 0.4;
  if (members.some((m) => m.traits.includes('guardian'))) p *= 0.7;
  if (members.length >= 2 && members.some((m) => m.job === 'priest' && m.id !== adv.id)) p *= 0.7;
  return p;
}

export function injuryDurationMs(quest: Quest, barracksLevel: number): number {
  return Math.round(BALANCE.injurySec * (0.6 + quest.tier * 0.15) * facilityEffects.injuryMult(barracksLevel) * 1000);
}
