import { describe, expect, it } from 'vitest';
import { claim, claimAll, dispatch, newGame, tick } from '../../src/game/game';
import { calcChance, generateQuest, outcomeFromRoll, partyMultiplier } from '../../src/game/quest';
import { mulberry32 } from '../../src/game/rng';
import { constRng, freshGame, mkAdv, mkCtx, mkQuest, T0, withQuest } from './helpers';

describe('初期状態', () => {
  it('仕様どおりの初期状態で開始する', () => {
    const s = freshGame();
    expect(s.gold).toBe(1000);
    expect(s.adventurers).toHaveLength(3);
    expect(new Set(s.adventurers.map((a) => a.job)).size).toBe(3);
    expect(Object.values(s.facilities).every((lv) => lv === 1)).toBe(true);
    expect(s.fame).toBe(0);
    expect(s.board.length).toBeGreaterThanOrEqual(4);
    expect(s.recruits.length).toBe(3);
  });

  it('開始直後から単独で挑める依頼がある', () => {
    const s = freshGame();
    const solo = s.board.filter((q) => q.recParty === 1);
    expect(solo.length).toBeGreaterThan(0);
    // 最低1人は、いずれかの依頼で50%以上の成功率を持つ
    const best = Math.max(...s.board.flatMap((q) => s.adventurers.map((a) => calcChance([a], q, s.inventory).success)));
    expect(best).toBeGreaterThanOrEqual(0.5);
  });
});

describe('依頼生成', () => {
  it('依頼は10秒〜5分、報酬・必要スコアは正の値', () => {
    const rng = mulberry32(11);
    for (let i = 0; i < 500; i++) {
      const tier = (i % 10) + 1;
      const q = generateQuest(rng, { id: `q${i}`, tier });
      expect(q.durationSec).toBeGreaterThanOrEqual(10);
      expect(q.durationSec).toBeLessThanOrEqual(300);
      expect(q.rewardGold).toBeGreaterThan(0);
      expect(q.rewardExp).toBeGreaterThan(0);
      expect(q.requirement).toBeGreaterThan(0);
      expect(q.maxParty).toBeGreaterThanOrEqual(q.recParty);
      expect(q.maxParty).toBeLessThanOrEqual(4);
    }
  });

  it('高ティアほど報酬と必要スコアが大きい', () => {
    const q1 = generateQuest(mulberry32(1), { id: 'a', tier: 1, type: 'hunt', recParty: 1, durationSec: 60 });
    const q5 = generateQuest(mulberry32(1), { id: 'b', tier: 5, type: 'hunt', recParty: 1, durationSec: 60 });
    expect(q5.rewardGold).toBeGreaterThan(q1.rewardGold);
    expect(q5.requirement).toBeGreaterThan(q1.requirement);
  });
});

describe('成功率計算', () => {
  it('成功率は5%〜97%、大成功率は成功率以下', () => {
    const adv = mkAdv('a1', 'warrior');
    for (const tier of [1, 3, 6, 10]) {
      const c = calcChance([adv], mkQuest({ tier, requirement: 20 * tier * tier }), []);
      expect(c.success).toBeGreaterThanOrEqual(0.05);
      expect(c.success).toBeLessThanOrEqual(0.97);
      expect(c.great).toBeLessThanOrEqual(c.success);
    }
  });

  it('メンバーが増えると成功率が上がる', () => {
    const q = mkQuest({ requirement: 60 });
    const one = calcChance([mkAdv('a1', 'warrior')], q, []);
    const two = calcChance([mkAdv('a1', 'warrior'), mkAdv('a22', 'mage')], q, []);
    expect(two.success).toBeGreaterThan(one.success);
  });

  it('依頼種別に応じて活躍する職業が変わる', () => {
    const w = mkAdv('a1', 'warrior');
    const s = mkAdv('a1', 'scout');
    const hunt = mkQuest({ type: 'hunt', requirement: 25 });
    const gather = mkQuest({ type: 'gather', requirement: 25 });
    expect(calcChance([w], hunt, []).score).toBeGreaterThan(calcChance([s], hunt, []).score);
    expect(calcChance([s], gather, []).score).toBeGreaterThan(calcChance([w], gather, []).score);
  });

  it('職業がばらけたパーティーにボーナス', () => {
    expect(partyMultiplier([mkAdv('a', 'warrior'), mkAdv('b', 'priest')])).toBeGreaterThan(
      partyMultiplier([mkAdv('a', 'warrior'), mkAdv('b', 'warrior')]),
    );
  });

  it('疲労があるとスコアが下がる', () => {
    const q = mkQuest();
    const fresh = mkAdv('a1');
    const tired = { ...fresh, fatigue: 80 };
    expect(calcChance([tired], q, []).score).toBeLessThan(calcChance([fresh], q, []).score);
  });

  it('乱数値から3段階の結果が決まる', () => {
    const ch = { success: 0.7, great: 0.2 };
    expect(outcomeFromRoll(0.1, ch)).toBe('great');
    expect(outcomeFromRoll(0.5, ch)).toBe('success');
    expect(outcomeFromRoll(0.9, ch)).toBe('failure');
  });
});

/** 依頼を1つ派遣して完了させる */
function runQuest(roll: number, opts: { members?: number } = {}) {
  let s = freshGame(3);
  const quest = mkQuest({ id: 'qx', durationSec: 30, maxParty: 3 });
  s = withQuest(s, quest);
  const ids = s.adventurers.slice(0, opts.members ?? 1).map((a) => a.id);
  const d = dispatch(s, 'qx', ids, { now: T0, rng: constRng(roll) });
  expect(d.ok).toBe(true);
  s = tick(d.state, mkCtx(T0 + 30_000));
  return { s, activeId: d.value!, ids, quest };
}

describe('依頼の開始・完了', () => {
  it('派遣すると冒険者は派遣中になり、掲示板から依頼が消える', () => {
    let s = withQuest(freshGame(), mkQuest({ id: 'qx' }));
    const id = s.adventurers[0].id;
    const res = dispatch(s, 'qx', [id], mkCtx());
    expect(res.ok).toBe(true);
    s = res.state;
    expect(s.adventurers.find((a) => a.id === id)!.status).toBe('questing');
    expect(s.board.find((q) => q.id === 'qx')).toBeUndefined();
    expect(s.active).toHaveLength(1);
    expect(s.active[0].endsAt).toBe(T0 + 30_000);
  });

  it('所要時間前は完了しない', () => {
    let s = withQuest(freshGame(), mkQuest({ id: 'qx' }));
    s = dispatch(s, 'qx', [s.adventurers[0].id], mkCtx()).state;
    s = tick(s, mkCtx(T0 + 29_999));
    expect(s.active[0].status).toBe('running');
    expect(claim(s, s.active[0].id, mkCtx()).ok).toBe(false);
  });

  it('所要時間経過で完了し、冒険者が帰還する', () => {
    const { s, ids } = runQuest(0.5);
    expect(s.active[0].status).toBe('completed');
    const adv = s.adventurers.find((a) => a.id === ids[0])!;
    expect(adv.status).not.toBe('questing');
    expect(adv.fatigue).toBeGreaterThan(0);
  });

  it('大成功: 報酬が増え、装備を必ず獲得', () => {
    const { s, quest } = runQuest(0);
    const r = s.active[0].result!;
    expect(r.outcome).toBe('great');
    expect(r.gold).toBeGreaterThan(quest.rewardGold);
    expect(r.items.length).toBeGreaterThanOrEqual(1);
  });

  it('失敗: 報酬は少なく装備なし、名声なし', () => {
    const { s, quest } = runQuest(0.999);
    const r = s.active[0].result!;
    expect(r.outcome).toBe('failure');
    expect(r.gold).toBeLessThan(quest.rewardGold);
    expect(r.items).toHaveLength(0);
    expect(r.fame).toBe(0);
  });

  it('報酬受領で資金・名声・経験値が加算される', () => {
    const { s, activeId, ids } = runQuest(0.3);
    const r = s.active[0].result!;
    const before = s.adventurers.find((a) => a.id === ids[0])!;
    const res = claim(s, activeId, mkCtx(T0 + 31_000));
    expect(res.ok).toBe(true);
    expect(res.state.gold).toBe(s.gold + r.gold);
    expect(res.state.fame).toBe(s.fame + r.fame);
    const after = res.state.adventurers.find((a) => a.id === ids[0])!;
    expect(after.level * 10000 + after.exp).toBeGreaterThan(before.level * 10000 + before.exp);
    expect(res.state.active).toHaveLength(0);
    expect(res.state.log[0].id).toBe(activeId);
  });

  it('パーティー派遣で全員に経験値', () => {
    const { s, activeId, ids } = runQuest(0.3, { members: 3 });
    const res = claim(s, activeId, mkCtx());
    for (const id of ids) {
      const a = res.state.adventurers.find((x) => x.id === id)!;
      expect(a.exp > 0 || a.level > 1).toBe(true);
    }
  });
});

describe('報酬の二重受領防止', () => {
  it('同じ派遣IDの報酬は一度しか受け取れない', () => {
    const { s, activeId } = runQuest(0.3);
    const first = claim(s, activeId, mkCtx());
    expect(first.ok).toBe(true);
    const second = claim(first.state, activeId, mkCtx());
    expect(second.ok).toBe(false);
    expect(second.state.gold).toBe(first.state.gold);
  });

  it('受領前の古い状態を復元しても受領済みIDで防止される', () => {
    const { s, activeId } = runQuest(0.3);
    const first = claim(s, activeId, mkCtx());
    // 受領済み状態に古い active を混入させても弾く
    const tampered = { ...first.state, active: s.active };
    const again = claim(tampered, activeId, mkCtx());
    expect(again.ok).toBe(false);
  });

  it('時間経過処理を何度呼んでも結果は1回しか発生しない', () => {
    const { s } = runQuest(0.3);
    const again = tick(tick(s, mkCtx(T0 + 60_000)), mkCtx(T0 + 120_000));
    expect(again.active).toHaveLength(1);
    expect(again.active[0].result).toEqual(s.active[0].result);
  });

  it('一括受領も各報酬1回のみ', () => {
    const { s } = runQuest(0.3);
    const a = claimAll(s, mkCtx());
    const b = claimAll(a.state, mkCtx());
    expect(a.reports).toHaveLength(1);
    expect(b.reports).toHaveLength(0);
    expect(b.state.gold).toBe(a.state.gold);
  });
});

describe('同一冒険者の重複派遣防止', () => {
  it('派遣中の冒険者は別依頼に派遣できない', () => {
    let s = withQuest(withQuest(freshGame(), mkQuest({ id: 'q1' })), mkQuest({ id: 'q2' }));
    const id = s.adventurers[0].id;
    s = dispatch(s, 'q1', [id], mkCtx()).state;
    const res = dispatch(s, 'q2', [id], mkCtx());
    expect(res.ok).toBe(false);
    expect(res.state.active).toHaveLength(1);
  });

  it('同じ冒険者を1パーティーに重複指定できない', () => {
    const s = withQuest(freshGame(), mkQuest({ id: 'q1', maxParty: 3 }));
    const id = s.adventurers[0].id;
    expect(dispatch(s, 'q1', [id, id], mkCtx()).ok).toBe(false);
  });

  it('負傷中・疲労過多の冒険者は派遣できない', () => {
    const base = withQuest(freshGame(), mkQuest({ id: 'q1' }));
    const injured = { ...base, adventurers: base.adventurers.map((a, i) => (i === 0 ? { ...a, status: 'injured' as const, injuredUntil: T0 + 1e6 } : a)) };
    expect(dispatch(injured, 'q1', [base.adventurers[0].id], mkCtx()).ok).toBe(false);
    const tired = { ...base, adventurers: base.adventurers.map((a, i) => (i === 0 ? { ...a, fatigue: 95 } : a)) };
    expect(dispatch(tired, 'q1', [base.adventurers[0].id], mkCtx()).ok).toBe(false);
  });

  it('最大人数を超えて派遣できない / 同じ依頼に二度派遣できない', () => {
    const s = withQuest(freshGame(), mkQuest({ id: 'q1', maxParty: 1 }));
    const ids = s.adventurers.map((a) => a.id);
    expect(dispatch(s, 'q1', ids.slice(0, 2), mkCtx()).ok).toBe(false);
    const once = dispatch(s, 'q1', [ids[0]], mkCtx());
    expect(dispatch(once.state, 'q1', [ids[1]], mkCtx()).ok).toBe(false);
  });
});

describe('オフライン時間経過', () => {
  it('長時間放置後の1回の処理で、複数の依頼が完了順に解決される', () => {
    let s = freshGame(4);
    s = withQuest(withQuest(s, mkQuest({ id: 'q1', durationSec: 20 })), mkQuest({ id: 'q2', durationSec: 200 }));
    const [a, b] = s.adventurers;
    s = dispatch(s, 'q1', [a.id], mkCtx()).state;
    s = dispatch(s, 'q2', [b.id], mkCtx()).state;
    // 1時間後に起動
    s = tick(s, mkCtx(T0 + 3_600_000));
    expect(s.active.every((x) => x.status === 'completed')).toBe(true);
    expect(s.active.map((x) => x.result!.completedAt).sort()).toEqual([T0 + 20_000, T0 + 200_000]);
    expect(s.lastTick).toBe(T0 + 3_600_000);
  });

  it('帰還後の放置時間分だけ疲労が回復する', () => {
    let s = withQuest(freshGame(5), mkQuest({ id: 'q1', durationSec: 60 }));
    const id = s.adventurers[0].id;
    s = dispatch(s, 'q1', [id], mkCtx()).state;
    const justDone = tick(s, mkCtx(T0 + 60_000));
    const later = tick(s, mkCtx(T0 + 60_000 + 10 * 60_000));
    const f1 = justDone.adventurers.find((a) => a.id === id)!.fatigue;
    const f2 = later.adventurers.find((a) => a.id === id)!.fatigue;
    expect(f1).toBeGreaterThan(0);
    expect(f2).toBe(0);
  });

  it('派遣中は疲労が回復しない', () => {
    let s = withQuest(freshGame(), mkQuest({ id: 'q1', durationSec: 300 }));
    s = { ...s, adventurers: s.adventurers.map((a) => ({ ...a, fatigue: 50 })) };
    const id = s.adventurers[0].id;
    s = dispatch(s, 'q1', [id], mkCtx()).state;
    s = tick(s, mkCtx(T0 + 100_000));
    expect(s.adventurers.find((a) => a.id === id)!.fatigue).toBe(50);
    expect(s.adventurers.find((a) => a.id !== id)!.fatigue).toBeLessThan(50);
  });

  it('負傷は期限経過で回復する', () => {
    const s0 = freshGame();
    const s = { ...s0, adventurers: s0.adventurers.map((a, i) => (i === 0 ? { ...a, status: 'injured' as const, injuredUntil: T0 + 50_000 } : a)) };
    expect(tick(s, mkCtx(T0 + 49_000)).adventurers[0].status).toBe('injured');
    expect(tick(s, mkCtx(T0 + 50_000)).adventurers[0].status).toBe('idle');
  });

  it('端末の時計が巻き戻っても壊れない', () => {
    const s = freshGame();
    const back = tick(s, mkCtx(T0 - 3_600_000));
    expect(back.lastTick).toBe(T0);
    expect(back.gold).toBe(s.gold);
  });

  it('派遣時に結果の乱数が確定する (再読み込みで結果が変わらない)', () => {
    let s = withQuest(freshGame(), mkQuest({ id: 'q1' }));
    s = dispatch(s, 'q1', [s.adventurers[0].id], mkCtx()).state;
    const a = tick(s, { now: T0 + 30_000, rng: mulberry32(1) });
    const b = tick(s, { now: T0 + 30_000, rng: mulberry32(999) });
    expect(a.active[0].result!.outcome).toBe(b.active[0].result!.outcome);
  });

  it('新規ゲーム生成は時間に依存して壊れない', () => {
    expect(newGame(mkCtx(0)).lastTick).toBe(0);
  });
});

describe('帰還報告 (Ver.0.2.0 演出用データ)', () => {
  it('報告に依頼種別・メンバー・獲得装備・レベルアップ前後の情報が含まれる', () => {
    const { s, activeId, ids, quest } = runQuest(0.01, { members: 2 });
    const r = claim(s, activeId, mkCtx(T0 + 31_000));
    expect(r.ok).toBe(true);
    const rep = r.value!;
    expect(rep.questType).toBe(quest.type);
    expect(rep.tier).toBe(quest.tier);
    expect(rep.memberIds).toEqual(ids);
    expect(rep.items?.length ?? 0).toBe(rep.itemNames.length);
    for (const lu of rep.levelUps) {
      expect(lu.id).toBeTruthy();
      expect(lu.level).toBeGreaterThan(lu.from!);
    }
  });
});
