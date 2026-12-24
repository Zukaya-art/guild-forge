// エンジンと素材の自動チェック (ブラウザなし)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadEngine, readPng, ROOT } from '../tools/load.mjs';
import { measure, sway } from '../tools/measure.mjs';
import { parity } from '../tools/parity.mjs';
export async function run(ok, note) {
  const L = await loadEngine(), { E, set, profiles } = L, params = JSON.parse(readFileSync(join(ROOT, 'profiles/parameters.json'), 'utf8')).groups.flatMap((g) => g.params);
  const p = await parity(L);
  ok('非回帰: 新エンジンで Vol.3 方式B を再現 (全方向・全動作)', p.badPx === 0 && p.skel <= 0.011, `${p.frames} コマ, 違う画素 ${p.badPx} / ${p.total}`);
  const S = { B: set('B_vol3'), D: set('D_march'), E: set('E_guard') };
  for (const k of ['D', 'E']) {
    const m = Object.values(measure(E, S[k])), sum = (f) => m.reduce((a, x) => a + x[f], 0);
    ok(`${k}: 元絵のパレット以外の色なし`, sum('offPalette') === 0);
    ok(`${k}: 足滑り ≤ 1px (立脚中・画素で計測・全方向/階段/走り)`, Math.max(...m.map((x) => x.slidePx ?? 0)) <= 1, `最大 ${Math.max(...m.map((x) => x.slidePx ?? 0))}px`);
    ok(`${k}: 脚が切れない`, m.every((x) => x.legPieces === 1));
    ok(`${k}: 剣と手が離れない (全コマ)`, sum('swordDetached') === 0, `${sum('frames')} コマ`);
    ok(`${k}: 絵が枠からはみ出さない`, sum('clipped') === 0);
    // 焼き込み済みアトラス = いまのエンジンの出力
    const at = readPng(join(ROOT, 'assets', k + '.png')), mt = JSON.parse(readFileSync(join(ROOT, 'assets/motion.json'), 'utf8')).characters[k]; let bad = 0;
    for (const v of E.VIEWS) for (const a of E.ANIMS) for (let i = 0; i < mt.anims[a].frames; i++) { const im = S[k].frame(v, a, i).d, x0 = (i % 12) * 128, y0 = (mt.rows[v][a] + Math.floor(i / 12)) * 88; for (let q = 0; q < im.length; q++) if (at.d[(y0 + ((q / 128) | 0)) * at.w + x0 + (q % 128)] !== im[q]) bad++; }
    ok(`${k}: アトラス画像がプロファイルの内容と一致`, bad === 0, `違う画素 ${bad}`);
  }
  for (const v of E.VIEWS) {
    const b = sway(E, S.B, v), d = sway(E, S.D, v), e = sway(E, S.E, v);
    ok(`揺れの抑制 (${v}): D・E の剣の角度の振れが B の半分以下、盾は 1px 以内`, d.sword.deg < b.sword.deg / 2 && e.sword.deg < b.sword.deg / 2 && d.shield.dx <= 1 && e.shield.dx <= 1, `剣 B ${b.sword.deg}° / D ${d.sword.deg}° / E ${e.sword.deg}°, 盾 B ${b.shield.dx}px / D ${d.shield.dx}px / E ${e.shield.dx}px`);
    ok(`完全な静止ではない (${v}): D・E の剣も動く`, d.sword.dx >= 1 && e.sword.dx >= 1);
  }
  // D と E の見分け: 影絵 (輪郭) がどれだけ違うか
  const diff = E.VIEWS.map((v) => { const a = S.D.frame(v, 'idle', 0).d, b = S.E.frame(v, 'idle', 0).d; let x = 0, u = 0; for (let i = 0; i < a.length; i++) { if (a[i] || b[i]) u++; if (!!a[i] !== !!b[i]) x++; } return Math.round((100 * x) / u); });
  ok('D と E は輪郭だけでも見分けられる (4 方向, 輪郭の差 ≥ 15%)', Math.min(...diff) >= 15, diff.map((x) => x + '%').join(' / '));
  // つながり: 歩き始め→歩行、歩行→止まり、止まり→待機 で剣の角度・手の位置が飛ばない
  for (const k of ['D', 'E']) {
    let ang = 0, hand = 0; const s = S[k], J = (v, a, i) => s.joints(v, a, i);
    for (const v of E.VIEWS) {
      const n = s.info.walk.frames, e0 = Math.round(s.info.start.endPhase * n);
      for (const [a, b] of [[['start', s.info.start.frames - 1], ['walk', e0]], [['walk', n - 1], ['stop', 0]], [['stop', s.info.stop.frames - 1], ['idle', 0]], [['walk', n / 2 - 1], ['stairs_up', 0]], [['stairs_up', s.info.stairs_up.frames - 1], ['walk', 0]], [['walk', n / 2 - 1], ['stairs_down', 0]], [['stairs_down', s.info.stairs_down.frames - 1], ['walk', 0]]]) {
        const p1 = J(v, ...a), p2 = J(v, ...b); ang = Math.max(ang, Math.abs(p1.swordRot - p2.swordRot)); hand = Math.max(hand, Math.hypot(p1.hand[0] - p2.hand[0], p1.hand[1] - p2.hand[1]));
      }
    }
    ok(`${k}: 動作のつなぎ目で剣と手が飛ばない`, ang <= 3 && hand <= 3, `剣 ${ang}°, 手 ${hand.toFixed(1)}px`);
  }
  // 調整範囲の端: どの値でも壊れない
  let n = 0; const bad = [];
  for (const id of ['D_march', 'E_guard']) for (const q of params) for (const val of [q.min, q.max]) {
    const [g, k] = q.path.split('.'), s = set(id, { [g]: { [k]: val } }); n++;
    for (const v of ['fr', 'bl']) for (const [a, i] of [['idle', 0], ['walk', 2], ['walk', 7], ['start', 2], ['stop', 4], ['stairs_up', 11], ['stairs_down', 13]]) {
      const im = s.frame(v, a, i).d; let c = 0; for (const x of im) if (x) c++;
      const f = s.seqs[a].frame(i); if (c < 900 || c > 2600 || !Number.isFinite(f.drop) || !Object.values(f.legs).every((l) => l.knee.every(Number.isFinite))) bad.push(`${id} ${q.path}=${val} ${v}/${a} ${c}`);
    }
  }
  ok('調整範囲の端でも絵が壊れない', bad.length === 0, bad.slice(0, 2).join(' | ') || `${n} 通り`);
  let sl = 0; for (const c of [1.8, 2.2, 3, 3.6]) { const m = measure(E, set('D_march', { gait: { cadence: c, stride: 26.4 / c } })); sl = Math.max(sl, ...['fr/walk', 'fl/walk', 'br/walk', 'bl/walk'].map((k) => m[k].slidePx)); }
  ok('歩調を変えても足が滑らない (1.8〜3.6 歩/秒)', sl <= 1, `最大 ${sl}px`);
  for (const id of Object.keys(profiles)) { const r = E.resolve(id, profiles), miss = params.filter((q) => typeof E.get(r, q.path) !== 'number' || (id !== 'B_vol3' && (E.get(r, q.path) < q.min || E.get(r, q.path) > q.max))); ok(`設定ファイル ${id}: 項目がそろい範囲内`, miss.length === 0, miss.map((q) => q.path).join(',')); }
  const t0 = performance.now(); const f = set('D_march', { arm: { swing: 5 } }); f.frame('fr', 'walk', 0); note('値の変更 → 最初の 1 コマが出るまで (Node)', `${(performance.now() - t0).toFixed(1)}ms`);
}
