import { describe, expect, it } from 'vitest';
import { RARITY_ORDER } from '../../src/game/data';
import {
  enhanceCost, enhanceItem, equipItem, generateEquipment, itemEffectiveStats, rollRarity, sellItems, sellPrice, unequipItem,
} from '../../src/game/equipment';
import { dispatch } from '../../src/game/game';
import { mulberry32 } from '../../src/game/rng';
import type { GameState } from '../../src/game/types';
import { freshGame, mkCtx, mkQuest, T0, withQuest } from './helpers';

function addItem(s: GameState, rarity: 'common' | 'rare' = 'rare', slot: 'weapon' | 'armor' | 'accessory' = 'armor') {
  const item = generateEquipment(mulberry32(8), { id: 'itest', tier: 2, now: T0, rarity, slot });
  return { s: { ...s, inventory: [...s.inventory, item] }, item };
}

describe('装備生成', () => {
  it('レアリティに応じた追加効果数を持つ', () => {
    const rng = mulberry32(4);
    const expected = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 } as const;
    for (const r of RARITY_ORDER) {
      const e = generateEquipment(rng, { id: 'x', tier: 3, now: T0, rarity: r });
      expect(e.affixes).toHaveLength(expected[r]);
      expect(new Set(e.affixes.map((a) => a.kind)).size).toBe(e.affixes.length);
      expect(Object.values(e.stats).every((v) => v! >= 1)).toBe(true);
    }
  });

  it('同一名称の装備でも性能に個体差がある', () => {
    const rng = mulberry32(10);
    const items = Array.from({ length: 30 }, (_, i) => generateEquipment(rng, { id: `i${i}`, tier: 5, now: T0, rarity: 'common', baseId: 'sword' }));
    expect(new Set(items.map((i) => i.name)).size).toBe(1);
    expect(new Set(items.map((i) => i.stats.power)).size).toBeGreaterThan(3);
  });

  it('高ティアほど高レアリティが出やすい', () => {
    const avg = (tier: number) => {
      const rng = mulberry32(21);
      let s = 0;
      for (let i = 0; i < 3000; i++) s += RARITY_ORDER.indexOf(rollRarity(rng, tier));
      return s / 3000;
    };
    expect(avg(10)).toBeGreaterThan(avg(1));
  });

  it('5段階すべてのレアリティが出現しうる', () => {
    const rng = mulberry32(99);
    const seen = new Set<string>();
    for (let i = 0; i < 5000; i++) seen.add(rollRarity(rng, 5));
    expect(seen.size).toBe(5);
  });

  it('職業適性一致で基本性能が上がる', () => {
    const sword = generateEquipment(mulberry32(2), { id: 's', tier: 3, now: T0, rarity: 'common', baseId: 'sword' });
    expect(itemEffectiveStats(sword, 'warrior').power!).toBeGreaterThan(itemEffectiveStats(sword, 'mage').power!);
  });
});

describe('装備変更', () => {
  it('装備すると冒険者と装備が紐付く', () => {
    const { s, item } = addItem(freshGame());
    const adv = s.adventurers[0];
    const res = equipItem(s, adv.id, item.id);
    expect(res.ok).toBe(true);
    expect(res.state.adventurers[0].equipment.armor).toBe(item.id);
    expect(res.state.inventory.find((i) => i.id === item.id)!.equippedBy).toBe(adv.id);
  });

  it('同じ枠の装備は入れ替わり、古い装備は倉庫に戻る', () => {
    const s0 = freshGame();
    const adv = s0.adventurers[0];
    const oldWeapon = adv.equipment.weapon!;
    const { s, item } = addItem(s0, 'rare', 'weapon');
    const res = equipItem(s, adv.id, item.id);
    expect(res.state.adventurers[0].equipment.weapon).toBe(item.id);
    expect(res.state.inventory.find((i) => i.id === oldWeapon)!.equippedBy).toBeUndefined();
  });

  it('他人の装備を付け替えると元の持ち主から外れる', () => {
    const s0 = freshGame();
    const [a, b] = s0.adventurers;
    const res = equipItem(s0, b.id, a.equipment.weapon!);
    expect(res.ok).toBe(true);
    expect(res.state.adventurers[0].equipment.weapon).toBeUndefined();
    expect(res.state.adventurers[1].equipment.weapon).toBe(a.equipment.weapon);
  });

  it('派遣中は装備変更できない', () => {
    let { s, item } = addItem(freshGame());
    s = withQuest(s, mkQuest({ id: 'q1' }));
    s = dispatch(s, 'q1', [s.adventurers[0].id], mkCtx()).state;
    expect(equipItem(s, s.adventurers[0].id, item.id).ok).toBe(false);
    expect(unequipItem(s, s.adventurers[0].id, 'weapon').ok).toBe(false);
  });

  it('装備を外せる', () => {
    const s = freshGame();
    const res = unequipItem(s, s.adventurers[0].id, 'weapon');
    expect(res.ok).toBe(true);
    expect(res.state.adventurers[0].equipment.weapon).toBeUndefined();
    expect(res.state.inventory.every((i) => i.equippedBy !== s.adventurers[0].id)).toBe(true);
  });
});

describe('売却・強化', () => {
  it('売却で資金が増え、倉庫から消える', () => {
    const { s, item } = addItem(freshGame());
    const price = sellPrice(item, 1);
    const res = sellItems(s, [item.id]);
    expect(res.ok).toBe(true);
    expect(res.state.gold).toBe(s.gold + price);
    expect(res.state.inventory.find((i) => i.id === item.id)).toBeUndefined();
  });

  it('装備中のアイテムは売却できない', () => {
    const s = freshGame();
    const res = sellItems(s, [s.adventurers[0].equipment.weapon!]);
    expect(res.ok).toBe(false);
    expect(res.state.gold).toBe(s.gold);
  });

  it('同じアイテムを二重売却できない', () => {
    const { s, item } = addItem(freshGame());
    const once = sellItems(s, [item.id]);
    const twice = sellItems(once.state, [item.id]);
    expect(twice.ok).toBe(false);
    expect(twice.state.gold).toBe(once.state.gold);
  });

  it('高レアリティ・鍛冶屋レベルで売却額が上がる', () => {
    const c = generateEquipment(mulberry32(1), { id: 'c', tier: 3, now: T0, rarity: 'common' });
    const l = { ...c, rarity: 'legendary' as const };
    expect(sellPrice(l, 1)).toBeGreaterThan(sellPrice(c, 1));
    expect(sellPrice(c, 5)).toBeGreaterThan(sellPrice(c, 1));
  });

  it('強化で強化値が上がり資金を消費、上限を超えない', () => {
    let { s, item } = addItem({ ...freshGame(), gold: 100_000 });
    const cost = enhanceCost(item);
    const r1 = enhanceItem(s, item.id);
    expect(r1.ok).toBe(true);
    expect(r1.state.gold).toBe(s.gold - cost);
    s = r1.state;
    for (let i = 0; i < 10; i++) s = enhanceItem(s, item.id).state;
    expect(s.inventory.find((i) => i.id === item.id)!.enhance).toBe(3); // 鍛冶屋Lv1 → +3
  });

  it('資金不足で強化できず、マイナスにならない', () => {
    const { s, item } = addItem({ ...freshGame(), gold: 0 });
    const res = enhanceItem(s, item.id);
    expect(res.ok).toBe(false);
    expect(res.state.gold).toBe(0);
  });

  it('強化値に応じて性能が上がる', () => {
    const item = generateEquipment(mulberry32(3), { id: 'x', tier: 5, now: T0, rarity: 'common', baseId: 'plate' });
    expect(itemEffectiveStats({ ...item, enhance: 5 }).vitality!).toBeGreaterThan(itemEffectiveStats(item).vitality!);
  });
});
