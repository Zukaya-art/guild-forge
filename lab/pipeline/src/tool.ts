// 制作支援ツール: 自動分割の結果を見ながら「タップでパーツを指定」「なぞって塗る」「関節をつまんで動かす」で直す
import type { Img } from '../../armed/engine/rig';
import { buildChar, buildViews, orderOf, type Char, type CharJson, type View, type ViewId } from '../core/character';
import { CharMotion, CH, CW } from '../core/motion';
import { KPS, KP_NAME, PARTS, PART_NAME, pid, type KpName, type Part, type Pt, type Segmented, type WeaponType } from '../core/segment';
import { PART_COL, colOf, loadImg, type Actor } from './roster';
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
type Mode = 'seed' | 'paint' | 'joint' | 'pan';
const JOBS: Record<string, [string, string, WeaponType]> = { sword: ['剣士 (剣)', 'sword', 'sword'], light_sword: ['軽装剣士 (細剣)', 'light_sword', 'sword'], heavy: ['重装騎士 (重い武器)', 'heavy', 'sword'], staff: ['魔法使い (杖)', 'staff', 'staff'], bow: ['弓兵 (弓)', 'bow', 'bow'] };
const VN: Record<ViewId, string> = { fr: '前右', fl: '前左', br: '後右', bl: '後左' };
export class Tool {
  json!: CharJson; src!: Img; back?: Img; char!: Char; seg!: Segmented; motion!: CharMotion; mode: Mode = 'seed'; part: Part = 'head'; notes: string[] = [];
  private undo: string[] = []; private scale = 6; private view: ViewId = 'fr'; private anim = 0; private t = 0; private drag: KpName | null = null; private painting = false; private open_ = false; private last = 0;
  ops = 0; sec = 0; target!: Actor; isNew = false;
  constructor(private apply: (a: Actor, json: CharJson, src: Img, isNew: boolean) => void, private toast: (s: string) => void, private makeProfile: (j: CharJson, s: 'walk' | 'guard') => ConstructorParameters<typeof CharMotion>[1]) {
    const cv = $<HTMLCanvasElement>('edit'), at = (e: PointerEvent): Pt => { const r = cv.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * this.char.w, ((e.clientY - r.top) / r.height) * this.char.h]; };
    for (const m of ['seed', 'paint', 'joint', 'pan'] as Mode[]) $('m_' + m).addEventListener('click', () => { this.mode = m; this.ui(); });
    cv.addEventListener('pointerdown', (e) => {
      if (this.mode === 'pan') return; e.preventDefault(); cv.setPointerCapture(e.pointerId); const [x, y] = at(e), X = Math.floor(x), Y = Math.floor(y);
      if (this.mode === 'seed') { if (!this.char.native.d[Y * this.char.w + X]) return; this.push(); (this.json.edits.seeds ??= []).push([X, Y, this.part]); this.op(); this.run(); }
      else if (this.mode === 'paint') { this.push(); this.painting = true; this.dab(X, Y); }
      else { let b = 9e9; const kp = this.seg.kp; for (const k of this.joints()) { const d = Math.hypot(kp[k][0] - x, kp[k][1] - y); if (d < b) { b = d; this.drag = k; } } if (b > 7) this.drag = null; else { this.push(); this.moveJoint([x, y]); } }
    });
    cv.addEventListener('pointermove', (e) => { if (this.painting) { const [x, y] = at(e); this.dab(Math.floor(x), Math.floor(y)); } else if (this.drag) this.moveJoint(at(e)); });
    const end = () => { if (this.painting) { this.painting = false; this.op(); this.run(); } if (this.drag) { this.drag = null; this.op(); this.run(); } }; cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    const pal = $('palette'); for (const p of PARTS) if (p) { const b = document.createElement('button'); b.id = 'pt_' + p; b.innerHTML = `<i style="background:${PART_COL[p]}"></i>${PART_NAME[p]}`; b.addEventListener('click', () => { this.part = p; if (this.mode === 'joint' || this.mode === 'pan') this.mode = 'seed'; this.ui(); }); pal.append(b); }
    $('eUndo').addEventListener('click', () => { const s = this.undo.pop(); if (s) { this.json = JSON.parse(s); this.run(); } });
    $('eAuto').addEventListener('click', () => { this.push(); this.json.edits = {}; this.run(); this.toast('修正をすべて消し、自動の結果に戻しました'); });
    $('eSwap').addEventListener('click', () => { this.push(); const k = this.seg.kp; this.json.edits.kp = { ...this.json.edits.kp, sh: k.sh2, el: k.el2, ha: k.ha2, sh2: k.sh, el2: k.el, ha2: k.ha }; const M: Partial<Record<Part, Part>> = { arm_u: 'arm2_u', arm_l: 'arm2_l', arm2_u: 'arm_u', arm2_l: 'arm_l' }; this.json.edits.seeds = this.json.edits.seeds?.map(([x, y, p]) => [x, y, M[p] ?? p]); this.op(); this.run(); });
    $('eLegs').addEventListener('click', () => { this.push(); const k = this.seg.kp; this.json.edits.kp = { ...this.json.edits.kp, soleB: k.soleF, soleF: k.soleB }; this.op(); this.run(); });
    for (const k of ['shield', 'cape', 'hair', 'quiver', 'robe'] as const) $('k_' + k).addEventListener('click', () => { this.push(); this.json.kit[k] = !this.json.kit[k]; this.op(); this.run(); });
    const js = $<HTMLSelectElement>('kJob'); for (const [k, v] of Object.entries(JOBS)) js.append(new Option(v[0], k)); js.addEventListener('change', () => { this.push(); const j = JOBS[js.value]; this.json.profiles = { walk: j[1] + '_walk', guard: j[1] + '_guard' }; this.json.kit.weapon = j[2]; this.op(); this.run(); });
    $('eView').addEventListener('click', () => { const v: ViewId[] = ['fr', 'fl', 'bl', 'br']; this.view = v[(v.indexOf(this.view) + 1) % 4]; this.ui(); }); $('eAnim').addEventListener('click', () => { this.anim = (this.anim + 1) % 5; this.t = 0; this.ui(); });
    $('eZi').addEventListener('click', () => { this.scale = Math.min(14, this.scale + 1); this.draw(); }); $('eZo').addEventListener('click', () => { this.scale = Math.max(2, this.scale - 1); this.draw(); });
    $('eClose').addEventListener('click', () => this.close()); $('eApply').addEventListener('click', () => { this.apply(this.target, structuredClone(this.json), this.src, this.isNew); this.toast('比較画面に反映しました'); this.close(); });
    $('eFile').addEventListener('click', () => $('file').click()); $<HTMLInputElement>('file').addEventListener('change', async (e) => { const f = (e.target as HTMLInputElement).files?.[0]; (e.target as HTMLInputElement).value = ''; if (!f) return; const u = URL.createObjectURL(f); try { await this.importUrl(u, f.name); } catch (x) { this.toast('読み込めません: ' + (x as Error).message); } finally { URL.revokeObjectURL(u); } });
    $('eSave').addEventListener('click', () => { $<HTMLTextAreaElement>('jText').value = this.exportJson(); $('jMsg').textContent = 'この内容を characters/ に置くと、同じ結果を何度でも作れます'; $('jTitle').textContent = '制作データ (JSON)'; $('json').dataset.kind = 'char'; $('json').classList.add('on'); });
    $('eStore').addEventListener('click', () => { try { localStorage.setItem(this.key(), this.exportJson()); this.toast('この端末に保存しました'); } catch { this.toast('この画面では保存できません。JSON をコピーしてください'); } });
    $('eRestore').addEventListener('click', () => { let s: string | null = null; try { s = localStorage.getItem(this.key()); } catch { /* 保存領域が使えない */ } if (!s) return this.toast('保存したデータがありません'); this.importJson(s); this.toast('保存したデータを読み込みました'); });
    document.addEventListener('visibilitychange', () => { this.last = 0; });
  }
  private key() { return 'guildforge.pipeline.' + this.json.id; }
  private joints(): KpName[] { const k = this.json.kit; return KPS.filter((n) => (n === 'shield' ? k.shield : n === 'el2' || n === 'ha2' ? !k.shield : n === 'grip' || n === 'tip' ? k.weapon !== 'none' : true)); }
  private push() { this.undo.push(JSON.stringify(this.json)); if (this.undo.length > 100) this.undo.shift(); }
  private op() { this.ops++; }
  private dab(x: number, y: number) { const pr = this.json.edits.paint ??= []; for (let v = -1; v <= 0; v++) pr.push([y + v, x - 1, x, this.part]); for (let v = -1; v <= 0; v++) for (let u = -1; u <= 0; u++) { const i = (y + v) * this.char.w + x + u; if (this.char.native.d[i]) this.seg.labels[i] = pid(this.part); } this.draw(); }
  private moveJoint(p: Pt) { const k = this.drag!; const q: Pt = [Math.round(p[0] * 2 - 1) / 2, Math.round(p[1] * 2 - 1) / 2], kp = (this.json.edits.kp ??= {}); kp[k] = q; this.seg.kp[k] = q; if (k === 'grip' || k === (this.json.kit.weapon === 'bow' ? 'ha2' : 'ha')) { const o = k === 'grip' ? (this.json.kit.weapon === 'bow' ? 'ha2' : 'ha') : 'grip'; kp[o] = [...q]; this.seg.kp[o] = [...q]; } this.draw(); }
  open(a: Actor) { this.target = a; this.isNew = false; this.json = structuredClone(a.json); this.src = a.native; this.back = a.useBack ? a.backImg : undefined; this.undo = []; this.ops = 0; this.sec = 0; this.open_ = true; this.last = 0; $('tool').classList.add('on'); $<HTMLImageElement>('orig').src = a.original; this.scale = 0; this.run(); }
  close() { this.open_ = false; $('tool').classList.remove('on'); }
  get active() { return this.open_; }
  async importUrl(url: string, name: string) { const im = await loadImg(url); const t = performance.now(), prev = [this.json, this.src, this.back] as const; try { this.json = { schema: 'guildforge.character/1', id: 'custom', name: name.replace(/\.\w+$/, '').slice(0, 20), job: '', kit: { weapon: 'sword', shield: true, cape: false, hair: false, quiver: false, robe: false }, edits: {}, profiles: { walk: 'sword_walk', guard: 'sword_guard' } }; this.src = im; this.back = undefined; this.isNew = true; this.undo = []; this.ops = 0; this.sec = 0; this.scale = 0; this.run(true); const c = document.createElement('canvas'); c.width = im.w; c.height = im.h; c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(im.d.buffer.slice(0) as ArrayBuffer), im.w, im.h), 0, 0); $<HTMLImageElement>('orig').src = c.toDataURL(); this.toast(`取り込みました (${Math.round(performance.now() - t)}ms)。装備を選んでください`); } catch (e) { [this.json, this.src] = prev; this.back = prev[2]; this.run(); throw e; } }
  exportJson() { return JSON.stringify({ ...this.json, work: { operations: this.ops, seconds: Math.round(this.sec) } }, null, 1); }
  importJson(s: string) { const j = JSON.parse(s) as CharJson; if (j.schema !== 'guildforge.character/1' || !j.kit || !j.edits) throw new Error('schema が guildforge.character/1 ではありません'); this.push(); this.json = { ...j, id: this.json.id, name: this.json.name }; this.run(); }
  run(strict = false) {
    try { const r = buildChar(this.json, this.src, this.back); this.char = r.char; this.seg = r.seg; this.notes = r.ing.notes; const v: Record<ViewId, View> = buildViews(r.char); this.motion = new CharMotion(r.char, this.makeProfile(this.json, this.anim === 2 ? 'guard' : 'walk'), v); $('eMsg').textContent = `自動処理 ${Math.round(r.ms.ingest + r.ms.segment + r.ms.complete)}ms / ${this.char.w}×${this.char.h} ドット / ${r.ing.palette.length} 色`; } catch (e) { if (strict) throw e; $('eMsg').textContent = '計算できません: ' + (e as Error).message; }
    if (!this.scale) { const b = $('editBox'); this.scale = Math.max(3, Math.floor(Math.min((b.clientWidth - 8) / this.char.w, (b.clientHeight - 8) / this.char.h))); } this.draw(); this.ui();
  }
  ui() {
    for (const m of ['seed', 'paint', 'joint', 'pan']) $('m_' + m).classList.toggle('on', this.mode === m); $('edit').style.touchAction = this.mode === 'pan' ? 'auto' : 'none';
    for (const p of PARTS) if (p) $('pt_' + p).classList.toggle('on', this.part === p); for (const k of ['shield', 'cape', 'hair', 'quiver', 'robe'] as const) $('k_' + k).classList.toggle('on', this.json.kit[k]);
    $<HTMLSelectElement>('kJob').value = this.json.profiles!.walk.replace('_walk', ''); $('eView').textContent = '向き: ' + VN[this.view]; $('eAnim').textContent = '動き: ' + ['待機', '通常', '戦闘', '走る', '止め絵'][this.anim]; $('eName').textContent = this.json.name; $('eUndo').toggleAttribute('disabled', !this.undo.length);
    $('hint').textContent = { seed: `間違っている場所をタップ → 「${PART_NAME[this.part]}」として塗り直します`, paint: `なぞった画素だけを「${PART_NAME[this.part]}」にします (境界の微調整)`, joint: '丸い点をドラッグして関節の位置を直します', pan: '画面をスクロールして見る位置を変えます' }[this.mode];
    const ol = $('orderList'); ol.textContent = ''; const ord = [...orderOf(this.json.edits)].filter((p) => this.char.parts[p]); [...ord].reverse().forEach((p) => { const li = document.createElement('div'); li.className = 'ol'; const sp = document.createElement('span'); sp.innerHTML = `<i style="background:${PART_COL[p]}"></i>${PART_NAME[p]}`; li.append(sp); for (const [t, d] of [['▲', 1], ['▼', -1]] as const) { const b = document.createElement('button'); b.textContent = t; b.setAttribute('aria-label', `${PART_NAME[p]}を${d > 0 ? '手前' : '奥'}へ`); b.addEventListener('click', () => { const full = [...orderOf(this.json.edits)], i = ord.indexOf(p), q = ord[i + d]; if (!q) return; this.push(); const x = full.indexOf(p), y = full.indexOf(q); full.splice(x, 1); full.splice(y, 0, p); this.json.edits.order = full; this.op(); this.run(); }); li.append(b); } ol.append(li); });
    if (this.motion && this.open_) { const want = this.makeProfile(this.json, this.anim === 2 ? 'guard' : 'walk'); if (want.id !== this.motion.p.id) this.motion = new CharMotion(this.char, want, this.motion.views); }
  }
  draw() {
    const cv = $<HTMLCanvasElement>('edit'), c = this.char, s = this.scale, k = Math.min(3, window.devicePixelRatio || 1), S = s * k; cv.width = c.w * S; cv.height = c.h * S; cv.style.width = c.w * s + 'px'; cv.style.height = c.h * s + 'px'; const g = cv.getContext('2d')!, al = Number($<HTMLInputElement>('mix').value) / 100;
    for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) { const i = y * c.w + x, v = c.native.d[i]; if (!v) { g.fillStyle = (x + y) % 2 ? '#33402f' : '#3a4836'; g.fillRect(x * S, y * S, S + 1, S + 1); continue; } const t = colOf(PARTS[this.seg.labels[i]] as Part), m = (sh: number) => Math.round(((v >> sh) & 255) * (1 - al) + ((t >> sh) & 255) * al); g.fillStyle = `rgb(${m(0)},${m(8)},${m(16)})`; g.fillRect(x * S, y * S, S + 1, S + 1); }
    g.fillStyle = '#0009'; for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) { const i = y * c.w + x, L = this.seg.labels; if (!c.native.d[i]) continue; if (x + 1 < c.w && c.native.d[i + 1] && L[i] !== L[i + 1]) g.fillRect((x + 1) * S - 1, y * S, 2, S); if (y + 1 < c.h && c.native.d[i + c.w] && L[i] !== L[i + c.w]) g.fillRect(x * S, (y + 1) * S - 1, S, 2); }
    const kp = this.seg.kp, P = (n: KpName): Pt => [(kp[n][0] + 0.5) * S, (kp[n][1] + 0.5) * S], bone = (a: KpName, b: KpName, col: string) => { g.strokeStyle = '#000a'; g.lineWidth = 4 * k; g.beginPath(); g.moveTo(...P(a)); g.lineTo(...P(b)); g.stroke(); g.strokeStyle = col; g.lineWidth = 2 * k; g.stroke(); };
    const w = this.json.kit; bone('top', 'neck', '#fff'); bone('neck', 'hip', '#fff'); bone('hip', 'soleB', '#ffa040'); bone('hip', 'soleF', '#50dcff'); bone('sh', 'el', '#7dff8a'); bone('el', 'ha', '#7dff8a'); if (!w.shield) { bone('sh2', 'el2', '#ffe08a'); bone('el2', 'ha2', '#ffe08a'); } if (w.weapon !== 'none') bone('grip', 'tip', '#ff9be8');
    if (this.mode === 'joint') for (const n of this.joints()) { const [x, y] = P(n); g.beginPath(); g.arc(x, y, (this.drag === n ? 9 : 6) * k, 0, 7); g.fillStyle = this.drag === n ? '#ffd76e' : '#fff'; g.fill(); g.strokeStyle = '#000'; g.lineWidth = 1.5 * k; g.stroke(); if (this.drag === n || s > 6) { g.font = `bold ${11 * k}px sans-serif`; g.lineWidth = 3 * k; g.strokeText(KP_NAME[n], x + 8 * k, y - 6 * k); g.fillStyle = '#fff'; g.fillText(KP_NAME[n], x + 8 * k, y - 6 * k); } }
    if (this.mode === 'seed') for (const [x, y, p] of this.json.edits.seeds ?? []) { g.beginPath(); g.arc((x + 0.5) * S, (y + 0.5) * S, 3 * k, 0, 7); g.fillStyle = PART_COL[p]; g.fill(); g.strokeStyle = '#000'; g.lineWidth = k; g.stroke(); }
  }
  /** 動きの確認 (毎フレーム) と作業時間の計測 (操作画面を開いている間だけ) */
  tick(dt: number) {
    if (!this.open_ || !this.motion) return; const now = performance.now(); if (this.last && now - this.last < 1000) this.sec += (now - this.last) / 1000; this.last = now; $('work').textContent = `作業 ${Math.floor(this.sec / 60)}:${String(Math.floor(this.sec % 60)).padStart(2, '0')} ・ 操作 ${this.ops} 回`;
    const a = (['idle', 'walk', 'walk', 'run', 'idle'] as const)[this.anim], I = this.motion.info[a]; this.t += dt; const fs = a === 'idle' ? 0.17 : a === 'run' ? 0.07 : I.adv![0] / 26.4, i = this.anim === 4 ? 0 : Math.floor(this.t / fs) % I.frames, im = this.motion.frame(this.view, a, i), cv = $<HTMLCanvasElement>('live'); if (cv.width !== CW) { cv.width = CW; cv.height = CH; } const g = cv.getContext('2d')!; g.putImageData(new ImageData(new Uint8ClampedArray(im.d.buffer as ArrayBuffer), CW, CH), 0, 0);
  }
}

