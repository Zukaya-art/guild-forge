// パラメータ調整パネル: profiles/parameters.json の表からスライダーを作り、変更をその場で MotionSet に反映する
import params from '../profiles/parameters.json';
import { get, merge, set, type Profile } from '../engine/profile';

export interface Param { path: string; name: string; unit: string; min: number; max: number; step: number; quick?: boolean; help: string }
export const PARAMS: Param[] = params.groups.flatMap((g) => g.params as Param[]);
export type Target = 'D' | 'E';
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const KEY = 'guildforge.armed-motion.v1';

export class Tuner {
  target: Target = 'D';
  cur: Record<Target, Profile>;
  private rows = new Map<string, { input: HTMLInputElement; out: HTMLElement; row: HTMLElement }>();
  constructor(readonly base: Record<Target, Profile>, readonly presets: Profile[], private onChange: (t: Target) => void, private toast: (s: string) => void, private sameSpeed: () => boolean) {
    this.cur = { ...base }; this.restore();
    const box = $('params');
    const row = (p: Param, host: HTMLElement, id: string) => {
      const el = document.createElement('label'); el.className = 'prow'; el.title = p.help;
      el.innerHTML = '<span class="pn"></span><output></output><input type="range">';
      el.querySelector('.pn')!.textContent = p.name;
      const input = el.querySelector('input')!; Object.assign(input, { min: String(p.min), max: String(p.max), step: String(p.step), id });
      input.addEventListener('input', () => { this.cur[this.target] = set(this.cur[this.target], p.path, Number(input.value)); this.save(); this.onChange(this.target); this.refresh(); });
      host.append(el); this.rows.set(id, { input, out: el.querySelector('output')!, row: el });
    };
    for (const p of PARAMS) if (p.quick) row(p, $('quick'), 'q:' + p.path);
    for (const g of params.groups) {
      const d = document.createElement('details'), s = document.createElement('summary'); s.textContent = g.name; d.append(s); box.append(d);
      for (const p of g.params as Param[]) row(p, d, 'p:' + p.path);
    }
    const sel = $<HTMLSelectElement>('preset');
    for (const p of presets) { const o = document.createElement('option'); o.value = p.id; o.textContent = p.name; sel.append(o); }
    sel.addEventListener('change', () => { const p = presets.find((q) => q.id === sel.value); if (p) { this.load(p); toast(`${this.target} に「${p.name}」を読み込みました`); } sel.value = ''; });
    for (const t of ['D', 'E'] as Target[]) $('t' + t).addEventListener('click', () => { this.target = t; this.refresh(); });
    $('bReset').addEventListener('click', () => { this.reset(this.target); toast(`${this.target} を初期値に戻しました`); });
    $('bCopy').addEventListener('click', () => { void this.copy(); });
    $('bJson').addEventListener('click', () => this.openJson());
    $('jClose').addEventListener('click', () => $('json').classList.remove('on'));
    $('jCopy').addEventListener('click', () => { void this.copy(); });
    $('jLoad').addEventListener('click', () => {
      try { this.importJson($<HTMLTextAreaElement>('jText').value); $('json').classList.remove('on'); toast(`${this.target} に読み込みました`); }
      catch (e) { $('jMsg').textContent = '読み込めません: ' + (e as Error).message; }
    });
    this.refresh();
  }
  private emit(t: Target) { this.save(); this.onChange(t); this.refresh(); }
  reset(t: Target) { this.cur[t] = this.base[t]; this.emit(t); }
  /** 値だけを取り込む (id と名前は調整対象のまま) */
  load(p: Profile) { const b = this.base[this.target]; this.cur[this.target] = { ...p, id: b.id, name: b.name, description: b.description }; this.emit(this.target); }
  changed(path: string) { return Math.abs(get(this.cur[this.target], path) - get(this.base[this.target], path)) > 1e-6; }
  setValue(path: string, v: number) { this.cur[this.target] = set(this.cur[this.target], path, v); this.emit(this.target); }

  /** 書き出し: extends を解決済みの、単独で使える完全なプロファイル */
  exportJson(eff: Profile): string {
    const { extends: _x, ...p } = eff as Profile & { extends?: string };
    const r = (v: unknown): unknown => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : Array.isArray(v) ? v.map(r) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, r(x)])) : v);
    return JSON.stringify(r(p), null, 2);
  }
  effective: (t: Target) => Profile = (t) => this.cur[t];
  importJson(text: string) {
    const j = JSON.parse(text) as Record<string, unknown>;
    if (j.schema !== 'guildforge.motion-profile/1') throw new Error('schema が guildforge.motion-profile/1 ではありません');
    let p = merge(this.base[this.target], { shield: { inFront: (j.shield as { inFront?: boolean } | undefined)?.inFront === true } }), n = 0;
    for (const q of PARAMS) {
      const [g, k] = q.path.split('.'), v = (j[g] as Record<string, unknown> | undefined)?.[k];
      if (v === undefined) continue;
      if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`${q.path} が数値ではありません`);
      p = set(p, q.path, Math.min(q.max, Math.max(q.min, v))); n++;
    }
    if (!n) throw new Error('調整項目が見つかりません');
    this.cur[this.target] = p; this.emit(this.target);
  }
  private openJson() { $<HTMLTextAreaElement>('jText').value = this.exportJson(this.effective(this.target)); $('jMsg').textContent = ''; $('jTitle').textContent = `${this.target} の設定値 (JSON)`; $('json').classList.add('on'); }
  private async copy() {
    const s = $('json').classList.contains('on') ? $<HTMLTextAreaElement>('jText').value : this.exportJson(this.effective(this.target));
    try { await navigator.clipboard.writeText(s); this.toast(`${this.target} の設定値をコピーしました`); }
    catch { this.openJson(); $<HTMLTextAreaElement>('jText').select(); $('jMsg').textContent = '自動コピーできませんでした。選択中の文字を長押しでコピーしてください'; }
  }
  private save() { try { localStorage.setItem(KEY, JSON.stringify({ D: this.cur.D === this.base.D ? null : this.cur.D, E: this.cur.E === this.base.E ? null : this.cur.E })); } catch { /* 保存できなくても動作に影響しない */ } }
  private restore() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Record<Target, Profile | null> | null;
      for (const t of ['D', 'E'] as Target[]) if (s?.[t]) { let p = this.base[t]; p = merge(p, { shield: { inFront: !!s[t]!.shield?.inFront } }); for (const q of PARAMS) { const v = get(s[t]!, q.path); if (typeof v === 'number' && Number.isFinite(v)) p = set(p, q.path, v); } this.cur[t] = p; }
    } catch { /* 壊れた保存値は無視 */ }
  }
  refresh() {
    const p = this.effective(this.target);
    for (const t of ['D', 'E']) $('t' + t).classList.toggle('on', this.target === t);
    let n = 0;
    for (const q of PARAMS) {
      const lock = q.path === 'gait.stride' && this.sameSpeed(), ch = this.changed(q.path) && !lock; if (ch) n++;
      for (const k of ['q:', 'p:']) {
        const r = this.rows.get(k + q.path); if (!r) continue;
        const v = get(p, q.path); if (Number(r.input.value) !== v) r.input.value = String(v);
        r.input.disabled = lock; r.out.textContent = `${Number(v.toFixed(2))}${q.unit ? ' ' + q.unit : ''}${lock ? ' (自動)' : ''}`; r.row.classList.toggle('ch', ch);
      }
    }
    $('tuneState').textContent = n ? `${this.target}: ${n} 項目を変更中` : `${this.target}: 初期値`;
    $('bReset').toggleAttribute('disabled', this.cur[this.target] === this.base[this.target]);
  }
}
