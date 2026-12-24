// 素材の自動計測 (画素から測る)。見た目の自然さを証明するものではない
export function measure(E, set) {
  const pal = new Set(); for (const v of E.VIEWS) for (const l of Object.values(set.rig[v].layers)) for (const c of l.img.d) if (c) pal.add(c);
  const out = {}; const CW = 128, CH = 88, FX = E.FX, FY = E.FY, K = E.K;
  const pieces = (d) => { const s = new Uint8Array(d.length); let n = 0; for (let i = 0; i < d.length; i++) if (d[i] && !s[i]) { n++; const st = [i]; s[i] = 1; while (st.length) { const p = st.pop(), x = p % CW, y = (p / CW) | 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const X = x + a, Y = y + b, q = Y * CW + X; if (X >= 0 && X < CW && Y >= 0 && Y < CH && d[q] && !s[q]) { s[q] = 1; st.push(q); } } } } return n; };
  const touch = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i]) { const x = i % CW, y = (i / CW) | 0; for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) { const X = x + p, Y = y + q; if (X >= 0 && X < CW && Y >= 0 && Y < CH && b[Y * CW + X]) return true; } } return false; };
  const count = (d) => { let n = 0; for (const c of d) if (c) n++; return n; };
  for (const v of E.VIEWS) for (const a of E.ANIMS) {
    const info = set.info[a], N = info.frames, R = set.rig[v], sx = FX * (R.mirror ? -1 : 1), sy = FY * (R.front ? 1 : -1);
    const m = { frames: N, offPalette: 0, legPieces: 0, swordDetached: 0, clipped: 0, slidePx: null };
    for (let i = 0; i < N; i++) {
      const im = set.frame(v, a, i).d; for (const c of im) if (c && !pal.has(c)) m.offPalette++;
      for (let x = 0; x < CW; x++) if (im[x] || im[(CH - 1) * CW + x]) m.clipped++;
      for (let y = 0; y < CH; y++) if (im[y * CW] || im[y * CW + CW - 1]) m.clipped++;
      for (const l of ['leg_f', 'leg_b']) m.legPieces = Math.max(m.legPieces, pieces(set.frame(v, a, i, l).d));
      if (!touch(set.frame(v, a, i, 'sword').d, set.frame(v, a, i, 'arm_l').d)) m.swordDetached++;
    }
    if (info.adv && a !== 'start' && a !== 'stop') {
      let worst = 0; const cum = [0]; for (const s of info.adv) cum.push(cum.at(-1) + s);
      for (const l of ['leg_f', 'leg_b']) {
        let run = [];
        const flush = () => { if (run.length > 1) { const rg = (k) => Math.max(...run.map((r) => r[k])) - Math.min(...run.map((r) => r[k])); worst = Math.max(worst, Math.min(rg(0), rg(1)), rg(2)); } run = []; };
        for (let k = 0; k < (info.loop ? 2 * N : N); k++) {
          const i = k % N, c = set.seqs[a].frame(i).legs[l].contact, g = c === 'toe' ? 't' : 'h';
          if (run.length && (c === 'air' || run[0][3] !== g)) flush();
          if (c === 'air') continue;
          const d = set.frame(v, a, i, l).d; let yb = CH - 1; const row = (y) => { const xs = []; for (let x = 0; x < CW; x++) if (d[y * CW + x]) xs.push(x); return xs; }; while (!row(yb).length) yb--;
          const xs = row(yb), r = cum[i] + cum[N] * Math.floor(k / N), ry = info.course ? info.course.rootY[i] : 0;
          run.push([xs[0] + r * sx, xs.at(-1) + r * sx, yb + r * sy - K * ry, g]);
        }
        flush();
      }
      m.slidePx = Math.round(worst * 100) / 100;
    }
    out[`${v}/${a}`] = m;
  }
  return out;
}
/** 歩行 1 周期での剣先・剣の角度・盾の動き (体=骨盤の上下動を除く)。視点 v の画素の範囲から測る */
export function sway(E, set, v = 'fr') {
  const N = set.info.walk.frames, P = { sword: [], shield: [] };
  for (let i = 0; i < N; i++) {
    const b = Math.floor(E.K * set.seqs.walk.frame(i).drop + 0.5);
    for (const k of ['sword', 'shield']) {
      const d = set.frame(v, 'walk', i, k).d; let sx = 0, sy = 0, n = 0, low = [0, 0];
      const px = []; for (let q = 0; q < d.length; q++) if (d[q]) { const x = q % 128, y = (q / 128) | 0; sx += x; sy += y; n++; px.push([x, y]); }
      const cx = sx / n, cy = sy / n; let sxx = 0, syy = 0, sxy = 0; for (const [x, y] of px) { sxx += (x - cx) ** 2; syy += (y - cy) ** 2; sxy += (x - cx) * (y - cy); }
      P[k].push({ x: cx, y: cy - b, a: (Math.atan2(2 * sxy, sxx - syy) * 90) / Math.PI }); void low;
    }
  }
  const rg = (a) => Math.max(...a) - Math.min(...a), r1 = (x) => Math.round(x * 10) / 10;
  const ang = (a) => Math.min(rg(a), rg(a.map((x) => (x < 0 ? x + 180 : x))));
  const f = (k) => ({ dx: r1(rg(P[k].map((p) => p.x))), dy: r1(rg(P[k].map((p) => p.y))), deg: r1(ang(P[k].map((p) => p.a))) });
  return { sword: f('sword'), shield: f('shield') };
}
