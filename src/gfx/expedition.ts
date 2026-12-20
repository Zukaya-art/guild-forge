// ===== 遠征シーン: 依頼中の移動・戦闘・採取・探索を時間から決定的に描画 =====
import type { ActiveQuest, QuestType } from '../game/types';
import { appearanceOf, composeCharacter, spriteKey, weaponTip, poseSpec, type Appearance, type Pose } from './character';
import { blit, drawChar, flame, glow, monsterCanvas, noise, pixelText, px, shadow, type CharLook, type Ctx } from './draw';
import { cachedCanvas, hashStr } from './pixel';
import { composeCart, composeChest, composeHerb, monsterFrames, monsterName, type MonsterKind } from './sprites';

export const EXP_H = 84;
const GROUND = 70;
const WALK_SPEED = 14; // px/s

export type EventKind = 'fight' | 'gather' | 'chest';
export interface ExpEvent {
  kind: EventKind;
  start: number; // 秒
  end: number;
  monster?: MonsterKind | 'bandit';
  boss?: boolean;
  tint?: string;
}

const HUNT_BOSSES: (MonsterKind | 'bandit')[] = ['goblin', 'wolf', 'slime', 'orc', 'skeleton', 'wyvern', 'serpent', 'golem', 'chimera', 'dragon'];
const HUNT_MINIONS: MonsterKind[] = ['slime', 'bat', 'goblin', 'wolf', 'skeleton'];

/** 依頼の展開 (イベントの時間配置) を決定的に生成 */
export function expeditionTimeline(aq: Pick<ActiveQuest, 'id' | 'quest' | 'startedAt' | 'endsAt'>): { total: number; events: ExpEvent[] } {
  const q = aq.quest;
  const total = Math.max(1, (aq.endsAt - aq.startedAt) / 1000);
  const h = hashStr(aq.id + q.id);
  const r = (i: number) => noise(h % 10000 + i * 13.37);
  const at = (a: number, b: number) => ({ start: a * total, end: b * total });
  const tierIdx = Math.min(9, q.tier - 1);
  const ev: ExpEvent[] = [];
  const minion = (i: number): MonsterKind => HUNT_MINIONS[Math.min(HUNT_MINIONS.length - 1, Math.floor(r(i) * Math.min(HUNT_MINIONS.length, 2 + tierIdx)))];
  switch (q.type) {
    case 'hunt': {
      const names = ['ゴブリンの巣穴掃討', '大狼の群れ退治', '沼地のスライム駆除', 'オーク斥候部隊の撃退', '墓所のスケルトン浄化', '岩山のワイバーン討伐', '湖の大蛇退治', '黒鉄ゴーレム破壊', '魔獣キマイラ討伐', '古竜の眷属討伐'];
      const idx = names.indexOf(q.name);
      const boss = HUNT_BOSSES[idx >= 0 ? idx : tierIdx];
      if (total >= 25) ev.push({ kind: 'fight', ...at(0.18, 0.36), monster: minion(1) });
      ev.push({ kind: 'fight', ...at(0.46, 0.64), monster: boss === 'dragon' ? 'wyvern' : minion(2) });
      ev.push({ kind: 'fight', ...at(0.74, 0.93), monster: boss, boss: true, tint: q.tier >= 7 && boss === 'golem' ? '#202040' : undefined });
      break;
    }
    case 'gather':
      ev.push({ kind: 'gather', ...at(0.14, 0.3) });
      if (total >= 20) ev.push({ kind: 'fight', ...at(0.4, 0.54), monster: (['slime', 'bat', 'mushroom'] as MonsterKind[])[Math.floor(r(3) * 3)] });
      ev.push({ kind: 'gather', ...at(0.62, 0.78) });
      ev.push({ kind: 'gather', ...at(0.84, 0.94) });
      break;
    case 'escort':
      ev.push({ kind: 'fight', ...at(0.3, 0.5), monster: r(4) < 0.5 ? 'bandit' : 'wolf' });
      if (total >= 20) ev.push({ kind: 'fight', ...at(0.66, 0.86), monster: q.tier >= 5 ? 'orc' : 'bandit', boss: q.tier >= 5 });
      break;
    case 'ruins': {
      const pool: MonsterKind[] = q.tier >= 6 ? ['ghost', 'golem', 'skeleton'] : ['bat', 'skeleton', 'ghost'];
      ev.push({ kind: 'fight', ...at(0.14, 0.3), monster: pool[Math.floor(r(5) * pool.length)] });
      if (total >= 20) ev.push({ kind: 'chest', ...at(0.38, 0.48) });
      ev.push({ kind: 'fight', ...at(0.56, 0.72), monster: r(6) < 0.3 ? 'mimic' : pool[Math.floor(r(7) * pool.length)] });
      ev.push({ kind: 'chest', ...at(0.82, 0.95), boss: true });
      break;
    }
  }
  return { total, events: ev };
}

export function expeditionStatus(aq: ActiveQuest, now: number): string {
  const { events } = expeditionTimeline(aq);
  const t = (now - aq.startedAt) / 1000;
  const e = events.find((x) => t >= x.start && t < x.end);
  if (!e) {
    if (t < (events[0]?.start ?? 0)) return '目的地へ向かっている';
    if (t > (events[events.length - 1]?.end ?? 0)) return 'ギルドへ帰還中';
    return '探索を続けている';
  }
  if (e.kind === 'fight') return `${e.monster === 'bandit' ? '盗賊' : monsterName(e.monster as MonsterKind)}と交戦中${e.boss ? '（強敵）' : ''}`;
  if (e.kind === 'gather') return '素材を採取している';
  return e.boss ? '秘宝の眠る部屋を調べている' : '宝箱を発見した';
}

const BANDIT: Appearance = { job: 'scout', skin: '#d9a074', hair: '#2b1d16', hairStyle: 'spiky', eye: '#a0302a', outfit: '#3a3030', accent: '#a03030', headgear: 2, beard: true, cape: false, blush: false };
const MERCHANT: Appearance = { job: 'priest', skin: '#eec09a', hair: '#a0662e', hairStyle: 'short', eye: '#3a2a1a', outfit: '#8a6a3a', accent: '#d9a441', headgear: 0, beard: true, cape: false, blush: true };

function npcCanvas(ap: Appearance, pose: Pose, frame: number) {
  const opt = { weapon: ap === BANDIT ? { baseId: 'dagger', rarity: 'common' as const } : null };
  return cachedCanvas(spriteKey(ap, pose, frame, opt), () => composeCharacter(ap, pose, frame, opt));
}

// ---------------- 背景 ----------------
function sky(ctx: Ctx, W: number, top: string, bottom: string) {
  const g = ctx.createLinearGradient(0, 0, 0, GROUND);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, GROUND);
}

function layer(W: number, scroll: number, factor: number, spacing: number, fn: (x: number, i: number) => void) {
  const off = (scroll * factor) % spacing;
  const base = Math.floor((scroll * factor) / spacing);
  for (let k = -1; k <= Math.ceil(W / spacing) + 1; k++) fn(k * spacing - off, base + k);
}

function drawBackground(ctx: Ctx, W: number, type: QuestType, tier: number, scroll: number, t: number) {
  if (type === 'hunt') {
    const stormy = tier >= 8;
    sky(ctx, W, stormy ? '#3a1a2a' : tier >= 5 ? '#5a7ab0' : '#6aaee8', stormy ? '#c05a3a' : '#cfe6f4');
    if (!stormy) {
      layer(W, scroll, 0.05, 70, (x, i) => { px(ctx, x + noise(i) * 30, 10 + noise(i * 3) * 14, 14, 3, '#ffffff'); px(ctx, x + 3 + noise(i) * 30, 8 + noise(i * 3) * 14, 7, 2, '#ffffff'); });
    }
    layer(W, scroll, 0.12, 48, (x, i) => {
      const h = 18 + noise(i * 2.1) * 16;
      ctx.fillStyle = stormy ? '#2a1418' : '#6a80a0';
      ctx.beginPath(); ctx.moveTo(x - 4, GROUND - 6); ctx.lineTo(x + 24, GROUND - 6 - h); ctx.lineTo(x + 52, GROUND - 6); ctx.fill();
      if (!stormy) px(ctx, x + 21, GROUND - 6 - h, 6, 3, '#e8eef4');
    });
    layer(W, scroll, 0.35, 36, (x, i) => {
      ctx.fillStyle = stormy ? '#3a2018' : '#4a8a3a';
      ctx.beginPath(); ctx.ellipse(x + 18, GROUND, 26, 8 + noise(i) * 6, 0, Math.PI, 0); ctx.fill();
    });
    px(ctx, 0, GROUND, W, EXP_H - GROUND, stormy ? '#4a2a1a' : '#5a9a3a');
    px(ctx, 0, GROUND, W, 1, stormy ? '#6a3a20' : '#7aba4a');
    layer(W, scroll, 1, 9, (x, i) => {
      const v = noise(i * 1.7);
      if (v > 0.5) px(ctx, x, GROUND - 2, 1, 2, stormy ? '#6a3a20' : '#3a7a2a');
      if (v > 0.85) px(ctx, x + 2, GROUND - 1, 2, 2, stormy ? '#ff6030' : ['#f0e060', '#f080a0', '#ffffff'][i % 3]);
      if (v < 0.15) px(ctx, x + 3, GROUND + 5 + (i % 3) * 3, 3, 1, '#4a7a2a');
    });
    if (stormy) for (let i = 0; i < 6; i++) px(ctx, (noise(i * 4) * W + t * 20) % W, 10 + ((noise(i) * 60 + t * 30) % 60), 1, 1, '#ff9040');
  } else if (type === 'gather') {
    sky(ctx, W, '#1a3a2a', '#4a7a4a');
    layer(W, scroll, 0.15, 22, (x, i) => {
      const h = 30 + noise(i) * 20;
      ctx.fillStyle = '#244a30';
      ctx.beginPath(); ctx.moveTo(x, GROUND - 4); ctx.lineTo(x + 11, GROUND - 4 - h); ctx.lineTo(x + 22, GROUND - 4); ctx.fill();
    });
    // 光の筋
    ctx.save(); ctx.globalAlpha = 0.12; ctx.fillStyle = '#fff4c0';
    layer(W, scroll, 0.2, 80, (x) => { ctx.beginPath(); ctx.moveTo(x + 20, 0); ctx.lineTo(x + 32, 0); ctx.lineTo(x + 52, GROUND); ctx.lineTo(x + 36, GROUND); ctx.fill(); });
    ctx.restore();
    layer(W, scroll, 0.5, 40, (x, i) => {
      px(ctx, x + 6, 0, 7, GROUND, '#4a3424');
      px(ctx, x + 6, 0, 2, GROUND, '#5e4430');
      ctx.fillStyle = '#2f6a38';
      ctx.beginPath(); ctx.ellipse(x + 10, 8 + noise(i) * 6, 18, 12, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3a7a40';
      ctx.beginPath(); ctx.ellipse(x + 6, 6 + noise(i) * 6, 10, 7, 0, 0, Math.PI * 2); ctx.fill();
    });
    px(ctx, 0, GROUND, W, EXP_H - GROUND, '#3a5a2a');
    px(ctx, 0, GROUND, W, 1, '#5a8a3a');
    layer(W, scroll, 1, 13, (x, i) => {
      const v = noise(i * 2.3);
      if (v > 0.7) { px(ctx, x, GROUND - 3, 3, 2, '#d84040'); px(ctx, x + 1, GROUND - 1, 1, 2, '#f0e0c0'); }
      else if (v > 0.35) px(ctx, x, GROUND - 2, 1, 2, '#2a5a2a');
      if (v < 0.2) px(ctx, x + 4, GROUND + 6, 2, 1, '#5a7a3a');
    });
    for (let i = 0; i < 5; i++) {
      const fx = (noise(i * 7) * W + Math.sin(t + i) * 6 - scroll * 0.6) % W;
      const fy = 20 + noise(i * 3) * 40 + Math.sin(t * 2 + i) * 3;
      if (Math.sin(t * 3 + i * 2) > 0) px(ctx, (fx + W) % W, fy, 1, 1, '#e0ff80');
    }
  } else if (type === 'escort') {
    sky(ctx, W, tier >= 6 ? '#e08a5a' : '#7ab8e8', tier >= 6 ? '#f4d0a0' : '#e4f0f4');
    layer(W, scroll, 0.08, 90, (x, i) => {
      if (noise(i) < 0.5) return;
      px(ctx, x + 10, GROUND - 22, 10, 8, '#7a8aa0'); px(ctx, x + 22, GROUND - 26, 6, 12, '#7a8aa0');
      px(ctx, x + 23, GROUND - 30, 4, 4, '#6a7a90'); px(ctx, x + 8, GROUND - 14, 26, 6, '#7a8aa0');
    });
    layer(W, scroll, 0.3, 30, (x, i) => {
      ctx.fillStyle = '#6aa04a';
      ctx.beginPath(); ctx.ellipse(x + 15, GROUND - 2, 20, 6 + noise(i) * 4, 0, Math.PI, 0); ctx.fill();
    });
    px(ctx, 0, GROUND - 2, W, EXP_H - GROUND + 2, '#7ab04a');
    px(ctx, 0, GROUND + 1, W, 8, '#b08a5a');
    px(ctx, 0, GROUND + 1, W, 1, '#c8a070');
    layer(W, scroll, 0.75, 16, (x) => { px(ctx, x, GROUND - 9, 2, 9, '#6a4a2a'); px(ctx, x - 8, GROUND - 7, 16, 1, '#8a6a3a'); px(ctx, x - 8, GROUND - 4, 16, 1, '#8a6a3a'); });
    layer(W, scroll, 1, 11, (x, i) => { if (noise(i * 3.3) > 0.6) px(ctx, x, GROUND + 3 + (i % 3) * 2, 2, 1, '#8a6a3a'); });
  } else {
    // 遺跡
    px(ctx, 0, 0, W, GROUND, '#1e1a22');
    layer(W, scroll, 0.3, 12, (x, i) => {
      for (let row = 0; row < 10; row++) {
        const v = noise(i * 7 + row * 3);
        px(ctx, x + (row % 2) * 6, row * 7, 11, 6, v > 0.6 ? '#2c2632' : '#26212c');
      }
    });
    layer(W, scroll, 0.6, 60, (x, i) => {
      px(ctx, x, 6, 12, GROUND - 6, '#3a343e');
      px(ctx, x, 6, 3, GROUND - 6, '#4a4450');
      px(ctx, x - 2, 4, 16, 4, '#4a4450');
      px(ctx, x - 2, GROUND - 4, 16, 4, '#4a4450');
      if (noise(i) > 0.4) {
        px(ctx, x + 4, 28, 4, 6, '#5a3a20');
        flame(ctx, x + 3, 28, 6, t + i, 7);
      }
    });
    px(ctx, 0, GROUND, W, EXP_H - GROUND, '#2e2a30');
    layer(W, scroll, 1, 16, (x, i) => {
      px(ctx, x, GROUND, 15, 6, noise(i) > 0.5 ? '#38343a' : '#332f36');
      px(ctx, x + 8, GROUND + 7, 15, 6, noise(i * 3) > 0.5 ? '#38343a' : '#332f36');
      if (noise(i * 9) > 0.8) px(ctx, x + 4, GROUND - 2, 3, 2, '#e8e4d4');
    });
  }
}

// ---------------- 本体 ----------------
export interface ExpeditionMember {
  id: string;
  job: string;
  look: CharLook;
}

export function drawExpedition(ctx: Ctx, W: number, aq: ActiveQuest, members: ExpeditionMember[], now: number) {
  const { events, total } = expeditionTimeline(aq);
  const t = Math.max(0, Math.min(total, (now - aq.startedAt) / 1000));
  const ft = (now - aq.startedAt) / 1000; // アニメーション用 (完了後も動く)
  // 経過した移動時間
  let walk = t;
  for (const e of events) walk -= Math.max(0, Math.min(t, e.end) - e.start);
  const scroll = walk * WALK_SPEED;
  const cur = events.find((e) => t >= e.start && t < e.end) ?? null;
  const walking = !cur;

  drawBackground(ctx, W, aq.quest.type, aq.quest.tier, scroll, ft);

  const n = members.length;
  const leadX = Math.min(W * 0.42, 70);
  const posX = (i: number) => leadX - i * 15;

  // 護衛対象の荷車
  if (aq.quest.type === 'escort') {
    const cx = posX(n) - 18;
    const cart = cachedCanvas(`cart|${walking ? Math.floor(ft * 6) % 2 : 0}`, () => composeCart(walking ? Math.floor(ft * 6) % 2 : 0));
    shadow(ctx, cx + 12, GROUND + 2, 26);
    blit(ctx, cart, cx, GROUND - 13);
    const mc = npcCanvas(MERCHANT, walking ? 'walk' : 'idle', Math.floor(ft * (walking ? 8 : 2)));
    shadow(ctx, cx + 30, GROUND + 1, 9);
    blit(ctx, mc, cx + 30 - mc.width / 2, GROUND + 1 - 27);
  }

  // イベント進行
  let attacker = -1;
  let phase = 0;
  let cycle = 0;
  let enemyTurn = false;
  let mx = W + 30;
  let my = GROUND;
  let hp = 1;
  let dead = false;
  if (cur && cur.kind === 'fight') {
    const f = (t - cur.start) / (cur.end - cur.start);
    const enter = Math.min(1, f / 0.12);
    mx = W - 10 - (W - 10 - (leadX + 34 + (cur.boss ? 6 : 0))) * easeOut(enter);
    hp = Math.max(0, 1 - Math.max(0, f - 0.12) / 0.78);
    dead = f > 0.9;
    const ct = ft - cur.start;
    cycle = Math.floor(ct / 0.75);
    phase = (ct % 0.75) / 0.75;
    if (enter >= 1 && !dead) {
      enemyTurn = cycle % 4 === 3;
      attacker = enemyTurn ? -1 : (cycle - Math.floor(cycle / 4)) % n;
    }
  }

  // 冒険者
  members.forEach((m, i) => {
    let x = posX(i);
    let pose: Pose = walking ? 'walk' : 'idle';
    let frame = Math.floor(ft * (walking ? 8 : 2) + i * 3);
    const hitByEnemy = enemyTurn && i === 0 && phase > 0.35 && phase < 0.7;
    if (cur?.kind === 'fight' && i === attacker) {
      if (m.job === 'mage' || m.job === 'priest' || m.look.weapon?.baseId === 'bow') {
        pose = m.look.weapon?.baseId === 'bow' ? 'attack' : 'cast';
        frame = m.look.weapon?.baseId === 'bow' ? (phase < 0.3 ? 0 : 1) : Math.floor(ft * 6);
      } else {
        pose = 'attack';
        frame = phase < 0.25 ? 0 : phase < 0.55 ? 1 : 2;
        const dash = phase < 0.25 ? phase / 0.25 : phase < 0.6 ? 1 : Math.max(0, 1 - (phase - 0.6) / 0.4);
        x += easeOut(dash) * Math.max(0, mx - 22 - x);
      }
    } else if (cur?.kind === 'fight' && dead) {
      pose = 'cheer';
      frame = Math.floor(ft * 4);
    } else if (cur?.kind === 'gather') {
      pose = i % 2 === 0 ? 'sit' : 'cast';
      frame = Math.floor(ft * 3 + i);
    } else if (cur?.kind === 'chest') {
      const f = (t - cur.start) / (cur.end - cur.start);
      pose = f > 0.5 ? 'cheer' : 'idle';
      frame = Math.floor(ft * 4 + i);
    }
    if (hitByEnemy) {
      pose = 'hurt';
      x -= 3;
    }
    const bob = pose === 'cheer' ? -Math.abs(Math.sin(ft * 8 + i)) * 3 : 0;
    shadow(ctx, x, GROUND + 1, 10);
    drawChar(ctx, m.look, pose, frame, x, GROUND + 1 + bob, false);
    if (hitByEnemy) {
      const dmg = 1 + Math.floor(noise(cycle * 3.1) * 9 * aq.quest.tier);
      pixelText(ctx, String(dmg), x, GROUND - 34 - (phase - 0.35) * 20, '#ff6050');
    }
    // 攻撃エフェクト
    if (cur?.kind === 'fight' && i === attacker && !dead) {
      const tx = mx;
      const ty = my - 10;
      const spec = poseSpec(pose, frame);
      const [tipX, tipY] = m.look.weapon ? weaponTip(m.look.weapon, spec.hand[0], spec.hand[1], spec.angle) : [spec.hand[0], spec.hand[1]];
      const sx = x - 13 + 5 + tipX;
      const sy = GROUND + 1 - 27 + 9 + tipY;
      if (m.job === 'mage') {
        if (phase < 0.55) {
          const p = phase / 0.55;
          const bx = sx + (tx - sx) * p;
          const by = sy + (ty - sy) * p - Math.sin(p * Math.PI) * 6;
          glow(ctx, bx, by, 8, '#ff8030', 0.7);
          px(ctx, bx - 2, by - 2, 4, 4, '#ffb040');
          px(ctx, bx - 1, by - 1, 2, 2, '#fff4c0');
          for (let k = 1; k < 4; k++) px(ctx, bx - k * 3 * (tx > sx ? 1 : -1), by + noise(k + cycle) * 2, 1, 1, '#ff6020');
        } else if (phase < 0.85) {
          const p = (phase - 0.55) / 0.3;
          glow(ctx, tx, ty, 16 * (1 - p) + 4, '#ff6020', 0.8 * (1 - p));
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2;
            px(ctx, tx + Math.cos(a) * p * 12, ty + Math.sin(a) * p * 10, 2, 2, k % 2 ? '#ffd060' : '#ff6020');
          }
        }
      } else if (m.job === 'priest') {
        // 回復の光
        for (let k = 0; k < 6; k++) {
          const px0 = posX(k % n) + (noise(k + cycle) - 0.5) * 10;
          const py0 = GROUND - 6 - ((phase * 30 + k * 7) % 26);
          px(ctx, px0, py0, 1, 3, '#a0ffb0');
          px(ctx, px0 - 1, py0 + 1, 3, 1, '#a0ffb0');
        }
        glow(ctx, posX(Math.floor(n / 2)), GROUND - 12, 26, '#80ff90', 0.25 * Math.sin(phase * Math.PI));
        if (phase > 0.3 && phase < 0.8) pixelText(ctx, `+${3 + Math.floor(noise(cycle) * 6 * aq.quest.tier)}`, posX(0), GROUND - 34 - phase * 8, '#80ff90');
      } else if (m.look.weapon?.baseId === 'bow') {
        if (phase > 0.25 && phase < 0.6) {
          const p = (phase - 0.25) / 0.35;
          const ax = sx + (tx - sx) * p;
          const ay = sy + (ty - sy) * p;
          px(ctx, ax - 5, ay, 6, 1, '#d8c8a0');
          px(ctx, ax, ay - 1, 1, 3, '#c0c4cc');
        }
      } else if (phase > 0.4 && phase < 0.65) {
        // 斬撃
        const p = (phase - 0.4) / 0.25;
        ctx.save();
        ctx.strokeStyle = '#ffffff';
        ctx.globalAlpha = 1 - p;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(tx - 4, ty, 9, -1.2 + p, 1.2 + p);
        ctx.stroke();
        ctx.restore();
      }
      // ダメージ数字
      const hitAt = m.job === 'mage' ? 0.55 : m.job === 'priest' ? 2 : m.look.weapon?.baseId === 'bow' ? 0.6 : 0.45;
      if (phase > hitAt && phase < hitAt + 0.45) {
        const crit = noise(cycle * 1.7 + i) > 0.82;
        const dmg = Math.floor((8 + noise(cycle + i) * 14) * (1 + aq.quest.tier * 0.8) * (crit ? 2 : 1));
        pixelText(ctx, crit ? `${dmg}!` : String(dmg), tx + 2, ty - 16 - (phase - hitAt) * 24, crit ? '#ffd040' : '#ffffff');
      }
    }
  });

  // 敵・イベント物
  if (cur?.kind === 'fight' && cur.monster) {
    const f = (t - cur.start) / (cur.end - cur.start);
    const hitFlash = attacker >= 0 && phase > 0.5 && phase < 0.62;
    const lunge = enemyTurn && phase > 0.2 && phase < 0.55 ? -Math.sin(((phase - 0.2) / 0.35) * Math.PI) * 10 : 0;
    const scale = cur.boss ? (W >= 170 || ['slime', 'goblin', 'wolf', 'skeleton', 'orc', 'serpent'].includes(cur.monster) ? 2 : 1) : 1;
    if (!dead) {
      if (cur.monster === 'bandit') {
        const c = npcCanvas(BANDIT, enemyTurn && phase > 0.2 && phase < 0.55 ? 'attack' : 'idle', enemyTurn ? Math.floor(phase * 3) : Math.floor(ft * 2));
        shadow(ctx, mx + lunge, GROUND + 1, 10);
        blit(ctx, c, mx + lunge - c.width / 2, GROUND + 1 - 27, true);
        my = GROUND;
      } else {
        const fr = Math.floor(ft * 3) % monsterFrames(cur.monster);
        const c = monsterCanvas(cur.monster, fr, hitFlash, cur.tint);
        const w = c.width * scale;
        const hgt = c.height * scale;
        const fly = cur.monster === 'bat' || cur.monster === 'ghost' ? -14 + Math.sin(ft * 3) * 3 : 0;
        shadow(ctx, mx + lunge, GROUND + 1, w * 0.8);
        blit(ctx, c, mx + lunge - w / 2, GROUND + 2 - hgt + fly, false, scale);
        my = GROUND - hgt / 2 + 8 + fly;
      }
      // HPバー
      const bw = cur.boss ? 30 : 20;
      px(ctx, mx - bw / 2 - 1, 6, bw + 2, 4, '#140e0c');
      px(ctx, mx - bw / 2, 7, bw, 2, '#4a1a1a');
      px(ctx, mx - bw / 2, 7, Math.round(bw * hp), 2, hp > 0.3 ? '#e04a3a' : '#ff9a30');
      if (cur.boss) pixelText(ctx, '!', mx - bw / 2 - 5, 5, '#ffd040');
    } else {
      // 撃破エフェクト
      const p = Math.min(1, (f - 0.9) / 0.1);
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        px(ctx, mx + Math.cos(a) * p * 16, GROUND - 10 + Math.sin(a) * p * 12, 2, 2, k % 2 ? '#ffffff' : '#ffd060');
      }
      glow(ctx, mx, GROUND - 10, 20, '#fff0a0', 0.5 * (1 - p));
      // コイン
      for (let k = 0; k < 4; k++) px(ctx, mx - 6 + k * 4, GROUND - 2 - Math.abs(Math.sin(ft * 6 + k)) * 6, 2, 2, '#ffd040');
    }
  } else if (cur?.kind === 'gather') {
    const f = (t - cur.start) / (cur.end - cur.start);
    for (let k = 0; k < 3; k++) {
      const hx = leadX + 16 + k * 14;
      const herb = cachedCanvas(`herb|${Math.floor(ft * 3 + k) % 2}`, () => composeHerb(Math.floor(ft * 3 + k) % 2));
      if (f < 0.25 + k * 0.25) {
        blit(ctx, herb, hx - 5, GROUND - 9);
        if (Math.sin(ft * 6 + k * 2) > 0.6) px(ctx, hx + noise(k + Math.floor(ft * 4)) * 8 - 4, GROUND - 12 - noise(k * 3 + Math.floor(ft * 4)) * 6, 1, 1, '#ffffa0');
      } else {
        const p = Math.min(1, (f - (0.25 + k * 0.25)) * 4);
        if (p < 1) {
          blit(ctx, herb, hx - 5, GROUND - 9 - p * 16);
          glow(ctx, hx, GROUND - 6 - p * 16, 8, '#c0ff80', 0.6 * (1 - p));
        }
      }
    }
  } else if (cur?.kind === 'chest') {
    const f = (t - cur.start) / (cur.end - cur.start);
    const open = f > 0.5;
    const cx = leadX + 24;
    const chest = cachedCanvas(`chest|${open}|${cur.boss ? 'epic' : 'common'}`, () => composeChest(open, cur.boss ? 'epic' : 'common'));
    shadow(ctx, cx + 8, GROUND + 1, 18);
    blit(ctx, chest, cx, GROUND + 1 - chest.height);
    if (open) {
      const p = Math.min(1, (f - 0.5) * 3);
      glow(ctx, cx + 8, GROUND - 10, 26, cur.boss ? '#c080ff' : '#ffe080', 0.6);
      ctx.save();
      ctx.globalAlpha = 0.35 * (1 - p * 0.5);
      ctx.fillStyle = cur.boss ? '#e0b0ff' : '#fff0a0';
      ctx.beginPath(); ctx.moveTo(cx + 3, GROUND - 6); ctx.lineTo(cx + 13, GROUND - 6); ctx.lineTo(cx + 22, 0); ctx.lineTo(cx - 6, 0); ctx.fill();
      ctx.restore();
      for (let k = 0; k < 5; k++) px(ctx, cx + 4 + k * 2, GROUND - 10 - ((ft * 20 + k * 5) % 20), 1, 1, '#ffffff');
    } else if (Math.sin(ft * 8) > 0.5) {
      pixelText(ctx, '?', leadX + 2, GROUND - 36, '#ffffff');
    }
  }

  // 遺跡の暗さ
  if (aq.quest.type === 'ruins') {
    const g = ctx.createRadialGradient(leadX - 10, GROUND - 14, 14, leadX - 10, GROUND - 14, W * 0.75);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.65)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, EXP_H);
  }
}

function easeOut(x: number) {
  return 1 - (1 - x) * (1 - x);
}

export function membersFor(aq: ActiveQuest, adventurers: { id: string; name: string; job: string }[], looks: (id: string) => CharLook | null): ExpeditionMember[] {
  const out: ExpeditionMember[] = [];
  for (const id of aq.members) {
    const a = adventurers.find((x) => x.id === id);
    const look = looks(id);
    if (a && look) out.push({ id, job: a.job, look });
  }
  return out;
}

export { appearanceOf };

/** 依頼カードに表示する代表スプライト */
export function questEmblem(q: { type: QuestType; name: string; tier: number }): { kind: 'monster'; monster: MonsterKind } | { kind: 'herb' | 'cart' | 'chest' } {
  if (q.type === 'hunt') {
    const names = ['ゴブリンの巣穴掃討', '大狼の群れ退治', '沼地のスライム駆除', 'オーク斥候部隊の撃退', '墓所のスケルトン浄化', '岩山のワイバーン討伐', '湖の大蛇退治', '黒鉄ゴーレム破壊', '魔獣キマイラ討伐', '古竜の眷属討伐'];
    const idx = names.indexOf(q.name);
    const m = HUNT_BOSSES[idx >= 0 ? idx : Math.min(9, q.tier - 1)];
    return { kind: 'monster', monster: m === 'bandit' ? 'goblin' : m };
  }
  if (q.type === 'gather') return { kind: 'herb' };
  if (q.type === 'escort') return { kind: 'cart' };
  return { kind: 'chest' };
}
