import { describe, expect, it } from 'vitest';
import { FACILITY_IDS } from '../../src/game/data';
import { facilityEffects, facilityLevelCap, guildRank, upgradeCost, upgradeFacility } from '../../src/game/facility';
import { dispatch, hire, rerollBoard, rerollRecruits, tick, topUp } from '../../src/game/game';
import { clearSave, deserialize, exportSave, importSave, loadGame, saveGame, serialize, SAVE_KEY, BACKUP_KEY } from '../../src/game/save';
import { freshGame, mkCtx, mkQuest, T0, withQuest } from './helpers';

class MemStorage {
  map = new Map<string, string>();
  getItem(k: string) { return this.map.get(k) ?? null; }
  setItem(k: string, v: string) { this.map.set(k, v); }
  removeItem(k: string) { this.map.delete(k); }
}

describe('施設強化', () => {
  it('ゴールドを消費してレベルが上がる', () => {
    const s = freshGame();
    for (const id of FACILITY_IDS) {
      const cost = upgradeCost(id, 1);
      const res = upgradeFacility({ ...s, gold: 10_000 }, id);
      expect(res.ok).toBe(true);
      expect(res.state.facilities[id]).toBe(2);
      expect(res.state.gold).toBe(10_000 - cost);
    }
  });

  it('資金不足では強化できない', () => {
    const s = { ...freshGame(), gold: 10 };
    const res = upgradeFacility(s, 'hq');
    expect(res.ok).toBe(false);
    expect(res.state.gold).toBe(10);
    expect(res.state.facilities.hq).toBe(1);
  });

  it('ギルドランクによってレベル上限がある', () => {
    let s = { ...freshGame(), gold: 1_000_000 };
    expect(facilityLevelCap('hq', 0)).toBe(2);
    s = upgradeFacility(s, 'hq').state;
    const blocked = upgradeFacility(s, 'hq');
    expect(blocked.ok).toBe(false);
    s = { ...s, fame: 100_000 };
    for (let i = 0; i < 20; i++) s = upgradeFacility(s, 'hq').state;
    expect(s.facilities.hq).toBe(10);
  });

  it('強化コストはレベルとともに上昇する', () => {
    expect(upgradeCost('tavern', 5)).toBeGreaterThan(upgradeCost('tavern', 1));
  });

  it('本部強化で雇用上限が増える', () => {
    let s = { ...freshGame(), gold: 100_000 };
    s = hire(s, s.recruits[0].id, mkCtx()).state;
    s = hire(s, s.recruits[0].id, mkCtx()).state;
    expect(hire(s, s.recruits[0].id, mkCtx()).ok).toBe(false);
    s = upgradeFacility(s, 'hq').state;
    expect(hire(s, s.recruits[0].id, mkCtx()).ok).toBe(true);
  });

  it('掲示板強化で依頼枠と最大難度が増え、補充される', () => {
    let s = { ...freshGame(), gold: 100_000 };
    const before = s.board.length;
    s = upgradeFacility(s, 'board').state;
    s = topUp(s, mkCtx());
    expect(s.board.length).toBe(before + 1);
    expect(facilityEffects.maxTier(2)).toBeGreaterThan(facilityEffects.maxTier(1));
  });

  it('ギルドランクは名声で上がる', () => {
    expect(guildRank(0)).toBe('F');
    expect(guildRank(100)).toBe('E');
    expect(guildRank(100_000)).toBe('S');
  });
});

describe('資金の不正なマイナス化防止', () => {
  it('どの消費アクションも資金不足なら拒否する', () => {
    const s = { ...freshGame(), gold: 0 };
    expect(rerollBoard(s, mkCtx()).ok).toBe(false);
    expect(rerollRecruits(s, mkCtx()).ok).toBe(false);
    expect(upgradeFacility(s, 'board').ok).toBe(false);
    expect(hire(s, s.recruits[0].id, mkCtx()).ok).toBe(false);
  });

  it('ちょうどの金額なら0Gになる', () => {
    const s = { ...freshGame(), gold: 30 };
    const res = rerollBoard(s, mkCtx());
    expect(res.ok).toBe(true);
    expect(res.state.gold).toBe(0);
  });

  it('セーブデータの負の資金はロード時に0へ補正される', () => {
    const s = { ...freshGame(), gold: -500 };
    expect(deserialize(serialize(s))!.gold).toBe(0);
  });
});

describe('セーブ・ロード', () => {
  it('保存した状態を完全に復元できる', () => {
    let s = withQuest(freshGame(), mkQuest({ id: 'q1' }));
    s = dispatch(s, 'q1', [s.adventurers[0].id], mkCtx()).state;
    const storage = new MemStorage();
    expect(saveGame(storage, s)).toBe(true);
    const loaded = loadGame(storage);
    expect(loaded).toEqual(s);
  });

  it('ロード後に時間経過処理を行うと依頼が完了する (アプリ再起動)', () => {
    let s = withQuest(freshGame(), mkQuest({ id: 'q1', durationSec: 60 }));
    s = dispatch(s, 'q1', [s.adventurers[0].id], mkCtx()).state;
    const storage = new MemStorage();
    saveGame(storage, s);
    const restored = tick(loadGame(storage)!, mkCtx(T0 + 10 * 60_000));
    expect(restored.active[0].status).toBe('completed');
  });

  it('データがなければ null', () => {
    expect(loadGame(new MemStorage())).toBeNull();
  });

  it('破損データは null を返しバックアップに退避', () => {
    const storage = new MemStorage();
    storage.setItem(SAVE_KEY, '{broken');
    expect(loadGame(storage)).toBeNull();
    expect(storage.getItem(BACKUP_KEY)).toBe('{broken');
  });

  it('別アプリ・未来バージョンのデータは拒否', () => {
    expect(deserialize(JSON.stringify({ app: 'other', version: 1, state: {} }))).toBeNull();
    expect(deserialize(JSON.stringify({ app: 'guild-forge', version: 999, state: freshGame() }))).toBeNull();
    expect(deserialize(JSON.stringify({ app: 'guild-forge', version: 1, state: { gold: 'x' } }))).toBeNull();
  });

  it('エクスポート文字列からインポートできる (日本語を含む)', () => {
    const s = freshGame();
    const code = exportSave(s);
    expect(importSave(code)).toEqual(s);
    expect(importSave('!!!invalid')).toBeNull();
  });

  it('削除できる', () => {
    const storage = new MemStorage();
    saveGame(storage, freshGame());
    clearSave(storage);
    expect(loadGame(storage)).toBeNull();
  });
});
