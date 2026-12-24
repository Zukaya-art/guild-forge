import parameters from '../../armed/profiles/parameters.json';
import d1 from '../../armed/profiles/D_march.json'; import e1 from '../../armed/profiles/E_guard.json'; import h1 from '../../armed/profiles/draft_heavy_knight.json'; import s1 from '../../armed/profiles/draft_scout.json';
import e2 from '../profiles/E_guard_v2.json';
import a1 from '../profiles/sword_walk.json'; import a2 from '../profiles/sword_guard.json'; import b1 from '../profiles/light_sword_walk.json'; import b2 from '../profiles/light_sword_guard.json'; import c1 from '../profiles/heavy_walk.json'; import c2 from '../profiles/heavy_guard.json'; import f1 from '../profiles/staff_walk.json'; import f2 from '../profiles/staff_guard.json'; import g1 from '../profiles/bow_walk.json'; import g2 from '../profiles/bow_guard.json';
import c00 from '../characters/00_warrior.json'; import c01 from '../characters/01_swordsman.json'; import c02 from '../characters/02_swordswoman.json'; import c03 from '../characters/03_knight.json'; import c04 from '../characters/04_mage.json'; import c05 from '../characters/05_archer.json';
import n00 from '../assets/00_warrior/native.png'; import n01 from '../assets/01_swordsman/native.png'; import n02 from '../assets/02_swordswoman/native.png'; import n03 from '../assets/03_knight/native.png'; import n04 from '../assets/04_mage/native.png'; import n05 from '../assets/05_archer/native.png'; import back04 from '../assets/originals/04_mage_back_native.png';
import o00 from '../assets/originals/00_warrior.jpg'; import o01 from '../assets/originals/01_swordsman.jpg'; import o02 from '../assets/originals/02_swordswoman.jpg'; import o03 from '../assets/originals/03_knight.jpg'; import o04 from '../assets/originals/04_mage.jpg'; import o05 from '../assets/originals/05_archer.jpg';
import type { CharJson } from '../core/character';
export const PROFILES: Record<string, unknown> = Object.fromEntries([d1, e1, h1, s1, e2, a1, a2, b1, b2, c1, c2, f1, f2, g1, g2].map((p) => [p.id, p]));
export const CHARS = [[c00, n00, o00], [c01, n01, o01], [c02, n02, o02], [c03, n03, o03], [c04, n04, o04], [c05, n05, o05]].map(([json, native, original]) => ({ json: json as unknown as CharJson, native: native as string, original: original as string }));
export const BACK: Record<string, string> = { '04_mage': back04 };
export interface Param { path: string; name: string; unit: string; min: number; max: number; step: number; quick?: boolean; help: string }
export const GROUPS = parameters.groups as { id: string; name: string; params: Param[] }[];
