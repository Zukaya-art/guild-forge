// ===== 魔物・アイテムアイコン・小物のドット絵 =====
import type { Rarity } from '../game/types';
import { RARITY_COLOR, weaponPalette } from './character';
import { createImage, drawGrid, flipImage, outline, shade, type Color, type PixelImage } from './pixel';

const OUT = '#140e0c';

// ---------------- 魔物 (左向きで定義) ----------------
export type MonsterKind =
  | 'slime' | 'goblin' | 'orc' | 'wolf' | 'skeleton' | 'bat' | 'golem' | 'ghost'
  | 'mushroom' | 'wyvern' | 'serpent' | 'chimera' | 'dragon' | 'mimic';

interface MonsterDef {
  grid: string[];
  pal: Record<string, string>;
  frames?: string[][]; // 追加フレーム
  scale?: number;
  name: string;
}

const MONSTERS: Record<MonsterKind, MonsterDef> = {
  slime: {
    name: 'スライム',
    pal: { G: '#4fb35a', g: '#2f7a3a', h: '#b8f0a0', E: '#ffffff', k: '#10200f' },
    grid: ['....GGGG....', '..GGGGGGGG..', '.GGhGGGGGGG.', '.GkEGGkEGGG.', 'GGkEGGkEGGGG', 'GGGGGGGGGGGG', 'GGGgGGGGGGgG', '.gggggggggg.'],
    frames: [['............', '....GGGG....', '..GGhGGGGG..', '.GkEGGkEGGG.', 'GGkEGGkEGGGG', 'GGGGGGGGGGGG', 'GGGgGGGGGGgG', 'gggggggggggg']],
  },
  goblin: {
    name: 'ゴブリン',
    pal: { G: '#7aa84a', g: '#4f7030', E: '#f0e04a', k: '#1a1a0a', w: '#f4f0e0', C: '#7a5030', W: '#8a5a30' },
    grid: ['G.........G', 'GG.GGGGG.GG', '.GGGGGGGGG.', '.GkEGGkEGG.', '.GGGGGGGGG.', '..GwwwwGG..', '...GGGGG...', 'W.CCCCCCC..', 'WGCCCCCCCG.', 'W..CCCCC.G.', '...CCCCC...', '...GG.GG...', '..ggg.ggg..'],
    frames: [['G.........G', 'GG.GGGGG.GG', '.GGGGGGGGG.', '.GkEGGkEGG.', '.GGGGGGGGG.', '..GwwwwGG..', 'W..GGGGG...', 'WGCCCCCCC..', 'W.CCCCCCCG.', '...CCCCC.G.', '...CCCCC...', '..GG..GG...', '.ggg..ggg..']],
  },
  orc: {
    name: 'オーク',
    scale: 1,
    pal: { G: '#8a9a5a', g: '#5a6a3a', E: '#ff5030', k: '#1a1a0a', w: '#f4f0e0', C: '#5a3a2a', M: '#a0a8b0', W: '#6a4a2a' },
    grid: ['...GGGGGG....', '..GGGGGGGG...', '.GkEGGGkEGG..', '.GGGGGGGGGG..', '.GwGGGGGwGG..', '..GGGGGGGG...', 'MMMCCCCCCCGG.', 'MMGCCMMCCCGGG', 'MM.CCCCCCC.GG', 'W..CCCCCCC...', 'W..CCC.CCC...', '...GGG.GGG...', '..ggg..ggg...'],
  },
  wolf: {
    name: '大狼',
    pal: { G: '#7a7a8a', g: '#4a4a5a', E: '#ffd040', k: '#101018', w: '#f4f0e0', h: '#a8a8b8' },
    grid: ['.gg.............', 'gGGg............', 'GGGGG.......g...', 'kEGGGGGGGGGGGg..', 'GGGGGhhhhhGGGGg.', 'wwGGGGGGGGGGGG..', '.GGGGGGGGGGGGG..', '..GG.GG...GG.GG.', '..GG.GG...GG.GG.', '.gg.gg...gg.gg..'],
    frames: [['.gg.............', 'gGGg............', 'GGGGG.......g...', 'kEGGGGGGGGGGGg..', 'GGGGGhhhhhGGGGg.', 'wwGGGGGGGGGGGG..', '.GGGGGGGGGGGGG..', '.GG...GG.GG...GG', 'GG....GG.GG...GG', 'g....gg.gg...gg.']],
  },
  skeleton: {
    name: 'スケルトン',
    pal: { W: '#e8e4d4', w: '#a8a494', k: '#201810', R: '#c03030', M: '#9aa0a8' },
    grid: ['..WWWWW...', '.WWWWWWW..', '.WkkWkkW..', '.WkRWkRW..', '.WWWWWWW..', '..WkWkW...', 'M..WWW....', 'M.WWWWW.W.', 'MW.WwW.W..', 'M..WWW....', '..WWWWW...', '..W...W...', '..W...W...', '.WW..WW...'],
  },
  bat: {
    name: 'コウモリ',
    pal: { G: '#5a3a6a', g: '#3a2448', E: '#ff4040', w: '#ffffff' },
    grid: ['G..........G', 'GG..G..G..GG', 'GGG.GGGG.GGG', 'GGGGGEEGGGGG', '.GGGGGGGGGG.', '..G..GG..G..', '.....w.w....'],
    frames: [['............', '....G..G....', '...GGGGGG...', '.GGGGEEGGGG.', 'GGGGGGGGGGGG', 'G.G..GG..G.G', '.....w.w....']],
  },
  golem: {
    name: 'ゴーレム',
    scale: 1,
    pal: { S: '#7a7068', s: '#4a4440', E: '#60f0ff', m: '#5a8a4a' },
    grid: ['.....SSSSS......', '....SSSSSSS.....', '....SEESSSS.....', '....SSSSSSS.....', '..SSSSSSSSSSS...', '.SSSSsSSSSsSSS..', 'SSSSSSSmSSSSSSS.', 'SSS.SSSSSSS.SSS.', 'SSS.SSSsSSS.SSS.', 'SSS.SSSSSmS.SSS.', 'sSs.SSSSSSS.sSs.', '....SSS.SSS.....', '....SSS.SSS.....', '...SSSS.SSSS....'],
  },
  ghost: {
    name: 'ゴースト',
    pal: { W: '#d8e8f8', k: '#203040', b: '#9ab8d8' },
    grid: ['...WWWW...', '..WWWWWW..', '.WWWWWWWW.', '.WkkWkkWW.', '.WkkWkkWW.', '.WWWWWWWW.', '.WWWkkWWW.', '.WWWWWWWb.', '.WWWWWWWW.', '.W.WW.WW.W', '...b..b...'],
    frames: [['...WWWW...', '..WWWWWW..', '.WWWWWWWW.', '.WkkWkkWW.', '.WkkWkkWW.', '.WWWWWWWW.', '.WWWkkWWW.', '.WWWWWWWb.', '.WWWWWWWW.', 'W.WW.WW.W.', '..b..b....']],
  },
  mushroom: {
    name: 'キノコ',
    pal: { R: '#c84040', W: '#f4ecd8', S: '#ecdcb8', k: '#201810', w: '#ffffff' },
    grid: ['...RRRR...', '.RRWRRRWR.', 'RRRRRRRRRR', 'RWRRRRWRRR', '.RRRRRRRR.', '..SSSSSS..', '..SkSSkS..', '..SSSSSS..', '..SSwwSS..', '...S..S...', '..SS..SS..'],
  },
  wyvern: {
    name: 'ワイバーン',
    scale: 1,
    pal: { G: '#4a8a5a', g: '#2a5a3a', E: '#ffe040', w: '#f4f0e0', W: '#7ab87a', k: '#101010' },
    grid: ['.........WW.........', '........WWWW......W.', '..GG...WWWWWW...WW..', '.GkEG.WWWWWWWWWWW...', 'GGGGGGGWWWWWWWW.....', 'wwGGGGGGGGGGGG......', '..GGGGGGGGGGGGGG....', '.....GGGGGGGGGGGGg..', '.....GG...GG....ggg.', '....gg...gg.........'],
  },
  serpent: {
    name: '大蛇',
    pal: { G: '#3a7aa0', g: '#2a5070', E: '#ffd040', k: '#101010', h: '#8ac8e0', R: '#e04040' },
    grid: ['.GGGG...........', 'GkEGGG..........', 'GGGGGGG.........', 'RGGhGGG.....GGG.', '..GGhGG....GGGGG', '...GGhGG..GGhGGg', '....GGhGGGGhGG.g', '.....GGGhhhGG..g', '......GGGGGG..gg'],
  },
  chimera: {
    name: 'キマイラ',
    scale: 1,
    pal: { G: '#a0703a', g: '#6a4a2a', E: '#ff3030', k: '#101010', w: '#f4f0e0', M: '#c0a060', S: '#4a8a4a' },
    grid: ['.MMM..........S.', 'MMMMM........SS.', 'MkEGMM......S...', 'GGGGGGGGGGGGG...', 'wwGGGGGGGGGGGG..', 'MGGGGGGGGGGGGG..', '.GGGGGGGGGGGGG..', '.GG.GG....GG.GG.', '.GG.GG....GG.GG.', 'gg.gg....gg.gg..'],
  },
  dragon: {
    name: '古竜',
    scale: 1,
    pal: { R: '#b83a2a', r: '#7a2018', E: '#ffe040', w: '#f4f0e0', W: '#d86a4a', k: '#101010', Y: '#f0c060' },
    grid: ['..r.r.......WW..........', '.RRRRR.....WWWW.......W.', 'RkERRRR...WWWWWW....WW..', 'RRRRRRRR.WWWWWWWWWWWW...', 'wwRRRRRRRWWWWWWWWWW.....', '.wwRRRRRRRRRRRRRR.......', '....RRYYYYRRRRRRRRR.....', '....RRYYYYRRRRRRRRRRR...', '.....RRYYRRRRRRRRRRRRr..', '.....RRR...RRR.....rrrr.', '....rrr...rrr.......rr..'],
  },
  mimic: {
    name: 'ミミック',
    pal: { W: '#8a5a2a', w: '#5a3a1a', Y: '#e0b040', k: '#200808', R: '#d04040', T: '#f4f0e0', E: '#ffe040' },
    grid: ['.WWWWWWWWWW.', 'WWYWWWWWWYWW', 'WkEkkkkkEkkW', 'WTkTkTkTkTkW', 'WkRRRRRRRRkW', 'WTkTkTkTkTkW', 'wwwwwYYwwwww', 'WWWWWYYWWWWW', 'wwwwwwwwwwww'],
  },
};

export function monsterName(kind: MonsterKind) {
  return MONSTERS[kind].name;
}

/** 魔物のドット絵 (tint: 色相シフト用の別パレット、frame: アニメーション) */
export function composeMonster(kind: MonsterKind, frame: number, opts: { flash?: boolean; tint?: string } = {}): PixelImage {
  const def = MONSTERS[kind];
  const grids = [def.grid, ...(def.frames ?? [])];
  const g = grids[frame % grids.length];
  const w = Math.max(...g.map((r) => r.length));
  const img = createImage(w + 2, g.length + 2);
  let pal: Record<string, Color> = def.pal;
  if (opts.tint) {
    pal = Object.fromEntries(Object.entries(def.pal).map(([k, v]) => [k, k === 'E' || k === 'k' || k === 'w' ? v : mixHex(v, opts.tint!, 0.45)]));
  }
  if (opts.flash) pal = Object.fromEntries(Object.keys(pal).map((k) => [k, '#ffffff']));
  drawGrid(img, g, pal, 1, 1);
  return outline(img, opts.flash ? '#ffffff' : OUT);
}

function mixHex(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return `#${[16, 8, 0].map((s) => ch(s).toString(16).padStart(2, '0')).join('')}`;
}

export function monsterFrames(kind: MonsterKind) {
  return 1 + (MONSTERS[kind].frames?.length ?? 0);
}

// ---------------- アイテムアイコン (12x12) ----------------
const ICONS: Record<string, string[]> = {
  sword: ['..........EM', '.........EM.', '........EM..', '.......EM...', '......EM....', '.....EM.....', '.GG.EM......', '..GEM.......', '..WG........', '.W..G.......', 'W...........', '............'],
  axe: ['......MMM...', '.....EMMMM..', '....EMMMMM..', '.....MMMMW..', '......MMW...', '.......W....', '......W.....', '.....W......', '....W.......', '...W........', '..W.........', '.W..........'],
  staff: ['.........QQ.', '........QXQQ', '........QQQ.', '.......WW...', '......W.....', '.....W......', '....W.......', '...W........', '..W.........', '.W..........', 'W...........', '............'],
  wand: ['..........X.', '.........XQX', '..........X.', '........D...', '.......G....', '......D.....', '.....D......', '....D.......', '...D........', '............', '............', '............'],
  dagger: ['............', '............', '.........EM.', '........EM..', '.......EM...', '......EM....', '...G.EM.....', '....GM......', '....DG......', '...D..G.....', '............', '............'],
  bow: ['....WWW.....', '...W...s....', '..W.....s...', '..W......s..', '.W........s.', '.Q........s.', '.W........s.', '..W......s..', '..W.....s...', '...W...s....', '....WWW.....', '............'],
  mace: ['........M.M.', '.......MMMMM', '........MEM.', '.......MMMMM', '......W.M.M.', '.....W......', '....W.......', '...W........', '..W.........', '.W..........', '............', '............'],
  holyRod: ['.........G..', '........GXG.', '.........G..', '........W...', '.......W....', '......G.....', '.....W......', '....W.......', '...W........', '..W.........', '.W..........', '............'],
  plate: ['..MM....MM..', '.MMMM..MMMM.', '.MMEMMMMEMM.', '..MMMMMMMM..', '..MEMMMMMM..', '..MMMQQMMM..', '..MMMMMMMM..', '...MMMMMM...', '...GGGGGG...', '...MM..MM...', '............', '............'],
  robe: ['....CCCC....', '...CCGGCC...', '..CCCGGCCC..', '..CCCGGCCC..', '.CCCCGGCCCC.', '.CCCCQQCCCC.', '.CCCCGGCCCC.', 'CCCCCGGCCCCC', 'CCCCCGGCCCCC', 'CCCCCCCCCCCC', '............', '............'],
  leather: ['..LL....LL..', '.LLLL..LLLL.', '.LLLLLLLLLL.', '..LLLDDLLL..', '..LLLDDLLL..', '..DDDQDDDD..', '..LLLLLLLL..', '...LLLLLL...', '...LL..LL...', '............', '............', '............'],
  vestment: ['....WWWW....', '...WWGGWW...', '..WWWGGWWW..', '..WWGGGGWW..', '.WWWWGGWWWW.', '.WWWWGGWWWW.', '.WWWWQQWWWW.', 'WWWWWWWWWWWW', 'GGGGGGGGGGGG', '............', '............', '............'],
  cloak: ['....CCCC....', '...CCQQCC...', '..CCC..CCC..', '..CC....CC..', '.CCC....CCC.', '.CC......CC.', '.CC......CC.', 'CCC......CCC', 'CC........CC', 'GG........GG', '............', '............'],
  ring: ['............', '.....QQ.....', '....QXXQ....', '.....QQ.....', '....GGGG....', '...G....G...', '..G......G..', '..G......G..', '...G....G...', '....GGGG....', '............', '............'],
  amulet: ['..D......D..', '...D....D...', '....D..D....', '.....DD.....', '....GGGG....', '...GQQQQG...', '...GQXQQG...', '...GQQQQG...', '....GGGG....', '.....GG.....', '............', '............'],
  compass: ['.....GG.....', '...GGGGGG...', '..GWWWWWWG..', '.GWWWRWWWWG.', '.GWWWRWWWWG.', '.GWWWQWWWWG.', '.GWWWDWWWWG.', '.GWWWDWWWWG.', '..GWWWWWWG..', '...GGGGGG...', '............', '............'],
  emblem: ['....MMMM....', '...MGGGGM...', '..MGQQQQGM..', '..MGQEEQGM..', '..MGQQQQGM..', '...MGGGGM...', '....MGGM....', '.....MM.....', '....R..R....', '...R....R...', '............', '............'],
  charm: ['.....D......', '.....D......', '...QQDQQ....', '..QQQQQQQ...', '..QQXQQQQ...', '...QQQQQ....', '....QQQ.....', '.....Q......', '............', '............', '............', '............'],
};

export function composeItemIcon(baseId: string, rarity: Rarity): PixelImage {
  const grid = ICONS[baseId] ?? ICONS.sword;
  const wp = weaponPalette(rarity);
  const rc = RARITY_COLOR[rarity];
  const gem = rarity === 'common' ? '#7fb8e0' : rc;
  const pal: Record<string, Color> = {
    M: wp.metal, E: wp.edge, W: '#8a5a2e', G: '#d9a441', Q: gem, X: '#ffffff', D: '#4a3a3a',
    s: '#e0d8c0', C: rarity === 'common' ? '#5a5a8a' : shade(rc, -0.35), L: '#8a5a32', R: '#c03030',
  };
  const img = createImage(14, 14);
  drawGrid(img, grid, pal, 1, 1);
  return outline(img, OUT);
}

// ---------------- 小物 ----------------
export function composeChest(open: boolean, rarity: Rarity = 'common'): PixelImage {
  const rc = RARITY_COLOR[rarity];
  const pal: Record<string, Color> = { W: '#8a5a2a', w: '#5a3a1a', Y: rarity === 'common' ? '#c8a040' : rc, k: '#201008', L: '#fff4c0' };
  const closed = ['.WWWWWWWWWWWW.', 'WWYWWWWWWWWYWW', 'WWYWWWWWWWWYWW', 'YYYYYYkkYYYYYY', 'wwYwwwYYwwwYww', 'WWYWWWkkWWWYWW', 'WWYWWWWWWWWYWW', 'wwYwwwwwwwwYww'];
  const opened = ['..YYYYYYYYYY..', '.YWWWWWWWWWWY.', 'YWWWWWWWWWWWWY', 'YLLLLLLLLLLLLY', 'kLLLLLLLLLLLLk', 'wwYwwwYYwwwYww', 'WWYWWWkkWWWYWW', 'WWYWWWWWWWWYWW', 'wwYwwwwwwwwYww'];
  const g = open ? opened : ['..............', ...closed];
  const img = createImage(16, 11);
  drawGrid(img, g, pal, 1, 1);
  return outline(img, OUT);
}

export function composeHerb(frame: number): PixelImage {
  const pal: Record<string, Color> = { G: '#4fae4a', g: '#2f7030', F: frame % 2 ? '#ffe070' : '#f0a0e0', Y: '#ffffff' };
  const g = ['...F.F...', '..FYF.F..', '...F.FYF.', '..G..F...', '.GgG.G...', 'GgG.GgG..', '.G.GgG.G.', '..GgG.GgG', '...G..G..'];
  const img = createImage(11, 11);
  drawGrid(img, g, pal, 1, 1);
  return outline(img, OUT);
}

export function composeCart(frame: number): PixelImage {
  const pal: Record<string, Color> = { W: '#9a6a3a', w: '#6a4320', C: '#e8dcc0', c: '#c0b090', K: '#2a1a10', Y: '#d9a441', R: '#a03a2a' };
  const wheel = frame % 2 === 0 ? ['.KKK.', 'KYKYK', 'KKYKK', 'KYKYK', '.KKK.'] : ['.KKK.', 'KKYKK', 'KYYYK', 'KKYKK', '.KKK.'];
  const body = [
    '....CCCCCCCCCCCC....',
    '...CCCCCCCCCCCCCC...',
    '..CCcCCCCCcCCCCcCC..',
    '..CCCCCCCCCCCCCCCC..',
    '..RRRRRRRRRRRRRRRR..',
    '..WWWWWWWWWWWWWWWW..',
    '..wwwwwwwwwwwwwwwwWW',
    '..WWWWWWWWWWWWWWWW.W',
  ];
  const img = createImage(24, 15);
  drawGrid(img, body, pal, 1, 1);
  drawGrid(img, wheel, pal, 4, 8);
  drawGrid(img, wheel, pal, 14, 8);
  return outline(img, OUT);
}

export { flipImage };

// ---------------- UI用アイコン (12x12) ----------------
const UI_ICONS: Record<string, { g: string[]; pal: Record<string, string> }> = {
  guild: {
    pal: { R: '#a83232', r: '#6a1e1e', W: '#d8c8a8', w: '#9a8a6a', D: '#5a3a22', Y: '#ffd060' },
    g: ['.....RR.....', '....RRRR....', '...RRRRRR...', '..RRRRRRRR..', '.rrrrrrrrrr.', '..WWWWWWWW..', '..WYWWWWYW..', '..WWWDDWWW..', '..WWWDDWWW..', '..wwwDDwww..', '............', '............'],
  },
  hero: {
    pal: { S: '#f1c8a8', H: '#a0662e', O: '#3a5a8a', A: '#d9a441', k: '#1c1414', M: '#c0c6d0' },
    g: ['...HHHHH....', '..HHHHHHH...', '..HSSkSkS.M.', '..HSSSSSS.M.', '...SSSSS..M.', '..OOAAOOO.M.', '.OOOAAOOOSA.', '.OOOOOOOO...', '..OOOOOO....', '..OO..OO....', '..kk..kk....', '............'],
  },
  scroll: {
    pal: { P: '#efe6cc', p: '#c8b890', R: '#b83a2a', W: '#8a5a2e', k: '#6a5a40' },
    g: ['.WWWWWWWWW..', 'WPPPPPPPPPW.', '.PkkkkkkPP..', '.PPPPPPPPP..', '.PkkkkkPPP..', '.PPPPPPPPP..', '.PkkkkkkPP..', '.PPPPPPPRR..', '.PPPPPPRRRR.', 'WPPPPPPPRRW.', '.WWWWWWWW...', '............'],
  },
  chest: {
    pal: { W: '#8a5a2a', w: '#5a3a1a', Y: '#e0b040', k: '#201008' },
    g: ['............', '..WWWWWWWW..', '.WWYWWWWYWW.', '.WWYWWWWYWW.', '.YYYYkkYYYY.', '.wwYwYYwYww.', '.WWYWkkWYWW.', '.WWYWWWWYWW.', '.wwYwwwwYww.', '............', '............', '............'],
  },
  hammer: {
    pal: { M: '#9aa2ac', m: '#5a626c', W: '#8a5a2e', E: '#d8dee6' },
    g: ['.....MMMM...', '....EMMMMM..', '....MMMMMm..', '.....mWmm...', '......W.....', '.....W......', '....W.......', '...W........', '..W.........', '.W..........', '............', '............'],
  },
  coin: {
    pal: { Y: '#f0c040', y: '#b8862a', W: '#fff4b0' },
    g: ['...YYYYY....', '..YWWYYYY...', '.YWYYyyYYY..', '.YWYyYYyYY..', '.YYYyYYYYy..', '.YYYYyyYYy..', '.YYYYYYyYy..', '..YYYyyyy...', '...yyyyy....', '............', '............', '............'],
  },
  star: {
    pal: { Y: '#ffd040', W: '#fff8c0', y: '#c08a20' },
    g: ['.....Y......', '.....YY.....', '....YWY.....', 'YYYYYWYYYYY.', '.YYYWWYYYy..', '..YYYYYYy...', '..YYYyYYY...', '.YYy...yYY..', '.Yy.....yY..', '............', '............', '............'],
  },
};

export function composeUiIcon(id: string): PixelImage {
  const d = UI_ICONS[id] ?? UI_ICONS.star;
  const img = createImage(14, 14);
  drawGrid(img, d.g, d.pal, 1, 1);
  return outline(img, OUT);
}
