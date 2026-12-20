// ===== キャンバス描画ヘルパー =====
import type { Adventurer, Equipment } from '../game/types';
import { appearanceOf, armorRarityOf, composeCharacter, spriteKey, weaponLookOf, type Appearance, type Pose, type WeaponLook } from './character';
import { cachedCanvas } from './pixel';
import { composeMonster, type MonsterKind } from './sprites';

export type Ctx = CanvasRenderingContext2D;

export function px(ctx: Ctx, x: number, y: number, w: number, h: number, c: string) {
  ctx.fillStyle = c;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

export function blit(ctx: Ctx, img: HTMLCanvasElement, x: number, y: number, flip = false, scale = 1) {
  const w = img.width * scale;
  const h = img.height * scale;
  if (flip) {
    ctx.save();
    ctx.translate(Math.round(x) + w, Math.round(y));
    ctx.scale(-1, 1);
    ctx.drawImage(img, 0, 0, w, h);
    ctx.restore();
  } else {
    ctx.drawImage(img, Math.round(x), Math.round(y), w, h);
  }
}

export function shadow(ctx: Ctx, cx: number, cy: number, w: number) {
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(Math.round(cx), Math.round(cy), w / 2, Math.max(1.5, w / 6), 0, 0, Math.PI * 2);
  ctx.fill();
}

export interface CharLook {
  ap: Appearance;
  weapon: WeaponLook | null;
  armorRarity: ReturnType<typeof armorRarityOf>;
}

export function lookOf(adv: Adventurer, inventory: Equipment[]): CharLook {
  return { ap: appearanceOf(adv), weapon: weaponLookOf(adv, inventory), armorRarity: armorRarityOf(adv, inventory) };
}

export function charCanvas(look: CharLook, pose: Pose, frame: number, bandage = false) {
  const opt = { weapon: look.weapon, armorRarity: look.armorRarity, bandage };
  return cachedCanvas(spriteKey(look.ap, pose, frame, opt), () => composeCharacter(look.ap, pose, frame, opt));
}

/** 足元 (cx, footY) 基準でキャラクターを描画 */
export function drawChar(ctx: Ctx, look: CharLook, pose: Pose, frame: number, cx: number, footY: number, flip = false, bandage = false) {
  const c = charCanvas(look, pose, frame, bandage);
  blit(ctx, c, cx - c.width / 2, footY - 27, flip);
}

export function monsterCanvas(kind: MonsterKind, frame: number, flash = false, tint?: string) {
  return cachedCanvas(`m|${kind}|${frame}|${flash}|${tint}`, () => composeMonster(kind, frame, { flash, tint }));
}

// ---- ピクセル数字フォント (3x5) ----
const GLYPHS: Record<string, string[]> = {
  '0': ['111', '101', '101', '101', '111'], '1': ['010', '110', '010', '010', '111'], '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'], '4': ['101', '101', '111', '001', '001'], '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'], '7': ['111', '001', '010', '010', '010'], '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'], '+': ['000', '010', '111', '010', '000'], '!': ['010', '010', '010', '000', '010'],
  '-': ['000', '000', '111', '000', '000'], 'z': ['000', '111', '001', '010', '111'], 'Z': ['111', '001', '010', '100', '111'],
  '?': ['111', '001', '011', '000', '010'], '*': ['101', '010', '101', '000', '000'],
};

export function pixelText(ctx: Ctx, text: string, x: number, y: number, color: string, outline = '#140e0c') {
  let cx = Math.round(x - (text.length * 4 - 1) / 2);
  const cy = Math.round(y);
  for (const ch of text) {
    const g = GLYPHS[ch];
    if (g) {
      for (const pass of [0, 1]) {
        ctx.fillStyle = pass === 0 ? outline : color;
        for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) {
          if (g[j][i] !== '1') continue;
          if (pass === 0) ctx.fillRect(cx + i - 1, cy + j - 1, 3, 3);
          else ctx.fillRect(cx + i, cy + j, 1, 1);
        }
      }
    }
    cx += 4;
  }
}

/** 決定的ノイズ */
export function noise(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export function glow(ctx: Ctx, x: number, y: number, r: number, color: string, alpha: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();
}

/** 炎 (fx, 底辺y, 幅) */
export function flame(ctx: Ctx, x: number, y: number, w: number, t: number, h = w * 1.4) {
  const cols = ['#7a1a08', '#d8401a', '#f08a2a', '#ffd060', '#fff4c0'];
  for (let i = 0; i < w; i++) {
    const nh = h * (0.5 + 0.5 * Math.sin((i / w) * Math.PI)) * (0.7 + 0.3 * noise(Math.floor(t * 12) + i * 7.3));
    for (let k = 0; k < cols.length; k++) {
      const hh = nh * (1 - k * 0.2);
      if (hh <= 0) continue;
      const inset = k * 0.12 * w;
      if (i < inset || i > w - inset - 1) continue;
      px(ctx, x + i, y - hh, 1, hh, cols[k]);
    }
  }
}
