import { generateAdventurer } from '../../src/game/adventurer';
import { newGame, type Ctx } from '../../src/game/game';
import { generateQuest } from '../../src/game/quest';
import { mulberry32 } from '../../src/game/rng';
import type { GameState, JobId, Quest, QuestType } from '../../src/game/types';

export const T0 = 1_700_000_000_000;

export function mkCtx(now = T0, seed = 42): Ctx {
  return { now, rng: mulberry32(seed) };
}

/** 固定の値を返す乱数 */
export function constRng(v: number) {
  return () => v;
}

export function freshGame(seed = 1): GameState {
  return newGame(mkCtx(T0, seed));
}

export function mkQuest(over: Partial<Quest> & { type?: QuestType } = {}): Quest {
  const q = generateQuest(mulberry32(7), { id: over.id ?? 'qtest', tier: over.tier ?? 1, type: over.type ?? 'hunt', recParty: over.recParty ?? 1, durationSec: over.durationSec ?? 30 });
  return { ...q, ...over };
}

export function mkAdv(id: string, job: JobId = 'warrior', talent = 3) {
  return generateAdventurer(mulberry32(id.length * 97 + talent), { id, now: T0, job, talent });
}

/** 掲示板に任意の依頼を載せる */
export function withQuest(state: GameState, quest: Quest): GameState {
  return { ...state, board: [quest, ...state.board] };
}
