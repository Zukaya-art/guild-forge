import { useEffect, type ReactNode } from 'react';
import { RARITIES } from '../game/data';
import type { Rarity } from '../game/types';
import { IconClose, IconCoin, IconStar } from './Icons';

export function fmtGold(n: number) {
  return Math.floor(n).toLocaleString('ja-JP');
}

export function fmtDuration(ms: number) {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  if (sec < 60) return `${sec}秒`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m < 60) return s ? `${m}分${s}秒` : `${m}分`;
  const h = Math.floor(m / 60);
  return `${h}時間${m % 60}分`;
}

export function pct(v: number) {
  return `${Math.round(v * 100)}%`;
}

export function Gold({ value, className }: { value: number; className?: string }) {
  return (
    <span className={`gold ${className ?? ''}`}>
      <IconCoin size={14} />
      {fmtGold(value)}
    </span>
  );
}

export function Bar({ value, max, kind = 'gold', label }: { value: number; max: number; kind?: 'gold' | 'exp' | 'fatigue' | 'green'; label?: string }) {
  const w = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className={`bar bar-${kind}`} role="progressbar" aria-valuenow={Math.round(w)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className="bar-fill" style={{ width: `${w}%` }} />
    </div>
  );
}

export function Stars({ n, max = 5 }: { n: number; max?: number }) {
  return (
    <span className="stars" aria-label={`才能${n}`}>
      {Array.from({ length: max }, (_, i) => <IconStar key={i} filled={i < n} size={11} />)}
    </span>
  );
}

export function RarityTag({ rarity }: { rarity: Rarity }) {
  return <span className={`rtag r-${rarity}`}>{RARITIES[rarity].name}</span>;
}

export function Sheet({ title, onClose, children, footer }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <div className="sheet-title">{title}</div>
          <button className="icon-btn" onClick={onClose} aria-label="閉じる"><IconClose /></button>
        </div>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="section-title">
      <h2>{children}</h2>
      {right}
    </div>
  );
}
