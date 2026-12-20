import { describe, expect, it } from 'vitest';
import { appearanceOf, composeCharacter, SPRITE_H, SPRITE_W, OUTLINE, type Pose } from '../../src/gfx/character';
import { composeChest, composeItemIcon, composeMonster, composeUiIcon, monsterFrames, monsterName, type MonsterKind } from '../../src/gfx/sprites';
import { expeditionTimeline, expeditionStatus, questEmblem } from '../../src/gfx/expedition';
import { createImage, flipImage, getPx, hashStr, mix, outline, setPx, shade } from '../../src/gfx/pixel';
import { daylight } from '../../src/gfx/guildHall';
import { EQUIP_BASES } from '../../src/game/data';
import { QUEST_TYPE_IDS } from '../../src/game/data';
import type { ActiveQuest, Rarity } from '../../src/game/types';
import { freshGame, mkAdv, mkQuest, T0 } from './helpers';

const opaque = (img: { data: (string | null)[] }) => img.data.filter((c) => c !== null).length;

describe('ドット絵の基本処理', () => {
  it('アウトラインは不透明ピクセルの外周を1pxで囲む', () => {
    const img = createImage(5, 5);
    setPx(img, 2, 2, '#ffffff');
    const o = outline(img, '#000000');
    expect(getPx(o, 2, 2)).toBe('#ffffff');
    for (const [x, y] of [[1, 2], [3, 2], [2, 1], [2, 3]]) expect(getPx(o, x, y)).toBe('#000000');
    expect(getPx(o, 0, 0)).toBeNull();
  });

  it('左右反転を2回行うと元に戻る', () => {
    const img = createImage(4, 3);
    setPx(img, 0, 1, '#ff0000');
    expect(getPx(flipImage(img), 3, 1)).toBe('#ff0000');
    expect(flipImage(flipImage(img)).data).toEqual(img.data);
  });

  it('色の明暗・混合は #rrggbb 形式を返す', () => {
    expect(shade('#808080', 0.2)).toMatch(/^#[0-9a-f]{6}$/);
    expect(mix('#000000', '#ffffff', 0)).toBe('#000000');
    expect(mix('#000000', '#ffffff', 1)).toBe('#ffffff');
    expect(hashStr('abc')).toBe(hashStr('abc'));
  });
});

describe('冒険者の外見', () => {
  it('同じ冒険者からは常に同じ外見が生成される (セーブデータに保存不要)', () => {
    const a = mkAdv('adv-1', 'mage');
    expect(appearanceOf(a)).toEqual(appearanceOf(structuredClone(a)));
  });

  it('冒険者ごとに外見がばらつく', () => {
    const looks = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const a = { ...mkAdv(`a${i}`, 'warrior'), name: `テスト${i}` };
      const ap = appearanceOf(a);
      looks.add(JSON.stringify([ap.skin, ap.hair, ap.hairStyle]));
    }
    expect(looks.size).toBeGreaterThan(15);
  });

  it('全ポーズ・全職業のスプライトが規定サイズで生成され、輪郭線を持つ', () => {
    const poses: Pose[] = ['idle', 'walk', 'attack', 'cast', 'hurt', 'cheer', 'sit', 'rest'];
    for (const job of ['warrior', 'mage', 'scout', 'priest'] as const) {
      const ap = appearanceOf(mkAdv(`j-${job}`, job));
      for (const pose of poses) {
        for (const frame of [0, 1]) {
          const img = composeCharacter(ap, pose, frame, { weapon: { baseId: 'sword', rarity: 'rare' }, armorRarity: 'epic', bandage: true });
          expect(img.w).toBe(SPRITE_W);
          expect(img.h).toBe(SPRITE_H);
          expect(opaque(img)).toBeGreaterThan(60);
          expect(img.data).toContain(OUTLINE);
        }
      }
    }
  });
});

describe('モンスター・アイテムのグラフィック', () => {
  const kinds: MonsterKind[] = ['slime', 'goblin', 'orc', 'wolf', 'skeleton', 'bat', 'golem', 'ghost', 'mushroom', 'wyvern', 'serpent', 'chimera', 'dragon', 'mimic'];
  it('全モンスターの全フレームが描画でき、名前を持つ', () => {
    for (const k of kinds) {
      expect(monsterName(k)).toBeTruthy();
      for (let f = 0; f < monsterFrames(k); f++) {
        const img = composeMonster(k, f);
        expect(opaque(img)).toBeGreaterThan(20);
        // 被弾時の白フラッシュ
        expect(composeMonster(k, f, { flash: true }).data.some((c) => c === '#ffffff')).toBe(true);
      }
    }
  });

  it('全装備ベース × 全レアリティのアイコンが描画できる', () => {
    const rarities: Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
    for (const b of EQUIP_BASES) {
      for (const r of rarities) {
        const img = composeItemIcon(b.id, r);
        expect(img.w).toBeGreaterThan(0);
        expect(opaque(img)).toBeGreaterThan(10);
      }
    }
  });

  it('宝箱とUIアイコンが描画できる', () => {
    expect(opaque(composeChest(false))).toBeGreaterThan(20);
    expect(opaque(composeChest(true, 'legendary'))).toBeGreaterThan(20);
    for (const id of ['guild', 'hero', 'scroll', 'chest', 'hammer', 'coin', 'star']) expect(opaque(composeUiIcon(id))).toBeGreaterThan(5);
  });
});

describe('遠征アニメーションのタイムライン', () => {
  const mkAq = (type: (typeof QUEST_TYPE_IDS)[number], dur: number, tier = 3): ActiveQuest => ({
    id: `aq-${type}-${dur}`,
    quest: mkQuest({ type, durationSec: dur, tier }),
    members: [],
    startedAt: T0,
    endsAt: T0 + dur * 1000,
    chance: { success: 0.8, great: 0.1 },
    roll: 0.5,
    status: 'running',
  });

  it('イベントは所要時間内に重ならず配置され、決定的である', () => {
    for (const type of QUEST_TYPE_IDS) {
      for (const dur of [20, 60, 180, 300]) {
        const aq = mkAq(type, dur);
        const tl = expeditionTimeline(aq);
        expect(tl.total).toBeCloseTo(dur, 0);
        expect(tl.events.length).toBeGreaterThan(0);
        let last = 0;
        for (const e of tl.events) {
          expect(e.start).toBeGreaterThanOrEqual(last);
          expect(e.end).toBeGreaterThan(e.start);
          expect(e.end).toBeLessThanOrEqual(dur);
          last = e.end;
        }
        expect(expeditionTimeline(aq)).toEqual(tl);
      }
    }
  });

  it('討伐依頼の最後はボス戦になる', () => {
    const tl = expeditionTimeline(mkAq('hunt', 120));
    const fights = tl.events.filter((e) => e.kind === 'fight');
    expect(fights.length).toBeGreaterThan(0);
    expect(fights[fights.length - 1].boss).toBe(true);
  });

  it('状況テキストは開始前〜帰還まで常に文字列を返す', () => {
    const aq = mkAq('ruins', 90);
    for (let t = -5; t <= 95; t += 5) expect(expeditionStatus(aq, T0 + t * 1000)).toBeTypeOf('string');
  });

  it('依頼にはエンブレムが割り当てられる', () => {
    for (const type of QUEST_TYPE_IDS) expect(questEmblem(mkQuest({ type })).kind).toBeTruthy();
  });
});

describe('ギルドホール', () => {
  it('時刻によって昼・夕・夜が切り替わる', () => {
    expect(daylight(new Date(2026, 0, 1, 12)).phase).toBe('day');
    expect(daylight(new Date(2026, 0, 1, 18)).phase).toBe('dusk');
    expect(daylight(new Date(2026, 0, 1, 23)).phase).toBe('night');
  });

  it('初期状態のゲームでも描画用データが揃っている', () => {
    const s = freshGame();
    for (const a of s.adventurers) expect(appearanceOf(a).skin).toMatch(/^#/);
  });
});
