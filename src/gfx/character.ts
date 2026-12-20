// ===== 冒険者スプライト: IDから決定的に外見を生成し、ポーズ別にドット絵を合成する =====
import type { Adventurer, Equipment, JobId, Rarity } from '../game/types';
import { createImage, drawGrid, hashStr, outline, rect, seeded, setPx, shade, type Color, type PixelImage } from './pixel';

export const OUTLINE = '#1a1210';

export const RARITY_COLOR: Record<Rarity, string> = {
  common: '#c8c2b6',
  uncommon: '#6fcf6a',
  rare: '#5aa7ff',
  epic: '#c27bff',
  legendary: '#ffae3d',
};

const SKINS = ['#f6d3b3', '#eec09a', '#d9a074', '#b57a52', '#8a5a3a', '#f1c8a8'];
const HAIRS = ['#2b1d16', '#5a3a22', '#a0662e', '#d9b25a', '#e8e0c8', '#8a2d22', '#2f3f6a', '#b04a6e', '#4a6a3a', '#c86a2a'];
const EYES = ['#2a6fb0', '#3a2a1a', '#3f7d3a', '#7a3aa0', '#a0302a', '#1f8a8a'];
const OUTFITS: Record<JobId, string[]> = {
  warrior: ['#8b2e2e', '#2e4f8b', '#4a5a2e', '#6a3a2a', '#3a3a4a'],
  mage: ['#3b3b8f', '#5a2a7a', '#1f5f6f', '#7a1f3a', '#2a2a3a'],
  scout: ['#3f6b3a', '#5a4a2a', '#2f4f4f', '#6b4a2a', '#4a3a5a'],
  priest: ['#e8e2d0', '#d8e0ea', '#efe3c0', '#e0d0e0'],
};
const ACCENTS: Record<JobId, string[]> = {
  warrior: ['#d9a441', '#c0c4cc', '#a83232'],
  mage: ['#d9a441', '#6fd0e0', '#e05a9a'],
  scout: ['#c0583a', '#d9b25a', '#6fa5d8'],
  priest: ['#d9a441', '#5a8ad8', '#c04a4a'],
};

export type HairStyle = 'short' | 'spiky' | 'long' | 'ponytail' | 'bob' | 'buzz';
const HAIR_STYLES: HairStyle[] = ['short', 'spiky', 'long', 'ponytail', 'bob', 'buzz'];

export interface Appearance {
  job: JobId;
  skin: string;
  hair: string;
  hairStyle: HairStyle;
  eye: string;
  outfit: string;
  accent: string;
  headgear: number; // 0 = なし
  beard: boolean;
  cape: boolean;
  blush: boolean;
}

/** 冒険者ID・名前から決定的に外見を生成 (セーブデータに保存しないため互換性に影響なし) */
export function appearanceOf(adv: Pick<Adventurer, 'id' | 'name' | 'job'>): Appearance {
  const r = seeded(hashStr(`${adv.id}|${adv.name}`));
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  return {
    job: adv.job,
    skin: pick(SKINS),
    hair: pick(HAIRS),
    hairStyle: pick(HAIR_STYLES),
    eye: pick(EYES),
    outfit: pick(OUTFITS[adv.job]),
    accent: pick(ACCENTS[adv.job]),
    headgear: r() < 0.55 ? 1 + Math.floor(r() * 2) : 0,
    beard: r() < 0.15,
    cape: r() < 0.35,
    blush: r() < 0.5,
  };
}

export type Pose = 'idle' | 'walk' | 'attack' | 'cast' | 'hurt' | 'cheer' | 'sit' | 'rest';

export interface WeaponLook {
  baseId: string;
  rarity: Rarity;
}

const JOB_DEFAULT_WEAPON: Record<JobId, string> = { warrior: 'sword', mage: 'staff', scout: 'dagger', priest: 'holyRod' };

export function weaponLookOf(adv: Adventurer, inventory: Equipment[]): WeaponLook {
  const w = inventory.find((i) => i.id === adv.equipment.weapon);
  return w ? { baseId: w.baseId, rarity: w.rarity } : { baseId: JOB_DEFAULT_WEAPON[adv.job], rarity: 'common' };
}

export function armorRarityOf(adv: Adventurer, inventory: Equipment[]): Rarity | null {
  const a = inventory.find((i) => i.id === adv.equipment.armor);
  return a ? a.rarity : null;
}

// ---------- 部位グリッド ----------
const HEAD = [
  '..SSSSSS..',
  '.SSSSSSSS.',
  'SSSSSSSSSS',
  'SSSSSSSSSS',
  'SSSSSSSSSS',
  'SSSSSSSSSS',
  'SSSSSSSSSS',
  '.SSSSSSSS.',
  '..SSSSSS..',
];

// 髪型 (頭グリッドの1行上から開始、列は頭と同じ)
const HAIR: Record<HairStyle, { dy: number; dx: number; g: string[] }> = {
  short: { dy: -1, dx: 0, g: ['..HHHHHH..', '.HHHHHHHH.', 'HHHHHHHHHH', 'HHHHHHHHhH', 'HHHH...H..', 'HHH.......', 'HH........', 'HH........'] },
  spiky: { dy: -3, dx: 0, g: ['..H..H.H..', '.HH.HHHHH.', 'HHHHHHHHHH', 'HHHHHHHHHH', 'HHHHHHHHHH', 'HHHHHHHHHH', 'HHHH.H.H..', 'HHH.......', 'HH........'] },
  long: { dy: -1, dx: 0, g: ['..HHHHHH..', '.HHHHHHHH.', 'HHHHHHHHHH', 'HHHHHHHHHH', 'HHHHH..H..', 'HHHH......', 'HHH.......', 'HHH.......', 'HHH.......', 'HHH.......', 'HH........', 'HH........'] },
  ponytail: { dy: -1, dx: -3, g: ['.....HHHHHH..', '....HHHHHHHH.', '...HHHHHHHHHH', '.hHHHHHHHHHhH', 'hHHHHHHH...H..', 'hHHHHH.......', '.hHHH........', '.hh.HH.......', '..h..........'] },
  bob: { dy: -1, dx: 0, g: ['..HHHHHH..', '.HHHHHHHH.', 'HHHHHHHHHH', 'HHHHHHHHHH', 'HHHHHH.H..', 'HHHH......', 'HHHH......', 'HHH.......', '.HH.......'] },
  buzz: { dy: 0, dx: 0, g: ['..hhhhhh..', '.hhhhhhhh.', 'hhhhhhhhhh', 'hhhh......', 'hh........'] },
};

// 職業別の頭装備 (variant 1, 2)
const HEADGEAR: Record<JobId, { dy: number; dx: number; g: string[] }[]> = {
  warrior: [
    { dy: -2, dx: 0, g: ['..MMMMMM..', '.MMMMMMMM.', 'MMMMMMMMMM', 'MmMMMMMMMM', 'mmmmmmmmmm', 'MM......M.', 'MM........'] },
    { dy: -5, dx: 0, g: ['...AAA....', '..AAAAA...', '...AAA....', '..MMMMMM..', '.MMMMMMMM.', 'MMMMMMMMMM', 'MmMMMMMMMM', 'mmmmmmmmmm', 'MM......M.'] },
  ],
  mage: [
    { dy: -9, dx: -1, g: ['........OO..', '.......OOO..', '......OOOO..', '.....OOOOO..', '....OOOOOO..', '....OOOOOOO.', '...OOOOOOOO.', '...AAAAAAAA.', 'OOOOOOOOOOOO'] },
    { dy: -7, dx: -1, g: ['.....OOO....', '....OOOOO...', '...OOOAOOO..', '...OOOOOOO..', '..OOOOOOOOO.', '..AAAAAAAAA.', 'OOOOOOOOOOOO'] },
  ],
  scout: [
    { dy: -1, dx: 0, g: ['..OOOOOO..', '.OOOOOOOO.', 'OOOOOOOOOO', 'OOOOOOOOoO', 'OOOO......', 'OOO.......', 'OOO.......', 'OOO.......', 'OO........'] },
    { dy: 1, dx: -2, g: ['..AAAAAAAAAA', 'AAAAAAAAAAAA', '.A..........'] },
  ],
  priest: [
    { dy: -5, dx: 1, g: ['...AA...', '..WAAW..', '.WWAAWW.', '.WWWWWW.', 'AAAAAAAA', 'WWWWWWWW'] },
    { dy: 1, dx: 0, g: ['AAAAAAAAAA'] },
  ],
};

const TORSO: Record<JobId, string[]> = {
  warrior: ['mMMMMMMm', 'OMMMMMMO', 'OOMMMMOO', 'OOOOOOOO', 'BBBBABBB', 'OOOOOOOO'],
  mage: ['.OOAAOO.', 'OOOAAOOO', 'OOOAAOOO', 'OOOAAOOO', 'oAAAAAAo', 'OOOOOOOO'],
  scout: ['.AAAAAA.', 'OOAALOOO', 'OOOLLOOO', 'OOOLLOOO', 'BBBBABBB', 'OOOOOOOO'],
  priest: ['.OOOOOO.', 'OOOAAOOO', 'OOAAAAOO', 'OOOAAOOO', 'AAAAAAAA', 'OOOOOOOO'],
};
const ROBE_SKIRT = ['OOOOOOOO', 'OOOOOOOOO', 'oOOOOOOOOo'];

// ---------- 武器 ----------
type Seg = { d: number; o: number[]; c: 'wood' | 'metal' | 'edge' | 'gem' | 'gold' | 'dark' | 'white' | 'string' };
const WEAPONS: Record<string, Seg[]> = {
  sword: [
    { d: 0, o: [0], c: 'wood' }, { d: 1, o: [0], c: 'wood' }, { d: 2, o: [-1, 0, 1], c: 'gold' },
    { d: 3, o: [0], c: 'metal' }, { d: 4, o: [0], c: 'metal' }, { d: 5, o: [0], c: 'metal' }, { d: 6, o: [0], c: 'metal' },
    { d: 7, o: [0], c: 'metal' }, { d: 8, o: [0], c: 'edge' },
  ],
  axe: [
    { d: -1, o: [0], c: 'wood' }, { d: 0, o: [0], c: 'wood' }, { d: 1, o: [0], c: 'wood' }, { d: 2, o: [0], c: 'wood' }, { d: 3, o: [0], c: 'wood' },
    { d: 4, o: [0, 1, 2], c: 'metal' }, { d: 5, o: [0, 1, 2, 3], c: 'metal' }, { d: 6, o: [0, 1, 2, 3], c: 'edge' }, { d: 7, o: [0, 1], c: 'metal' },
  ],
  staff: [
    { d: -3, o: [0], c: 'wood' }, { d: -2, o: [0], c: 'wood' }, { d: -1, o: [0], c: 'wood' }, { d: 0, o: [0], c: 'wood' }, { d: 1, o: [0], c: 'wood' },
    { d: 2, o: [0], c: 'wood' }, { d: 3, o: [0], c: 'wood' }, { d: 4, o: [0], c: 'wood' }, { d: 5, o: [0], c: 'wood' }, { d: 6, o: [-1, 1], c: 'wood' },
    { d: 7, o: [-1, 0, 1], c: 'gem' }, { d: 8, o: [0], c: 'gem' },
  ],
  wand: [
    { d: 0, o: [0], c: 'dark' }, { d: 1, o: [0], c: 'dark' }, { d: 2, o: [0], c: 'dark' }, { d: 3, o: [0], c: 'gold' }, { d: 4, o: [0], c: 'dark' }, { d: 5, o: [0], c: 'gem' },
  ],
  dagger: [
    { d: 0, o: [0], c: 'dark' }, { d: 1, o: [-1, 0, 1], c: 'gold' }, { d: 2, o: [0], c: 'metal' }, { d: 3, o: [0], c: 'metal' }, { d: 4, o: [0], c: 'edge' },
  ],
  bow: [
    { d: -4, o: [1], c: 'wood' }, { d: -3, o: [2], c: 'wood' }, { d: -2, o: [2], c: 'wood' }, { d: -1, o: [3], c: 'wood' }, { d: 0, o: [0, 3], c: 'wood' },
    { d: 1, o: [3], c: 'wood' }, { d: 2, o: [2], c: 'wood' }, { d: 3, o: [2], c: 'wood' }, { d: 4, o: [1], c: 'gem' },
    { d: -3, o: [1], c: 'string' }, { d: -2, o: [1], c: 'string' }, { d: -1, o: [1], c: 'string' }, { d: 1, o: [1], c: 'string' }, { d: 2, o: [1], c: 'string' }, { d: 3, o: [1], c: 'string' },
  ],
  mace: [
    { d: 0, o: [0], c: 'wood' }, { d: 1, o: [0], c: 'wood' }, { d: 2, o: [0], c: 'wood' }, { d: 3, o: [0], c: 'wood' },
    { d: 4, o: [-1, 0, 1], c: 'metal' }, { d: 5, o: [-2, -1, 0, 1, 2], c: 'metal' }, { d: 6, o: [-1, 0, 1], c: 'edge' }, { d: 7, o: [0], c: 'metal' },
  ],
  holyRod: [
    { d: -2, o: [0], c: 'white' }, { d: -1, o: [0], c: 'white' }, { d: 0, o: [0], c: 'white' }, { d: 1, o: [0], c: 'white' }, { d: 2, o: [0], c: 'white' },
    { d: 3, o: [0], c: 'white' }, { d: 4, o: [0], c: 'gold' }, { d: 5, o: [0], c: 'gold' }, { d: 6, o: [-1, 0, 1], c: 'gold' }, { d: 7, o: [0], c: 'gem' }, { d: 8, o: [0], c: 'gold' },
  ],
};

export function weaponPalette(rarity: Rarity) {
  const rc = RARITY_COLOR[rarity];
  const metal = rarity === 'legendary' ? '#f3c95a' : rarity === 'common' ? '#b8bcc4' : shade(mixColor('#c0c6d0', rc, 0.35), 0);
  return {
    wood: '#7a4a24', metal, edge: shade(metal, 0.45), gem: rc === '#c8c2b6' ? '#7fb8e0' : rc,
    gold: '#d9a441', dark: '#3a2a3a', white: '#efe8d8', string: '#d8d0b8',
  };
}

function mixColor(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (sh: number) => Math.round(((pa >> sh) & 255) + ((((pb >> sh) & 255) - ((pa >> sh) & 255)) * t));
  return `#${[16, 8, 0].map((s) => ch(s).toString(16).padStart(2, '0')).join('')}`;
}

/** 武器を手の位置から角度付きで描画 (角度0=真上、時計回り) */
export function drawWeapon(img: PixelImage, look: WeaponLook, hx: number, hy: number, angleDeg: number) {
  const segs = WEAPONS[look.baseId] ?? WEAPONS.sword;
  const pal = weaponPalette(look.rarity);
  const a = (angleDeg * Math.PI) / 180;
  const dx = Math.sin(a);
  const dy = -Math.cos(a);
  const px = Math.cos(a);
  const py = Math.sin(a);
  for (const s of segs) {
    for (const o of s.o) {
      setPx(img, hx + dx * s.d + px * o, hy + dy * s.d + py * o, pal[s.c]);
    }
  }
}

/** 武器の先端座標 (魔法エフェクト用) */
export function weaponTip(look: WeaponLook, hx: number, hy: number, angleDeg: number): [number, number] {
  const segs = WEAPONS[look.baseId] ?? WEAPONS.sword;
  const maxD = Math.max(...segs.map((s) => s.d));
  const a = (angleDeg * Math.PI) / 180;
  return [hx + Math.sin(a) * maxD, hy - Math.cos(a) * maxD];
}

// ---------- 合成 ----------
export const SPRITE_W = 26;
export const SPRITE_H = 30;
const OX = 5;
const OY = 9;

interface PoseSpec {
  hand: [number, number];
  angle: number;
  backHand: [number, number];
  bodyDy: number;
  bodyDx: number;
  legs: 'stand' | 'stepA' | 'stepB' | 'sit' | 'lie';
  eyes: 'open' | 'closed' | 'hurt';
}

export function poseSpec(pose: Pose, frame: number): PoseSpec {
  const f = frame;
  switch (pose) {
    case 'walk':
      return { hand: [11, 13 - (f % 2)], angle: 40, backHand: [3, 13], bodyDy: f % 2, bodyDx: 0, legs: f % 4 === 0 ? 'stepA' : f % 4 === 2 ? 'stepB' : 'stand', eyes: 'open' };
    case 'attack': {
      const k = f % 3;
      if (k === 0) return { hand: [8, 9], angle: -50, backHand: [3, 12], bodyDy: 0, bodyDx: -1, legs: 'stepB', eyes: 'open' };
      if (k === 1) return { hand: [14, 11], angle: 90, backHand: [4, 12], bodyDy: 0, bodyDx: 1, legs: 'stepA', eyes: 'open' };
      return { hand: [13, 14], angle: 140, backHand: [4, 13], bodyDy: 1, bodyDx: 1, legs: 'stepA', eyes: 'open' };
    }
    case 'cast':
      return { hand: [13, 10], angle: 20, backHand: [12, 11], bodyDy: f % 2, bodyDx: 0, legs: 'stand', eyes: f % 2 ? 'closed' : 'open' };
    case 'hurt':
      return { hand: [9, 13], angle: -30, backHand: [2, 12], bodyDy: 1, bodyDx: -1, legs: 'stepB', eyes: 'hurt' };
    case 'cheer':
      return { hand: [12, 5 + (f % 2)], angle: 10, backHand: [3, 5 + (f % 2)], bodyDy: 0, bodyDx: 0, legs: 'stand', eyes: f % 2 ? 'closed' : 'open' };
    case 'sit':
      return { hand: [11, 13], angle: 60, backHand: [3, 13], bodyDy: 3 + (f % 2 ? 0 : 0), bodyDx: 0, legs: 'sit', eyes: f % 7 === 6 ? 'closed' : 'open' };
    case 'rest':
      return { hand: [10, 14], angle: 100, backHand: [3, 14], bodyDy: 3, bodyDx: 0, legs: 'sit', eyes: 'closed' };
    default:
      return { hand: [11, 13 + (f % 2)], angle: 30, backHand: [3, 13 + (f % 2)], bodyDy: f % 2, bodyDx: 0, legs: 'stand', eyes: f % 9 === 8 ? 'closed' : 'open' };
  }
}

function line(img: PixelImage, x0: number, y0: number, x1: number, y1: number, c: Color, thick = 1) {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    const y = y0 + ((y1 - y0) * i) / n;
    for (let t = 0; t < thick; t++) setPx(img, x + t, y, c);
  }
}

export interface ComposeOptions {
  weapon?: WeaponLook | null;
  armorRarity?: Rarity | null;
  bandage?: boolean;
}

/** 冒険者1フレームのドット絵を合成 (右向き) */
export function composeCharacter(ap: Appearance, pose: Pose, frame: number, opt: ComposeOptions = {}): PixelImage {
  const img = createImage(SPRITE_W, SPRITE_H);
  const sp = poseSpec(pose, frame);
  const robe = ap.job === 'mage' || ap.job === 'priest';
  const outfit = ap.outfit;
  const accent = opt.armorRarity && opt.armorRarity !== 'common' && opt.armorRarity !== 'uncommon' ? RARITY_COLOR[opt.armorRarity] : ap.accent;
  const pal: Record<string, Color> = {
    S: ap.skin, H: ap.hair, h: shade(ap.hair, -0.3), O: outfit, o: shade(outfit, -0.3), A: accent,
    M: '#aab2bc', m: '#6c7480', B: '#4a3020', L: '#8a5a32', W: '#f1ece0', P: shade(outfit, -0.45),
  };
  const bx = OX + sp.bodyDx;
  const by = OY + sp.bodyDy;

  // マント (背面)
  if (ap.cape) {
    rect(img, bx + 2, by + 10, 2, 6 + (sp.legs === 'sit' ? -2 : 0), shade(ap.accent, -0.35));
    setPx(img, bx + 1, by + 14, shade(ap.accent, -0.35));
    setPx(img, bx + 1, by + 15, shade(ap.accent, -0.35));
  }

  // 脚
  const legY = OY + 15;
  const boots = '#3a2618';
  const pants = robe ? shade(outfit, -0.35) : pal.P as string;
  if (sp.legs === 'sit' || sp.legs === 'lie') {
    rect(img, bx + 5, by + 13, 7, 2, pants);
    rect(img, bx + 11, by + 13, 2, 3, boots);
  } else {
    const off = sp.legs === 'stepA' ? [-1, 1] : sp.legs === 'stepB' ? [1, -1] : [0, 0];
    rect(img, OX + 5 + off[0], legY, 2, 3, pants);
    rect(img, OX + 5 + off[0], legY + 3, 2, 1, boots);
    rect(img, OX + 9 + off[1], legY, 2, 3, pants);
    rect(img, OX + 9 + off[1], legY + 3, 3, 1, boots);
  }

  // 奥の腕
  const sleeveBack = shade(outfit, -0.35);
  line(img, bx + 5, by + 10, bx + sp.backHand[0], by + sp.backHand[1] - 1, sleeveBack, 2);
  setPx(img, bx + sp.backHand[0], by + sp.backHand[1], shade(ap.skin, -0.15));

  // 胴体
  drawGrid(img, TORSO[ap.job], pal, bx + 4, by + 9);
  if (robe && sp.legs !== 'sit') drawGrid(img, ROBE_SKIRT, pal, bx + 4 - 0, by + 15);
  if (ap.job === 'warrior') {
    setPx(img, bx + 3, by + 9, pal.M);
    setPx(img, bx + 12, by + 9, pal.M);
  }

  // 頭
  drawGrid(img, HEAD, pal, bx + 3, by);
  // 耳
  setPx(img, bx + 5, by + 5, shade(ap.skin, -0.18));
  // 目
  const ey = by + 4;
  if (sp.eyes === 'open') {
    for (const ex of [bx + 9, bx + 11]) {
      setPx(img, ex, ey, '#1c1414');
      setPx(img, ex, ey + 1, ap.eye);
    }
    setPx(img, bx + 9, ey, '#ffffff');
  } else if (sp.eyes === 'closed') {
    setPx(img, bx + 9, ey + 1, '#2a1a14');
    setPx(img, bx + 11, ey + 1, '#2a1a14');
  } else {
    setPx(img, bx + 9, ey, '#2a1a14'); setPx(img, bx + 10, ey + 1, '#2a1a14');
    setPx(img, bx + 11, ey, '#2a1a14');
  }
  if (ap.blush) setPx(img, bx + 10, by + 6, shade('#ff8a8a', -0.1));
  if (ap.beard) {
    rect(img, bx + 8, by + 7, 4, 1, ap.hair);
    rect(img, bx + 7, by + 6, 1, 2, ap.hair);
    rect(img, bx + 9, by + 8, 2, 1, ap.hair);
  } else {
    setPx(img, bx + 11, by + 7, shade(ap.skin, -0.3));
  }

  // 髪・頭装備
  const hair = HAIR[ap.hairStyle];
  const gear = ap.headgear ? HEADGEAR[ap.job][ap.headgear - 1] : null;
  const hidesHair = gear && ap.job === 'warrior';
  if (!hidesHair) drawGrid(img, hair.g, pal, bx + 3 + hair.dx, by + hair.dy);
  if (gear) drawGrid(img, gear.g, { ...pal, O: ap.job === 'scout' ? shade(outfit, -0.15) : outfit, W: '#f1ece0' }, bx + 3 + gear.dx, by + gear.dy);
  if (opt.bandage) {
    rect(img, bx + 3, by + 2, 10, 1, '#f4f0e6');
    setPx(img, bx + 6, by + 2, '#c03a3a');
  }

  // 手前の腕と武器
  const [hx, hy] = [bx + sp.hand[0], by + sp.hand[1]];
  if (opt.weapon) drawWeapon(img, opt.weapon, hx, hy, sp.angle);
  line(img, bx + 9, by + 10, hx, hy - 1, outfit, 2);
  setPx(img, hx, hy, ap.skin);
  setPx(img, hx + 1, hy, ap.skin);

  return outline(img, OUTLINE);
}

export function spriteKey(ap: Appearance, pose: Pose, frame: number, opt: ComposeOptions) {
  const spec = poseSpec(pose, frame);
  return `c|${ap.job}|${ap.skin}|${ap.hair}|${ap.hairStyle}|${ap.eye}|${ap.outfit}|${ap.accent}|${ap.headgear}|${ap.beard}|${ap.cape}|${ap.blush}|${pose}|${JSON.stringify(spec)}|${opt.weapon?.baseId}|${opt.weapon?.rarity}|${opt.armorRarity}|${opt.bandage}`;
}
