import { affixTotal, gainExp, generateAdventurer, hireCost } from './adventurer';
import { BALANCE, JOB_IDS, QUEST_TYPE_IDS, SAVE_VERSION } from './data';
import { generateEquipment, rollRarity, sellPrice } from './equipment';
import { facilityEffects, guildRank } from './facility';
import { initialFacilities } from './facility';
import {
  calcChance, generateQuest, injuryChance, injuryDurationMs, outcomeFromRoll, questFatigue,
} from './quest';
import { clamp, defaultRng, randInt } from './rng';
import type {
  ActionResult, ActiveQuest, Adventurer, Equipment, GameState, QuestResult, Report, Rng,
} from './types';

export const INVENTORY_LIMIT = 120;

export interface Ctx {
  now: number;
  rng: Rng;
}

export function ctx(now = Date.now(), rng: Rng = defaultRng): Ctx {
  return { now, rng };
}

/** 状態内のID採番 (draft を直接変更) */
function nextId(draft: GameState, prefix: string): string {
  const id = `${prefix}${draft.nextId.toString(36)}`;
  draft.nextId += 1;
  return id;
}

function fail<T = undefined>(state: GameState, error: string): ActionResult<T> {
  return { ok: false, state, error };
}

// ---------------- 初期化 ----------------

export function newGame(c: Ctx): GameState {
  const draft: GameState = {
    version: SAVE_VERSION,
    gold: BALANCE.startGold,
    fame: 0,
    adventurers: [],
    recruits: [],
    recruitsRefreshAt: 0,
    board: [],
    boardRefreshAt: 0,
    active: [],
    claimedIds: [],
    inventory: [],
    facilities: initialFacilities(),
    lastTick: c.now,
    createdAt: c.now,
    stats: { questsCompleted: 0, greatSuccesses: 0, goldEarned: 0, itemsFound: 0 },
    log: [],
    nextId: 1,
  };
  // 初期冒険者: 職業が重ならない3人 (才能2〜3)
  const jobs = [...JOB_IDS].sort(() => c.rng() - 0.5).slice(0, BALANCE.startAdventurers);
  for (const job of jobs) {
    draft.adventurers.push(generateAdventurer(c.rng, { id: nextId(draft, 'a'), now: c.now, job, talent: randInt(c.rng, 2, 3) }));
  }
  // 初期装備: 各自に Common の武器を1つ
  for (const adv of draft.adventurers) {
    const item = generateEquipment(c.rng, { id: nextId(draft, 'i'), tier: 1, now: c.now, rarity: 'common', slot: 'weapon' });
    item.equippedBy = adv.id;
    adv.equipment.weapon = item.id;
    draft.inventory.push(item);
  }
  fillRecruits(draft, c, true);
  fillBoard(draft, c, true);
  return draft;
}

function fillRecruits(draft: GameState, c: Ctx, full: boolean) {
  const count = facilityEffects.recruitCount(draft.facilities.tavern);
  if (full) draft.recruits = [];
  const quality = facilityEffects.recruitQuality(draft.facilities.tavern);
  while (draft.recruits.length < count) {
    draft.recruits.push(generateAdventurer(c.rng, { id: nextId(draft, 'a'), now: c.now, quality }));
  }
  draft.recruitsRefreshAt = c.now + BALANCE.recruitRefreshSec * 1000;
}

function fillBoard(draft: GameState, c: Ctx, full: boolean) {
  const slots = facilityEffects.boardSlots(draft.facilities.board);
  const maxTier = facilityEffects.maxTier(draft.facilities.board);
  if (full) draft.board = [];
  // 少なくとも1件は単独で挑める易しめの依頼を保証
  if (!draft.board.some((q) => q.recParty === 1 && q.tier <= Math.max(1, maxTier - 1))) {
    draft.board.push(generateQuest(c.rng, { id: nextId(draft, 'q'), tier: Math.max(1, maxTier - 1 - randInt(c.rng, 0, 1)), recParty: 1 }));
  }
  while (draft.board.length < slots) {
    const usedTypes = new Set(draft.board.map((q) => q.type));
    const unused = QUEST_TYPE_IDS.filter((t) => !usedTypes.has(t));
    const type = unused.length ? unused[Math.floor(c.rng() * unused.length)] : undefined;
    // 上位ティアほど出にくい
    const tier = clamp(maxTier - Math.floor(Math.pow(c.rng(), 0.8) * Math.min(maxTier, 4)), 1, maxTier);
    draft.board.push(generateQuest(c.rng, { id: nextId(draft, 'q'), tier, type }));
  }
  draft.board.sort((a, b) => a.tier - b.tier || a.durationSec - b.durationSec);
  draft.boardRefreshAt = c.now + BALANCE.boardRefreshSec * 1000;
}

// ---------------- 時間経過 ----------------

/**
 * 時間経過処理。オフライン復帰時もこの関数1回で正しく処理される。
 * - 完了時刻を過ぎた依頼を完了時刻順に解決
 * - 疲労回復・負傷回復
 * - 掲示板・酒場の更新
 */
export function tick(state: GameState, c: Ctx): GameState {
  const now = c.now;
  const draft: GameState = structuredClone(state);
  const from = Math.min(draft.lastTick, now);
  const freedAt = new Map<string, number>();

  const due = draft.active
    .filter((a) => a.status === 'running' && a.endsAt <= now)
    .sort((a, b) => a.endsAt - b.endsAt);
  for (const aq of due) {
    resolveQuest(draft, aq, c.rng);
    for (const id of aq.members) freedAt.set(id, aq.endsAt);
  }

  const recoverPerMs = (BALANCE.fatigueRecoverPerMin * facilityEffects.fatigueRecoveryMult(draft.facilities.barracks)) / 60000;
  for (const adv of draft.adventurers) {
    if (adv.status === 'questing') continue;
    const start = Math.max(from, freedAt.get(adv.id) ?? from);
    const elapsed = Math.max(0, now - start);
    if (adv.fatigue > 0 && elapsed > 0) {
      adv.fatigue = Math.max(0, Math.round((adv.fatigue - recoverPerMs * elapsed) * 10) / 10);
    }
    if (adv.status === 'injured' && (adv.injuredUntil ?? 0) <= now) {
      adv.status = 'idle';
      adv.injuredUntil = undefined;
    }
  }

  if (now >= draft.boardRefreshAt) fillBoard(draft, c, false);
  if (now >= draft.recruitsRefreshAt) fillRecruits(draft, c, true);
  draft.lastTick = Math.max(draft.lastTick, now);
  return draft;
}

function resolveQuest(draft: GameState, aq: ActiveQuest, rng: Rng) {
  const quest = aq.quest;
  const members = draft.adventurers.filter((a) => aq.members.includes(a.id));
  const outcome = outcomeFromRoll(aq.roll, aq.chance);
  const failed = outcome === 'failure';
  const mult = outcome === 'great' ? 1.6 : outcome === 'success' ? 1 : 0.15;
  const expMult = outcome === 'great' ? 1.5 : outcome === 'success' ? 1 : 0.4;
  const fameMult = outcome === 'great' ? 1.5 : outcome === 'success' ? 1 : 0;

  let goldBonus = 0;
  for (const m of members) {
    if (m.traits.includes('greedy')) goldBonus += 15;
    goldBonus += affixTotal(m, draft.inventory, 'goldRate');
  }
  const gold = Math.round(quest.rewardGold * mult * (1 + goldBonus / 100));
  const exp = Math.round(quest.rewardExp * expMult * (members.length > 1 ? 0.9 : 1));
  const fame = Math.round(quest.rewardFame * fameMult);

  // 装備ドロップ
  const items: Equipment[] = [];
  if (!failed) {
    const scouts = members.filter((m) => m.job === 'scout').length;
    const hunters = members.filter((m) => m.traits.includes('treasureHunter')).length;
    const chance = clamp(quest.dropChance * (1 + 0.15 * scouts + 0.3 * hunters), 0, 0.98);
    const rolls = outcome === 'great' ? 2 : 1;
    let boost = outcome === 'great' ? 1.5 : 1;
    if (quest.type === 'ruins' && members.some((m) => m.traits.includes('relicSeeker'))) boost *= 1.3;
    for (let i = 0; i < rolls; i++) {
      if (rng() < chance || (outcome === 'great' && i === 0)) {
        const rarity = rollRarity(rng, quest.tier, boost);
        items.push(generateEquipment(rng, { id: nextId(draft, 'i'), tier: quest.tier, now: aq.endsAt, rarity }));
      }
    }
  }

  // 疲労・負傷
  const injured: string[] = [];
  for (const m of members) {
    m.fatigue = clamp(m.fatigue + questFatigue(m, quest, members, draft.inventory, failed), 0, 100);
    m.questId = undefined;
    m.questsDone += 1;
    if (failed && rng() < injuryChance(m, quest, members)) {
      m.status = 'injured';
      m.injuredUntil = aq.endsAt + injuryDurationMs(quest, draft.facilities.barracks);
      injured.push(m.id);
    } else {
      m.status = 'idle';
    }
  }

  const result: QuestResult = { outcome, gold, exp, fame, items, injured, completedAt: aq.endsAt };
  aq.status = 'completed';
  aq.result = result;
}

// ---------------- 派遣 ----------------

export function dispatch(state: GameState, questId: string, memberIds: string[], c: Ctx): ActionResult<string> {
  const quest = state.board.find((q) => q.id === questId);
  if (!quest) return fail(state, '依頼が見つかりません');
  const ids = [...new Set(memberIds)];
  if (ids.length !== memberIds.length) return fail(state, '同じ冒険者を重複して選択しています');
  if (ids.length === 0) return fail(state, '冒険者を選択してください');
  if (ids.length > quest.maxParty) return fail(state, `この依頼は最大${quest.maxParty}人までです`);
  const busy = new Set(state.active.filter((a) => a.status === 'running').flatMap((a) => a.members));
  const members: Adventurer[] = [];
  for (const id of ids) {
    const adv = state.adventurers.find((a) => a.id === id);
    if (!adv) return fail(state, '冒険者が見つかりません');
    if (adv.status !== 'idle' || busy.has(id)) return fail(state, `${adv.name}は出発できません（${adv.status === 'injured' ? '負傷中' : '派遣中'}）`);
    if (adv.fatigue > BALANCE.maxFatigueToDispatch) return fail(state, `${adv.name}は疲労が激しく出発できません`);
    members.push(adv);
  }
  const chance = calcChance(members, quest, state.inventory);
  const draft: GameState = structuredClone(state);
  const aqId = nextId(draft, 'd');
  draft.active.push({
    id: aqId,
    quest,
    members: ids,
    startedAt: c.now,
    endsAt: c.now + quest.durationSec * 1000,
    chance: { success: chance.success, great: chance.great },
    roll: c.rng(),
    status: 'running',
  });
  draft.board = draft.board.filter((q) => q.id !== questId);
  for (const adv of draft.adventurers) {
    if (ids.includes(adv.id)) {
      adv.status = 'questing';
      adv.questId = aqId;
    }
  }
  return { ok: true, state: draft, value: aqId };
}

// ---------------- 報酬受領 ----------------

export function claim(state: GameState, activeId: string, c: Ctx): ActionResult<Report> {
  if (state.claimedIds.includes(activeId)) return fail(state, 'この報酬は受領済みです');
  const aq = state.active.find((a) => a.id === activeId);
  if (!aq) return fail(state, '依頼が見つかりません');
  if (aq.status !== 'completed' || !aq.result) return fail(state, 'まだ依頼が完了していません');
  const draft: GameState = structuredClone(state);
  const r = aq.result;
  draft.gold += r.gold;
  draft.fame += r.fame;
  draft.stats.goldEarned += r.gold;
  draft.stats.questsCompleted += r.outcome === 'failure' ? 0 : 1;
  if (r.outcome === 'great') draft.stats.greatSuccesses += 1;

  const levelUps: Report['levelUps'] = [];
  const trainingMult = facilityEffects.expMult(draft.facilities.training);
  draft.adventurers = draft.adventurers.map((adv) => {
    if (!aq.members.includes(adv.id)) return adv;
    let m = trainingMult * (1 + affixTotal(adv, draft.inventory, 'expRate') / 100);
    if (adv.traits.includes('scholar')) m *= 1.25;
    const res = gainExp(adv, r.exp * m);
    if (res.levelUps > 0) levelUps.push({ name: adv.name, level: res.adv.level, id: adv.id, from: adv.level });
    return res.adv;
  });

  // 倉庫上限を超えた分は自動売却
  let autoSold = 0;
  for (const item of r.items) {
    if (draft.inventory.length < INVENTORY_LIMIT) {
      draft.inventory.push(item);
    } else {
      autoSold += sellPrice(item, draft.facilities.smithy);
    }
  }
  draft.gold += autoSold;
  draft.stats.itemsFound += r.items.length;

  draft.active = draft.active.filter((a) => a.id !== activeId);
  draft.claimedIds = [...draft.claimedIds, activeId].slice(-BALANCE.claimedIdsSize);
  const report: Report = {
    id: activeId,
    questName: aq.quest.name,
    outcome: r.outcome,
    gold: r.gold + autoSold,
    exp: r.exp,
    itemNames: r.items.map((i) => ({ name: i.name, rarity: i.rarity })),
    levelUps,
    at: c.now,
    questType: aq.quest.type,
    tier: aq.quest.tier,
    memberIds: [...aq.members],
    items: r.items.map((i) => ({ id: i.id, baseId: i.baseId, name: i.name, rarity: i.rarity, slot: i.slot })),
    fame: r.fame,
  };
  draft.log = [report, ...draft.log].slice(0, BALANCE.logSize);
  return { ok: true, state: draft, value: report };
}

export function claimAll(state: GameState, c: Ctx): { state: GameState; reports: Report[] } {
  let s = state;
  const reports: Report[] = [];
  for (const aq of state.active.filter((a) => a.status === 'completed')) {
    const res = claim(s, aq.id, c);
    if (res.ok) {
      s = res.state;
      if (res.value) reports.push(res.value);
    }
  }
  return { state: s, reports };
}

// ---------------- 雇用 ----------------

export function hire(state: GameState, recruitId: string, c: Ctx): ActionResult {
  const recruit = state.recruits.find((r) => r.id === recruitId);
  if (!recruit) return fail(state, '候補者が見つかりません');
  const max = facilityEffects.maxRoster(state.facilities.hq);
  if (state.adventurers.length >= max) return fail(state, `雇用上限(${max}人)に達しています`);
  const cost = hireCost(recruit);
  if (state.gold < cost) return fail(state, 'ゴールドが足りません');
  return {
    ok: true,
    state: {
      ...state,
      gold: state.gold - cost,
      adventurers: [...state.adventurers, { ...recruit, hiredAt: c.now, status: 'idle' }],
      recruits: state.recruits.filter((r) => r.id !== recruitId),
    },
  };
}

export function dismiss(state: GameState, advId: string): ActionResult {
  const adv = state.adventurers.find((a) => a.id === advId);
  if (!adv) return fail(state, '冒険者が見つかりません');
  if (adv.status === 'questing') return fail(state, '派遣中の冒険者は解雇できません');
  if (state.adventurers.length <= 1) return fail(state, '最後の1人は解雇できません');
  return {
    ok: true,
    state: {
      ...state,
      adventurers: state.adventurers.filter((a) => a.id !== advId),
      inventory: state.inventory.map((i) => (i.equippedBy === advId ? { ...i, equippedBy: undefined } : i)),
    },
  };
}

export function rerollRecruits(state: GameState, c: Ctx): ActionResult {
  if (state.gold < BALANCE.recruitRerollCost) return fail(state, 'ゴールドが足りません');
  const draft: GameState = structuredClone(state);
  draft.gold -= BALANCE.recruitRerollCost;
  fillRecruits(draft, c, true);
  return { ok: true, state: draft };
}

export function rerollBoard(state: GameState, c: Ctx): ActionResult {
  if (state.gold < BALANCE.boardRerollCost) return fail(state, 'ゴールドが足りません');
  const draft: GameState = structuredClone(state);
  draft.gold -= BALANCE.boardRerollCost;
  fillBoard(draft, c, true);
  return { ok: true, state: draft };
}

/** 施設強化後など、掲示板・酒場を新しい枠数に合わせて補充 */
export function topUp(state: GameState, c: Ctx): GameState {
  const draft: GameState = structuredClone(state);
  const boardSlots = facilityEffects.boardSlots(draft.facilities.board);
  const recruitSlots = facilityEffects.recruitCount(draft.facilities.tavern);
  if (draft.board.length < boardSlots) {
    const keepRefresh = draft.boardRefreshAt;
    fillBoard(draft, c, false);
    draft.boardRefreshAt = keepRefresh;
  }
  if (draft.recruits.length < recruitSlots) {
    const keepRefresh = draft.recruitsRefreshAt;
    fillRecruits(draft, c, false);
    draft.recruitsRefreshAt = keepRefresh;
  }
  return draft;
}

export function guildInfo(state: GameState) {
  return {
    rank: guildRank(state.fame),
    maxRoster: facilityEffects.maxRoster(state.facilities.hq),
  };
}
