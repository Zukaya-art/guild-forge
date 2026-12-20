import type { AffixKind, FacilityId, JobId, QuestType, Rank, Rarity, Slot, StatKey, Stats, TraitId } from './types';

export const VERSION = '0.2.0';
export const SAVE_VERSION = 1;

export const STAT_KEYS: StatKey[] = ['power', 'explore', 'vitality', 'luck'];
export const STAT_LABEL: Record<StatKey, string> = {
  power: '戦闘力',
  explore: '探索力',
  vitality: '生命力',
  luck: '運',
};

// ---------- 職業 ----------
export interface JobDef {
  id: JobId;
  name: string;
  base: Stats; // Lv1基礎値 (才能3, 成長1.0基準)
  grow: Stats; // 1レベルあたり上昇
  desc: string;
}

export const JOBS: Record<JobId, JobDef> = {
  warrior: {
    id: 'warrior', name: '戦士',
    base: { power: 14, explore: 6, vitality: 13, luck: 5 },
    grow: { power: 1.7, explore: 0.6, vitality: 1.5, luck: 0.4 },
    desc: '高い戦闘力と生命力。討伐・護衛の主力。',
  },
  mage: {
    id: 'mage', name: '魔法使い',
    base: { power: 15, explore: 10, vitality: 6, luck: 7 },
    grow: { power: 1.9, explore: 1.1, vitality: 0.5, luck: 0.6 },
    desc: '最大火力と知識。討伐と遺跡探索で輝くが打たれ弱い。',
  },
  scout: {
    id: 'scout', name: '斥候',
    base: { power: 8, explore: 15, vitality: 8, luck: 10 },
    grow: { power: 0.8, explore: 1.8, vitality: 0.8, luck: 1.0 },
    desc: '探索力と運に優れる。採取・遺跡の要。ドロップ率上昇。',
  },
  priest: {
    id: 'priest', name: '僧侶',
    base: { power: 7, explore: 8, vitality: 13, luck: 11 },
    grow: { power: 0.6, explore: 0.8, vitality: 1.4, luck: 1.1 },
    desc: '仲間を癒やし守る。パーティーの疲労・負傷を軽減。',
  },
};
export const JOB_IDS: JobId[] = ['warrior', 'mage', 'scout', 'priest'];

// ---------- 依頼種別 ----------
export interface QuestTypeDef {
  id: QuestType;
  name: string;
  primary: StatKey;
  secondary: StatKey;
  jobBonus: Partial<Record<JobId, number>>; // 個人スコア倍率
  fatigue: number; // 1回あたり基本疲労
  injuryRisk: number; // 失敗時の負傷率
  drop: number; // 装備ドロップ倍率
  gold: number; // 報酬倍率
  names: string[];
}

export const QUEST_TYPES: Record<QuestType, QuestTypeDef> = {
  hunt: {
    id: 'hunt', name: '魔物討伐', primary: 'power', secondary: 'vitality',
    jobBonus: { warrior: 1.15, mage: 1.2 }, fatigue: 22, injuryRisk: 0.5, drop: 1.0, gold: 1.15,
    names: ['ゴブリンの巣穴掃討', '大狼の群れ退治', '沼地のスライム駆除', 'オーク斥候部隊の撃退', '墓所のスケルトン浄化', '岩山のワイバーン討伐', '湖の大蛇退治', '黒鉄ゴーレム破壊', '魔獣キマイラ討伐', '古竜の眷属討伐'],
  },
  gather: {
    id: 'gather', name: '素材採取', primary: 'explore', secondary: 'luck',
    jobBonus: { scout: 1.3, priest: 1.05 }, fatigue: 12, injuryRisk: 0.2, drop: 0.6, gold: 0.9,
    names: ['薬草の採取', '月光茸の採集', '清流の魔石拾い', '霊木の樹液集め', '鉱山の銀鉱石採掘', '妖精花の蜜採集', '火山の紅玉探し', '氷穴の結晶採取', '天空樹の若葉採取', '星降る丘の隕鉄回収'],
  },
  escort: {
    id: 'escort', name: '護衛', primary: 'vitality', secondary: 'power',
    jobBonus: { warrior: 1.1, priest: 1.2 }, fatigue: 18, injuryRisk: 0.35, drop: 0.5, gold: 1.3,
    names: ['行商人の護衛', '巡礼者の道中警護', '薬師の往診同行', '隊商の峠越え護衛', '貴族令嬢の馬車護衛', '魔導書運搬の警護', '王都への献上品輸送', '辺境伯の視察護衛', '聖遺物の移送', '王族の外遊警護'],
  },
  ruins: {
    id: 'ruins', name: '遺跡探索', primary: 'explore', secondary: 'power',
    jobBonus: { mage: 1.15, scout: 1.15 }, fatigue: 20, injuryRisk: 0.4, drop: 1.8, gold: 0.8,
    names: ['古井戸の地下調査', '崩れた見張り塔の探索', '忘れられた地下墓地', '水没神殿の探索', '古代図書館の発掘', '魔導師の塔の踏破', '砂に埋もれた王墓', '浮遊遺跡への潜入', '深淵迷宮の第七層', '神代の宝物庫'],
  },
};
export const QUEST_TYPE_IDS: QuestType[] = ['hunt', 'gather', 'escort', 'ruins'];

// ---------- 特性 ----------
export interface TraitDef {
  id: TraitId;
  name: string;
  desc: string;
  positive: boolean;
}
export const TRAITS: Record<TraitId, TraitDef> = {
  brave: { id: 'brave', name: '勇猛', desc: '魔物討伐でスコア+20%', positive: true },
  cautious: { id: 'cautious', name: '慎重', desc: '負傷しにくい(負傷率-60%)', positive: true },
  lucky: { id: 'lucky', name: '幸運児', desc: '大成功率+8%', positive: true },
  nightEye: { id: 'nightEye', name: '夜目', desc: '遺跡探索でスコア+20%', positive: true },
  strongArm: { id: 'strongArm', name: '怪力', desc: '戦闘力+15%', positive: true },
  scholar: { id: 'scholar', name: '博識', desc: '獲得経験値+25%', positive: true },
  sturdy: { id: 'sturdy', name: '頑丈', desc: '生命力+15%、疲労-20%', positive: true },
  lateBloomer: { id: 'lateBloomer', name: '大器晩成', desc: '初期能力-15%、成長率+35%', positive: true },
  prodigy: { id: 'prodigy', name: '早熟', desc: '初期能力+15%、成長率-25%', positive: true },
  greedy: { id: 'greedy', name: '守銭奴', desc: '獲得ゴールド+15%', positive: true },
  treasureHunter: { id: 'treasureHunter', name: 'お宝嗅覚', desc: '装備ドロップ率+30%', positive: true },
  loyal: { id: 'loyal', name: '忠義', desc: '護衛でスコア+20%', positive: true },
  tireless: { id: 'tireless', name: '不屈', desc: '疲労-40%', positive: true },
  beastSlayer: { id: 'beastSlayer', name: '獣狩り', desc: '討伐の高ティア(5以上)でスコア+30%', positive: true },
  herbalist: { id: 'herbalist', name: '薬草通', desc: '素材採取でスコア+25%', positive: true },
  guardian: { id: 'guardian', name: '守護者', desc: 'パーティー全員の負傷率-30%', positive: true },
  relicSeeker: { id: 'relicSeeker', name: '遺物マニア', desc: '遺跡探索の装備レア度上昇', positive: true },
  teamPlayer: { id: 'teamPlayer', name: '協調性', desc: '2人以上のパーティーでスコア+20%', positive: true },
};
export const TRAIT_IDS = Object.keys(TRAITS) as TraitId[];

// ---------- 冒険者ランク ----------
export const RANKS: Rank[] = ['F', 'E', 'D', 'C', 'B', 'A', 'S'];
// 冒険者ランク: 素の能力合計 (装備除く) で判定
export const ADV_RANK_THRESHOLDS = [0, 60, 95, 140, 200, 280, 380];
// ギルドランク: 名声で判定
export const GUILD_RANK_THRESHOLDS = [0, 100, 400, 1500, 4500, 12000, 30000];

export const MAX_LEVEL = 50;

// ---------- 装備 ----------
export interface EquipBaseDef {
  id: string;
  name: string;
  slot: Slot;
  stats: Partial<Stats>; // ティア1・Commonでの基本値
  affinity?: JobId;
}

export const EQUIP_BASES: EquipBaseDef[] = [
  // 武器
  { id: 'sword', name: 'ロングソード', slot: 'weapon', stats: { power: 5, vitality: 1 }, affinity: 'warrior' },
  { id: 'axe', name: 'バトルアクス', slot: 'weapon', stats: { power: 7 }, affinity: 'warrior' },
  { id: 'staff', name: 'オークスタッフ', slot: 'weapon', stats: { power: 5, explore: 1 }, affinity: 'mage' },
  { id: 'wand', name: 'ルーンワンド', slot: 'weapon', stats: { power: 4, luck: 2 }, affinity: 'mage' },
  { id: 'dagger', name: 'ダガー', slot: 'weapon', stats: { power: 3, explore: 3 }, affinity: 'scout' },
  { id: 'bow', name: 'ショートボウ', slot: 'weapon', stats: { power: 4, explore: 2 }, affinity: 'scout' },
  { id: 'mace', name: 'メイス', slot: 'weapon', stats: { power: 3, vitality: 3 }, affinity: 'priest' },
  { id: 'holyRod', name: '聖職者の杖', slot: 'weapon', stats: { vitality: 2, luck: 3 }, affinity: 'priest' },
  // 防具
  { id: 'plate', name: 'プレートメイル', slot: 'armor', stats: { vitality: 7 }, affinity: 'warrior' },
  { id: 'robe', name: '魔導士のローブ', slot: 'armor', stats: { vitality: 3, power: 2 }, affinity: 'mage' },
  { id: 'leather', name: 'レザーアーマー', slot: 'armor', stats: { vitality: 4, explore: 2 }, affinity: 'scout' },
  { id: 'vestment', name: '祭服', slot: 'armor', stats: { vitality: 5, luck: 1 }, affinity: 'priest' },
  { id: 'cloak', name: '旅人の外套', slot: 'armor', stats: { vitality: 3, explore: 3 } },
  // 装飾品
  { id: 'ring', name: '銀の指輪', slot: 'accessory', stats: { luck: 3 } },
  { id: 'amulet', name: '護符', slot: 'accessory', stats: { vitality: 2, luck: 2 } },
  { id: 'compass', name: '古びた羅針盤', slot: 'accessory', stats: { explore: 4 } },
  { id: 'emblem', name: '戦士の紋章', slot: 'accessory', stats: { power: 3, vitality: 1 } },
  { id: 'charm', name: '四つ葉のお守り', slot: 'accessory', stats: { luck: 4 } },
];

export const SLOT_LABEL: Record<Slot, string> = { weapon: '武器', armor: '防具', accessory: '装飾品' };
export const SLOTS: Slot[] = ['weapon', 'armor', 'accessory'];

export interface RarityDef {
  id: Rarity;
  name: string;
  mult: number; // 基本性能倍率
  affixes: number; // ランダム追加効果数
  weight: number; // 基本出現重み
  sellMult: number;
}
export const RARITIES: Record<Rarity, RarityDef> = {
  common: { id: 'common', name: 'Common', mult: 1.0, affixes: 0, weight: 600, sellMult: 1 },
  uncommon: { id: 'uncommon', name: 'Uncommon', mult: 1.2, affixes: 1, weight: 260, sellMult: 2 },
  rare: { id: 'rare', name: 'Rare', mult: 1.45, affixes: 2, weight: 100, sellMult: 5 },
  epic: { id: 'epic', name: 'Epic', mult: 1.75, affixes: 3, weight: 32, sellMult: 12 },
  legendary: { id: 'legendary', name: 'Legendary', mult: 2.2, affixes: 4, weight: 8, sellMult: 30 },
};
export const RARITY_ORDER: Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];

export const RARITY_PREFIX: Record<Rarity, string[]> = {
  common: [''],
  uncommon: ['上質な', '頑丈な', '磨かれた'],
  rare: ['精霊の', '名匠の', '月光の'],
  epic: ['英雄の', '紅蓮の', '蒼穹の'],
  legendary: ['神話の', '竜王の', '星詠みの'],
};

export interface AffixDef {
  kind: AffixKind;
  label: string;
  percent: boolean;
  base: number; // ティア1での基本値
  perTier: number;
}
export const AFFIXES: AffixDef[] = [
  { kind: 'power', label: '戦闘力', percent: false, base: 2, perTier: 1.2 },
  { kind: 'explore', label: '探索力', percent: false, base: 2, perTier: 1.2 },
  { kind: 'vitality', label: '生命力', percent: false, base: 2, perTier: 1.2 },
  { kind: 'luck', label: '運', percent: false, base: 2, perTier: 1.0 },
  { kind: 'expRate', label: '獲得経験値', percent: true, base: 6, perTier: 1 },
  { kind: 'goldRate', label: '獲得ゴールド', percent: true, base: 6, perTier: 1 },
  { kind: 'greatRate', label: '大成功率', percent: true, base: 2, perTier: 0.4 },
  { kind: 'fatigueCut', label: '疲労軽減', percent: true, base: 8, perTier: 1 },
  { kind: 'huntBonus', label: '討伐スコア', percent: true, base: 8, perTier: 1.2 },
  { kind: 'gatherBonus', label: '採取スコア', percent: true, base: 8, perTier: 1.2 },
  { kind: 'escortBonus', label: '護衛スコア', percent: true, base: 8, perTier: 1.2 },
  { kind: 'ruinsBonus', label: '遺跡スコア', percent: true, base: 8, perTier: 1.2 },
];

// ---------- 施設 ----------
export interface FacilityDef {
  id: FacilityId;
  name: string;
  desc: string;
  baseCost: number;
  costGrowth: number;
  maxLevel: number;
}
export const FACILITIES: Record<FacilityId, FacilityDef> = {
  hq: { id: 'hq', name: 'ギルド本部', desc: '最大雇用人数が増える', baseCost: 500, costGrowth: 1.95, maxLevel: 10 },
  tavern: { id: 'tavern', name: '酒場', desc: '雇用候補の人数と質が上がる', baseCost: 300, costGrowth: 1.9, maxLevel: 10 },
  training: { id: 'training', name: '訓練場', desc: '獲得経験値が増える', baseCost: 350, costGrowth: 1.9, maxLevel: 10 },
  smithy: { id: 'smithy', name: '鍛冶屋', desc: '装備の強化上限と売却額が上がる', baseCost: 300, costGrowth: 1.9, maxLevel: 10 },
  barracks: { id: 'barracks', name: '宿舎', desc: '疲労回復と負傷治療が早くなる', baseCost: 250, costGrowth: 2.05, maxLevel: 10 },
  board: { id: 'board', name: '依頼掲示板', desc: '高難度の依頼と掲示数が解放される', baseCost: 400, costGrowth: 2.05, maxLevel: 10 },
};
export const FACILITY_IDS: FacilityId[] = ['hq', 'tavern', 'training', 'smithy', 'barracks', 'board'];

// ---------- 名前 ----------
export const GIVEN_NAMES = [
  'アルス', 'ベルク', 'カイン', 'ディラン', 'エルク', 'フィン', 'ガイル', 'ハルト', 'イアン', 'ジーク',
  'ケイト', 'リナ', 'ミラ', 'ネル', 'オリヴィア', 'ピア', 'ルーシェ', 'セラ', 'ティア', 'ユーナ',
  'ヴァイス', 'ローウェン', 'ザック', 'ノア', 'エマ', 'ソフィ', 'レオン', 'マルク', 'クララ', 'アイリス',
  'グレン', 'シオン', 'リーゼ', 'フレア', 'トーマ', 'ニコ', 'ラウル', 'エリカ', 'オルガ', 'バルド',
];
export const FAMILY_NAMES = [
  'ブラント', 'ヴェイル', 'アッシュ', 'ストーン', 'グレイ', 'ロウ', 'ハーヴ', 'ミスト', 'クロウ', 'フォルン',
  'リヒト', 'ベルン', 'ソール', 'ノルド', 'ウィンド', 'エッジ', 'モス', 'カーン', 'ダスク', 'レイン',
];

// ---------- バランス定数 ----------
export const BALANCE = {
  startGold: 1000,
  startAdventurers: 3,
  recruitRefreshSec: 180,
  boardRefreshSec: 30, // 空き枠の補充間隔
  boardRerollCost: 30,
  recruitRerollCost: 40,
  maxFatigueToDispatch: 80,
  fatigueRecoverPerMin: 12, // 宿舎Lv1
  injurySec: 90, // 宿舎Lv1
  logSize: 30,
  claimedIdsSize: 200,
};

export function rankFromValue(value: number, thresholds: number[]): Rank {
  let idx = 0;
  for (let i = 0; i < thresholds.length; i++) if (value >= thresholds[i]) idx = i;
  return RANKS[idx];
}
