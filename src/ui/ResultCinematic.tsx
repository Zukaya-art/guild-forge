// ===== 帰還報告の演出: 結果発表 → 宝箱開封 → レベルアップ =====
import { useEffect, useMemo, useState } from 'react';
import { CharSprite, ItemIcon, UiIcon } from '../components/Pixel';
import { RARITIES, RARITY_ORDER } from '../game/data';
import { lookOf } from '../gfx/draw';
import { composeChest } from '../gfx/sprites';
import { cachedDataUrl } from '../gfx/pixel';
import type { Rarity, Report } from '../game/types';
import { useGame } from '../store';

const LABEL = { great: '大成功!!', success: '成功!', failure: '失敗…' } as const;

type Stage = 'outcome' | 'loot' | 'level';

function useCountUp(target: number, run: boolean, ms = 900) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!run) return;
    let raf = 0;
    const st = performance.now();
    const step = (p: number) => {
      const k = Math.min(1, (p - st) / ms);
      setV(Math.round(target * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, run, ms]);
  return v;
}

export function ResultCinematic({ reports, onClose }: { reports: Report[]; onClose: () => void }) {
  const s = useGame();
  const items = reports.flatMap((r) => r.items ?? r.itemNames.map((n, i) => ({ id: `${r.id}-${i}`, baseId: 'sword', name: n.name, rarity: n.rarity, slot: 'weapon' as const })));
  const levelUps = reports.flatMap((r) => r.levelUps);
  const stages: Stage[] = ['outcome', ...(items.length ? (['loot'] as Stage[]) : []), ...(levelUps.length ? (['level'] as Stage[]) : [])];
  const [idx, setIdx] = useState(0);
  const stage = stages[Math.min(idx, stages.length - 1)];
  const last = idx >= stages.length - 1;
  const next = () => (last ? onClose() : setIdx(idx + 1));

  const best: 'great' | 'success' | 'failure' = reports.some((r) => r.outcome === 'great') ? 'great' : reports.some((r) => r.outcome === 'success') ? 'success' : 'failure';
  const totalGold = reports.reduce((a, r) => a + r.gold, 0);
  const totalExp = reports.reduce((a, r) => a + r.exp, 0);
  const totalFame = reports.reduce((a, r) => a + (r.fame ?? 0), 0);
  const gold = useCountUp(totalGold, stage === 'outcome');
  const memberIds = [...new Set(reports.flatMap((r) => r.memberIds ?? []))].slice(0, 4);
  const members = memberIds.map((id) => s.adventurers.find((a) => a.id === id)).filter(Boolean) as typeof s.adventurers;

  return (
    <div className={`cine cine-${stage} cine-${best}`} role="dialog" aria-modal="true" data-testid="report" onClick={next}>
      <div className="cine-rays" />
      {stage === 'outcome' && (
        <div className="cine-body">
          <div className={`stamp o-${best}`}>{LABEL[best]}</div>
          {reports.length === 1 ? (
            <div className="cine-quest">{reports[0].questName}</div>
          ) : (
            <div className="cine-multi">
              {reports.map((r) => (
                <div key={r.id} className="cine-multi-row">
                  <span className={`outcome o-${r.outcome}`}>{LABEL[r.outcome].replace(/[!…]/g, '')}</span>
                  <span className="ellipsis">{r.questName}</span>
                </div>
              ))}
            </div>
          )}
          <div className="cine-party">
            {members.map((m, i) => (
              <div key={m.id} className="cine-hero" style={{ animationDelay: `${i * 0.12}s` }}>
                <CharSprite look={lookOf(m, s.inventory)} pose={best === 'failure' ? 'hurt' : 'cheer'} scale={3} fps={best === 'failure' ? 1 : 4} />
              </div>
            ))}
          </div>
          <div className="cine-rewards">
            <div className="reward-pill"><UiIcon id="coin" scale={2} /> <b className="num">+{gold.toLocaleString('ja-JP')}</b> G</div>
            <div className="reward-pill"><UiIcon id="star" scale={2} /> <b className="num">+{totalExp}</b> EXP</div>
            {totalFame > 0 && <div className="reward-pill">名声 <b className="num">+{totalFame}</b></div>}
          </div>
          {best !== 'failure' && <Confetti n={best === 'great' ? 40 : 18} />}
        </div>
      )}
      {stage === 'loot' && <LootStage items={items} key="loot" />}
      {stage === 'level' && (
        <div className="cine-body">
          <div className="levelup-title">LEVEL UP!</div>
          <div className="lv-list">
            {levelUps.map((l, i) => {
              const adv = s.adventurers.find((a) => a.id === l.id || a.name === l.name);
              return (
                <div key={i} className="lv-card" style={{ animationDelay: `${i * 0.2}s` }}>
                  {adv && <div className="lv-hero"><CharSprite look={lookOf(adv, s.inventory)} pose="cheer" scale={3} fps={4} /></div>}
                  <div>
                    <div className="lv-name">{l.name}</div>
                    <div className="lv-num">Lv.{l.from ?? l.level - 1} <span className="arrow">▶</span> <b>Lv.{l.level}</b></div>
                  </div>
                </div>
              );
            })}
          </div>
          <Confetti n={30} gold />
        </div>
      )}
      <div className="cine-foot" onClick={(e) => e.stopPropagation()}>
        <div className="cine-dots">{stages.map((st, i) => <span key={st} className={i === idx ? 'on' : ''} />)}</div>
        {!last && <button className="btn btn-sm" onClick={next}>次へ ▶</button>}
        <button className="btn btn-gold" onClick={onClose} data-testid="report-ok">{last ? '確認' : 'スキップ'}</button>
      </div>
    </div>
  );
}

function LootStage({ items }: { items: { id: string; baseId: string; name: string; rarity: Rarity }[] }) {
  const [open, setOpen] = useState(false);
  const bestRarity = items.reduce<Rarity>((b, i) => (RARITY_ORDER.indexOf(i.rarity) > RARITY_ORDER.indexOf(b) ? i.rarity : b), 'common');
  const big = bestRarity === 'epic' || bestRarity === 'legendary';
  useEffect(() => {
    const t = window.setTimeout(() => setOpen(true), 900);
    return () => window.clearTimeout(t);
  }, []);
  const closedUrl = useMemo(() => cachedDataUrl(`chest|false|${bestRarity}`, () => composeChest(false, bestRarity), 6), [bestRarity]);
  const openUrl = useMemo(() => cachedDataUrl(`chest|true|${bestRarity}`, () => composeChest(true, bestRarity), 6), [bestRarity]);
  return (
    <div className={`cine-body loot r-${bestRarity} ${open ? 'is-open' : ''}`}>
      {open && big && <div className={`flash flash-${bestRarity}`} />}
      <div className="chest-wrap">
        <div className={`beam beam-${bestRarity}`} />
        <img className={`chest ${open ? '' : 'shake'}`} src={open ? openUrl : closedUrl} alt="宝箱" />
      </div>
      {open && big && <div className={`rarity-banner rb-${bestRarity}`}>{RARITIES[bestRarity].name.toUpperCase()}!</div>}
      <div className="loot-cards">
        {open && items.map((it, i) => (
          <div key={it.id} className={`loot-card lc-${it.rarity}`} style={{ animationDelay: `${0.15 + i * 0.18}s` }}>
            <div className="loot-icon"><ItemIcon baseId={it.baseId} rarity={it.rarity} scale={3} /></div>
            <div className={`loot-name r-text-${it.rarity}`}>{it.name}</div>
            <div className={`rtag r-${it.rarity}`}>{RARITIES[it.rarity].name}</div>
          </div>
        ))}
      </div>
      {!open && <div className="cine-hint">宝箱を開けています…</div>}
    </div>
  );
}

export function Confetti({ n = 24, gold = false }: { n?: number; gold?: boolean }) {
  const bits = useMemo(
    () => Array.from({ length: n }, (_, i) => ({
      left: Math.random() * 100,
      delay: Math.random() * 0.8,
      dur: 1.6 + Math.random() * 1.4,
      color: gold ? ['#ffd060', '#fff4b0', '#f0a030'][i % 3] : ['#ffd060', '#ff6a5a', '#6fcf6a', '#5aa7ff', '#c27bff'][i % 5],
      size: 3 + Math.floor(Math.random() * 3),
    })),
    [n, gold],
  );
  return (
    <div className="confetti" aria-hidden="true">
      {bits.map((b, i) => (
        <i key={i} style={{ left: `${b.left}%`, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s`, background: b.color, width: b.size, height: b.size }} />
      ))}
    </div>
  );
}
