// ===== GUILD FORGE 型定義 =====

export type Rng = () => number;

export type JobId = 'warrior' | 'mage' | 'scout' | 'priest';
export type StatKey = 'power' | 'explore' | 'vitality' | 'luck';
export type Stats = Record<StatKey, number>;

export type AdventurerStatus = 'idle' | 'questing' | 'injured';
export type Rank = 'F' | 'E' | 'D' | 'C' | 'B' | 'A' | 'S';

export type QuestType = 'hunt' | 'gather' | 'escort' | 'ruins';
export type QuestOutcome = 'great' | 'success' | 'failure';

export type Slot = 'weapon' | 'armor' | 'accessory';
export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

export type FacilityId = 'hq' | 'tavern' | 'training' | 'smithy' | 'barracks' | 'board';

export type TraitId =
  | 'brave' | 'cautious' | 'lucky' | 'nightEye' | 'strongArm' | 'scholar'
  | 'sturdy' | 'lateBloomer' | 'prodigy' | 'greedy' | 'treasureHunter'
  | 'loyal' | 'tireless' | 'beastSlayer' | 'herbalist' | 'guardian' | 'relicSeeker' | 'teamPlayer';

export type AffixKind =
  | StatKey
  | 'expRate' | 'goldRate' | 'greatRate' | 'fatigueCut'
  | 'huntBonus' | 'gatherBonus' | 'escortBonus' | 'ruinsBonus';

export interface Affix {
  kind: AffixKind;
  value: number; // ステータス系は実数、率系は % 値
}

export interface Equipment {
  id: string;
  baseId: string;
  name: string;
  slot: Slot;
  rarity: Rarity;
  itemLevel: number; // 1..10 (依頼ティアに対応)
  stats: Partial<Stats>; // 基本性能 (個体差込み、強化前)
  affixes: Affix[];
  enhance: number; // 鍛冶屋による強化値
  affinity?: JobId; // 適性職業 (一致で基本性能 +20%)
  equippedBy?: string; // 冒険者ID
  createdAt: number;
}

export interface Adventurer {
  id: string;
  name: string;
  job: JobId;
  level: number;
  exp: number;
  talent: number; // 1..5
  growth: number; // 成長率 0.7..1.4
  baseStats: Stats; // Lv1時点
  traits: TraitId[];
  equipment: Partial<Record<Slot, string>>; // Equipment.id
  status: AdventurerStatus;
  fatigue: number; // 0..100
  injuredUntil?: number;
  questId?: string;
  hiredAt: number;
  questsDone: number;
}

export interface Quest {
  id: string;
  type: QuestType;
  name: string;
  tier: number; // 1..10
  requirement: number; // 必要スコア
  durationSec: number;
  rewardGold: number;
  rewardExp: number;
  rewardFame: number;
  maxParty: number;
  recParty: number;
  dropChance: number; // 装備ドロップ率 (0..1)
}

export interface ActiveQuest {
  id: string; // 派遣ID
  quest: Quest;
  members: string[];
  startedAt: number;
  endsAt: number;
  chance: { success: number; great: number };
  roll: number; // 派遣時点で確定した乱数 (リロード対策)
  status: 'running' | 'completed';
  result?: QuestResult;
}

export interface QuestResult {
  outcome: QuestOutcome;
  gold: number;
  exp: number; // 1人あたり
  fame: number;
  items: Equipment[];
  injured: string[];
  completedAt: number;
}

export interface Report {
  id: string;
  questName: string;
  outcome: QuestOutcome;
  gold: number;
  exp: number;
  itemNames: { name: string; rarity: Rarity }[];
  levelUps: { name: string; level: number; id?: string; from?: number }[];
  at: number;
  // Ver.0.2.0 で追加 (演出用、旧セーブには存在しない)
  questType?: QuestType;
  tier?: number;
  memberIds?: string[];
  items?: { id: string; baseId: string; name: string; rarity: Rarity; slot: Slot }[];
  fame?: number;
}

export type Facilities = Record<FacilityId, number>;

export interface GameState {
  version: number;
  gold: number;
  fame: number;
  adventurers: Adventurer[];
  recruits: Adventurer[];
  recruitsRefreshAt: number;
  board: Quest[];
  boardRefreshAt: number;
  active: ActiveQuest[];
  claimedIds: string[]; // 受領済み派遣ID (二重受領防止)
  inventory: Equipment[];
  facilities: Facilities;
  lastTick: number;
  createdAt: number;
  stats: { questsCompleted: number; greatSuccesses: number; goldEarned: number; itemsFound: number };
  log: Report[];
  nextId: number;
}

export type ActionResult<T = undefined> =
  | { ok: true; state: GameState; value?: T }
  | { ok: false; state: GameState; error: string };
