import { AFFIXES, EQUIP_BASES, RARITIES, RARITY_ORDER, RARITY_PREFIX, STAT_KEYS } from './data';
import { facilityEffects } from './facility';
import { pick, randRange, weighted } from './rng';
import type { Affix, Equipment, GameState, JobId, Rarity, Rng, Slot, Stats } from './types';

/** ティアとボーナスに応じたレアリティ抽選 */
export function rollRarity(rng: Rng, tier: number, boost = 1): Rarity {
  const factor = (1 + (tier - 1) * 0.12) * boost;
  const weights = RARITY_ORDER.map((r, i) => RARITIES[r].weight * Math.pow(factor, i));
  return weighted(rng, RARITY_ORDER, weights);
}

export interface ItemGenOptions {
  id: string;
  tier: number;
  now: number;
  rarity?: Rarity;
  baseId?: string;
  slot?: Slot;
}

export function generateEquipment(rng: Rng, opts: ItemGenOptions): Equipment {
  const tier = Math.max(1, Math.min(10, Math.round(opts.tier)));
  const rarity = opts.rarity ?? rollRarity(rng, tier);
  const candidates = EQUIP_BASES.filter((b) => (!opts.baseId || b.id === opts.baseId) && (!opts.slot || b.slot === opts.slot));
  const base = pick(rng, candidates.length ? candidates : EQUIP_BASES);
  const rdef = RARITIES[rarity];
  const tierScale = 1 + 0.45 * (tier - 1);
  const stats: Partial<Stats> = {};
  for (const k of STAT_KEYS) {
    const v = base.stats[k];
    if (!v) continue;
    // 個体差 ±20%
    stats[k] = Math.max(1, Math.round(v * rdef.mult * tierScale * randRange(rng, 0.8, 1.2)));
  }
  const affixes: Affix[] = [];
  const pool = [...AFFIXES];
  for (let i = 0; i < rdef.affixes && pool.length; i++) {
    const idx = Math.floor(rng() * pool.length);
    const a = pool.splice(idx, 1)[0];
    const value = Math.max(1, Math.round((a.base + a.perTier * (tier - 1)) * randRange(rng, 0.7, 1.3)));
    affixes.push({ kind: a.kind, value });
  }
  const prefix = pick(rng, RARITY_PREFIX[rarity]);
  return {
    id: opts.id,
    baseId: base.id,
    name: `${prefix}${base.name}`,
    slot: base.slot,
    rarity,
    itemLevel: tier,
    stats,
    affixes,
    enhance: 0,
    affinity: base.affinity,
    createdAt: opts.now,
  };
}

/** 強化値・職業適性・ステータス系追加効果を反映した能力値 */
export function itemEffectiveStats(item: Equipment, job?: JobId): Partial<Stats> {
  const out: Partial<Stats> = {};
  const enhanceMult = 1 + 0.1 * item.enhance;
  const affinityMult = job && item.affinity === job ? 1.2 : 1;
  for (const k of STAT_KEYS) {
    const v = item.stats[k];
    if (v) out[k] = Math.round(v * enhanceMult * affinityMult);
  }
  for (const a of item.affixes) {
    if ((STAT_KEYS as string[]).includes(a.kind)) {
      const k = a.kind as keyof Stats;
      out[k] = (out[k] ?? 0) + a.value;
    }
  }
  return out;
}

export function itemScore(item: Equipment, job?: JobId): number {
  const s = itemEffectiveStats(item, job);
  return STAT_KEYS.reduce((sum, k) => sum + (s[k] ?? 0), 0);
}

export function sellPrice(item: Equipment, smithyLevel: number): number {
  const base = (10 + 12 * Math.pow(item.itemLevel, 1.5)) * RARITIES[item.rarity].sellMult;
  return Math.round(base * (1 + 0.1 * item.enhance) * facilityEffects.sellMult(smithyLevel));
}

export function enhanceCost(item: Equipment): number {
  const rIdx = RARITY_ORDER.indexOf(item.rarity);
  return Math.round(((20 + 15 * item.itemLevel) * (1 + rIdx * 0.6) * Math.pow(1.5, item.enhance)) / 5) * 5;
}

type Res = { ok: true; state: GameState } | { ok: false; state: GameState; error: string };

function findAdv(state: GameState, advId: string) {
  return state.adventurers.find((a) => a.id === advId);
}

export function equipItem(state: GameState, advId: string, itemId: string): Res {
  const adv = findAdv(state, advId);
  const item = state.inventory.find((i) => i.id === itemId);
  if (!adv) return { ok: false, state, error: '冒険者が見つかりません' };
  if (!item) return { ok: false, state, error: '装備が見つかりません' };
  if (adv.status === 'questing') return { ok: false, state, error: '派遣中は装備を変更できません' };
  if (item.equippedBy === advId) return { ok: true, state };
  if (item.equippedBy) {
    const owner = findAdv(state, item.equippedBy);
    if (owner?.status === 'questing') return { ok: false, state, error: 'その装備の持ち主は派遣中です' };
  }
  const prevId = adv.equipment[item.slot];
  const inventory = state.inventory.map((i) => {
    if (i.id === itemId) return { ...i, equippedBy: advId };
    if (prevId && i.id === prevId) return { ...i, equippedBy: undefined };
    return i;
  });
  const adventurers = state.adventurers.map((a) => {
    if (a.id === advId) return { ...a, equipment: { ...a.equipment, [item.slot]: itemId } };
    if (item.equippedBy && a.id === item.equippedBy) {
      const eq = { ...a.equipment };
      delete eq[item.slot];
      return { ...a, equipment: eq };
    }
    return a;
  });
  return { ok: true, state: { ...state, inventory, adventurers } };
}

export function unequipItem(state: GameState, advId: string, slot: Slot): Res {
  const adv = findAdv(state, advId);
  if (!adv) return { ok: false, state, error: '冒険者が見つかりません' };
  if (adv.status === 'questing') return { ok: false, state, error: '派遣中は装備を変更できません' };
  const itemId = adv.equipment[slot];
  if (!itemId) return { ok: true, state };
  const eq = { ...adv.equipment };
  delete eq[slot];
  return {
    ok: true,
    state: {
      ...state,
      adventurers: state.adventurers.map((a) => (a.id === advId ? { ...a, equipment: eq } : a)),
      inventory: state.inventory.map((i) => (i.id === itemId ? { ...i, equippedBy: undefined } : i)),
    },
  };
}

export function sellItems(state: GameState, itemIds: string[]): Res & { gold?: number } {
  const ids = new Set(itemIds);
  const targets = state.inventory.filter((i) => ids.has(i.id));
  if (targets.length === 0) return { ok: false, state, error: '売却する装備がありません' };
  if (targets.some((i) => i.equippedBy)) return { ok: false, state, error: '装備中のアイテムは売却できません' };
  const gold = targets.reduce((s, i) => s + sellPrice(i, state.facilities.smithy), 0);
  return {
    ok: true,
    gold,
    state: {
      ...state,
      gold: state.gold + gold,
      inventory: state.inventory.filter((i) => !ids.has(i.id)),
      stats: { ...state.stats, goldEarned: state.stats.goldEarned + gold },
    },
  };
}

export function enhanceItem(state: GameState, itemId: string): Res {
  const item = state.inventory.find((i) => i.id === itemId);
  if (!item) return { ok: false, state, error: '装備が見つかりません' };
  const max = facilityEffects.maxEnhance(state.facilities.smithy);
  if (item.enhance >= max) return { ok: false, state, error: `強化上限(+${max})です。鍛冶屋を強化してください` };
  const cost = enhanceCost(item);
  if (state.gold < cost) return { ok: false, state, error: 'ゴールドが足りません' };
  return {
    ok: true,
    state: {
      ...state,
      gold: state.gold - cost,
      inventory: state.inventory.map((i) => (i.id === itemId ? { ...i, enhance: i.enhance + 1 } : i)),
    },
  };
}

export function affixLabel(a: Affix): string {
  const def = AFFIXES.find((d) => d.kind === a.kind);
  if (!def) return '';
  return `${def.label} +${a.value}${def.percent ? '%' : ''}`;
}
