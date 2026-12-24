// 制作工程そのもののテスト (ブラウザ不要)
import { loadCore, loadAll, characters, readPng, sourceOf, profiles, json } from '../tools/load.mjs'; import { score } from '../tools/score.mjs';
const FX = 0.7071, FY = 0.4056;
export async function ingest(ok, note) {
  const C = await loadCore(), acc = [];
  for (const c of characters()) { const g = C.ingest(readPng(sourceOf(c)), c.ingest); if (c.source) { note(`${c.id}: 正解データなし`, '目視のみで評価 (自分で描いた絵ではない)'); continue; }
    const A = score(C, c, g.native, C.segment(g.native, c.kit).labels), B = score(C, c, g.native, C.segment(g.native, c.kit, c.edits).labels); acc.push([A.acc, B.acc]);
    ok(`${c.id}: 原画 PNG → ドット絵の復元 (外形の一致 0.99 以上・色の差 4 以下)`, A.alphaIoU > 0.99 && A.colorErr < 4, `外形 ${A.alphaIoU.toFixed(3)}, 色の差 ${A.colorErr.toFixed(1)}`);
    ok(`${c.id}: パーツ分割 自動 70% 以上・修正後 94% 以上`, A.acc > 0.7 && B.acc > 0.94, `自動 ${(A.acc * 100).toFixed(1)}% → 修正後 ${(B.acc * 100).toFixed(1)}%`); }
  note('自動分割の平均', `${(acc.reduce((a, v) => a + v[0], 0) / acc.length * 100).toFixed(1)}% → ${(acc.reduce((a, v) => a + v[1], 0) / acc.length * 100).toFixed(1)}%`);
  const e = C.resolve('E_guard_v2', profiles()), b = C.resolve('E_guard', profiles()); ok('E の新しい採用候補: 指定の 7 項目', e.gait.cadence === 3 && e.body.bob === 1.05 && e.body.lean === 8.5 && e.arm.swing === 4 && e.weapon.sway === 0 && e.shield.sway === 0.6 && e.cloth.capeSway === 1.6);
  const W = new Set(['gait.cadence', 'gait.stride', 'body.bob', 'body.lean', 'arm.swing', 'weapon.sway', 'shield.sway', 'cloth.capeSway']), df = []; for (const g of ['gait', 'body', 'arm', 'weapon', 'shield', 'cloth', 'stance']) for (const k in b[g]) if (b[g][k] !== e[g][k] && !W.has(`${g}.${k}`)) df.push(`${g}.${k}`); ok('E の新しい採用候補: ほかの値は既存 E のまま', !df.length, df.join(','));
}
export async function motion(ok, note, ids) {
  const C = await loadCore(), all = loadAll(C, ids);
  for (const { c, char, views, sets } of all) {
    const bow = c.kit.weapon === 'bow', T = c.name; ok(`${T}: 分割して組み直すと原画と 1 画素も違わない`, C.restDiff(char) === 0);
    const nat = new Set(char.native.d); let off = 0, clip = 0, hold = 0, minBody = 1, frames = 0, two = 0; const sideBad = [], list = [];
    for (const [s, m] of Object.entries(sets)) for (const v of C.VIEWS) for (const a of C.ANIMS) for (let i = 0; i < m.info[a].frames; i++) {
      const im = m.frame(v, a, i), k = m.skel(v, a, i), d = im.d; frames++; list.push([`${s}_${v}`, `${s}/${v}/${a}/${i}`, im]);
      if (v === 'fr') for (const q of d) if (!nat.has(q)) off++;
      for (let x = 0; x < C.CW; x++) if (d[x] || d[(C.CH - 1) * C.CW + x]) clip++; for (let y = 0; y < C.CH; y++) if (d[y * C.CW] || d[y * C.CW + C.CW - 1]) clip++;
      const h = (bow ? k.arm2 : k.arm).at(-1); hold = Math.max(hold, Math.hypot(k.sword[0][0] - h[0], k.sword[0][1] - h[1]));
      if (bow && s === 'guard') { const r = k.arm.at(-1); two = Math.max(two, Math.hypot(r[0] - h[0], r[1] - h[1])); }
      const cs = C.comps(Uint8Array.from(d, (q) => (q ? 1 : 0)), C.CW, C.CH).map((q) => q.length), n = cs.reduce((p, q) => p + q, 0); minBody = Math.min(minBody, Math.max(...cs) / n);
      if (a === 'walk' && s === 'walk') { const S1 = k.arm[0][0], S2 = (k.arm2[0] ?? k.shield)[0], want = v[0] === 'f' ? S1 < S2 : S1 > S2; if (!want) sideBad.push(v); }
    }
    ok(`${T}: 前右の全コマが原画の色だけ`, off === 0, `${off} 画素`); ok(`${T}: コマの枠からはみ出さない`, clip === 0, `${clip} 画素`);
    ok(`${T}: 武器が持ち手から離れない (全 ${frames} コマ)`, hold < 1.6, `最大 ${hold.toFixed(2)}px`); ok(`${T}: 4 方向とも右腕と左腕の側が正しい (利き手が反転しない)`, !sideBad.length, [...new Set(sideBad)].join(','));
    ok(`${T}: 体がばらばらにならない (最大のかたまりが 93% 以上)`, minBody > 0.93, `最小 ${(minBody * 100).toFixed(1)}%`);
    if (bow) ok(`${T}: 構えでは右手が弦の位置に届く`, two > 2 && two < 16, `両手の間隔 最大 ${two.toFixed(1)}px`);
    if (c.kit.weapon === 'staff') { const m = sets.walk, I = m.info.walk; for (const v of ['fr', 'bl']) { let cum = 0, x0 = null, mv = 0, n = 0; const dir = v === 'fr' ? 1 : -1; for (let r = 0; r < 2; r++) for (let i = 0; i < I.frames; i++) { const [g0, tp] = m.skel(v, 'walk', i).sword, u = Math.hypot(tp[0] - g0[0], tp[1] - g0[1]), L = m.buttLen(m.views[v]), t = [g0[0] + (g0[0] - tp[0]) / u * L, g0[1] + (g0[1] - tp[1]) / u * L], ph = (i / I.frames + 0.5) % 1, wx = t[0] + dir * FX * cum, wy = t[1] + FY * cum * (v === 'fr' ? 1 : -1); if (ph < 0.6) { if (x0) mv = Math.max(mv, Math.hypot(wx - x0[0], wy - x0[1])); else x0 = [wx, wy]; n++; } else x0 = null; cum += I.adv[i]; } note(`${T}: 突いた杖の先のずれ (${v})`, `最大 ${mv.toFixed(2)}px / ${n} コマ`); ok(`${T}: 杖を突いている間 (${v})、杖の先が地面の 1 点から動かない (2px 未満)`, mv < 2, `最大 ${mv.toFixed(2)}px`); } }
    const at = C.packAtlas(list); let bad = 0; for (const [, k, im] of list) { const u = C.unpack(at, k, C.CW, C.CH); for (let i = 0; i < u.length; i++) if (u[i] !== im.d[i]) bad++; } const px = at.pages.reduce((a, p) => a + p.w * p.h, 0), full = list.length * C.CW * C.CH * 4;
    ok(`${T}: 書き出した素材から全コマを 1 画素も違わず復元 (容量 1/10 以下)`, bad === 0 && px * 10 < full, `${(full / 2 ** 20).toFixed(1)}MB → ${(px / 2 ** 20).toFixed(2)}MB`);
    const h = (m) => { let q = 0; for (let i = 0; i < 6; i++) for (const p of m.frame('fr', 'walk', i).d) q = (q * 31 + p) | 0; return q; }; ok(`${T}: 通常歩行と戦闘歩行が別の動き`, h(sets.walk) !== h(sets.guard));
  }
}
export async function swaps(ok, note) {
  const C = await loadCore(), all = loadAll(C, characters().map((c) => c.id)), pr = profiles(); let n = 0, err = [], hold = 0, empty = 0; const g = {};
  for (const a of all) for (const b of all) if (a !== b) for (const slot of Object.keys(C.SLOTS)) { const q = C.compat(a.char, b.char, slot); if (!q.ok) continue; n++; g[q.grade] = (g[q.grade] ?? 0) + 1; try { const c = C.swap(a.char, b.char, slot), m = new C.CharMotion(c, C.resolve(a.c.profiles.walk, pr)); for (const v of C.VIEWS) { const im = m.frame(v, 'walk', 3), k = m.skel(v, 'walk', 3); if (im.d.filter(Boolean).length < 400) empty++; if (slot === 'weapon' && a.c.kit.weapon !== 'bow' && b.c.kit.weapon !== 'bow') { const h = k.arm.at(-1); hold = Math.max(hold, Math.hypot(k.sword[0][0] - h[0], k.sword[0][1] - h[1])); } } } catch (e) { err.push(`${a.c.id}<-${b.c.id}/${slot}: ${e.message}`); } }
  ok(`パーツ交換: ${n} 通りすべてで 4 方向の歩行を作れる`, !err.length && !empty, err.slice(0, 2).join(' | ')); ok('パーツ交換: 武器を替えても手から離れない', hold < 1.6, `最大 ${hold.toFixed(2)}px`); note('パーツ交換の判定', JSON.stringify(g));
  const e = json('assets/edit_effort.json'); note('90% までのタップ数 (模擬操作)', Object.entries(e).map(([k, v]) => `${k} 関節 ${v.kpEdits} + タップ ${v.tapsTo90}`).join(' / '));
}
