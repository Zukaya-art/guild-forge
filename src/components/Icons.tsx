import type { FacilityId, JobId, QuestType, Slot } from '../game/types';

type P = { size?: number; className?: string };

function Svg({ size = 20, className, children, vb = '0 0 24 24' }: P & { children: React.ReactNode; vb?: string }) {
  return (
    <svg width={size} height={size} viewBox={vb} className={className} fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export const IconSword = (p: P) => (
  <Svg {...p}><path d="M14.5 3H21v6.5L10 20.5 3.5 14z" /><path d="M5 13l6 6M3 21l3-3M16 8l-7 7" /></Svg>
);
export const IconStaff = (p: P) => (
  <Svg {...p}><path d="M6 21L16 8" /><circle cx="17.5" cy="6" r="3" /><path d="M17.5 1.5v1.2M22 6h-1.2M14.2 2.7l.8.8" /></Svg>
);
export const IconDagger = (p: P) => (
  <Svg {...p}><path d="M19 5l-8.5 8.5M19 5l-1 5-7 7M19 5l-5 1" /><path d="M8 13l3 3M4 20l3.5-3.5" /></Svg>
);
export const IconCross = (p: P) => (
  <Svg {...p}><path d="M12 3v18M6 8.5h12" /><path d="M9 21h6" /></Svg>
);
export const IconShield = (p: P) => (
  <Svg {...p}><path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z" /></Svg>
);
export const IconRing = (p: P) => (
  <Svg {...p}><circle cx="12" cy="14" r="6" /><path d="M9.5 5.5L12 3l2.5 2.5L12 8z" /></Svg>
);
export const IconSkull = (p: P) => (
  <Svg {...p}><path d="M12 3a7 7 0 00-7 7c0 2.6 1.4 4 3 5v3h8v-3c1.6-1 3-2.4 3-5a7 7 0 00-7-7z" /><circle cx="9.3" cy="10.5" r="1.4" /><circle cx="14.7" cy="10.5" r="1.4" /><path d="M10 18v3M14 18v3" /></Svg>
);
export const IconLeaf = (p: P) => (
  <Svg {...p}><path d="M5 19c0-8 5-14 15-14 0 10-6 15-14 15" /><path d="M5 19l8-8" /></Svg>
);
export const IconCart = (p: P) => (
  <Svg {...p}><path d="M3 15h13l3-6H7" /><circle cx="7" cy="18.5" r="2" /><circle cx="15" cy="18.5" r="2" /><path d="M7 9V5h6v4" /></Svg>
);
export const IconRuins = (p: P) => (
  <Svg {...p}><path d="M3 21h18M5 21V10M9.5 21V10M14.5 21v-6M19 21V10" /><path d="M3 10l9-6 9 6z" /></Svg>
);
export const IconHome = (p: P) => (
  <Svg {...p}><path d="M3 11l9-7 9 7" /><path d="M5 10v10h14V10" /><path d="M10 20v-5h4v5" /></Svg>
);
export const IconUsers = (p: P) => (
  <Svg {...p}><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" /><circle cx="17" cy="9" r="2.5" /><path d="M17 14c2.6 0 4.5 1.8 4.5 4.5" /></Svg>
);
export const IconScroll = (p: P) => (
  <Svg {...p}><path d="M6 4h11a2 2 0 012 2v12a2 2 0 01-2 2H8" /><path d="M6 4a2 2 0 00-2 2v1h4V6a2 2 0 00-2-2zM8 7v11a2 2 0 11-4 0v-1" /><path d="M11 9h5M11 12.5h5M11 16h3" /></Svg>
);
export const IconChest = (p: P) => (
  <Svg {...p}><path d="M3 10h18v9H3z" /><path d="M3 10a5 5 0 015-5h8a5 5 0 015 5" /><path d="M11 12h2v3h-2zM3 14h8M13 14h8" /></Svg>
);
export const IconCastle = (p: P) => (
  <Svg {...p}><path d="M4 21V8h3v2h2.5V8h5v2H17V8h3v13z" /><path d="M10 21v-5a2 2 0 014 0v5" /><path d="M12 3v5M12 3l3 1.2L12 5.4" /></Svg>
);
export const IconGear = (p: P) => (
  <Svg {...p}><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" /></Svg>
);
export const IconClose = (p: P) => (
  <Svg {...p}><path d="M6 6l12 12M18 6L6 18" /></Svg>
);
export const IconHammer = (p: P) => (
  <Svg {...p}><path d="M14 4l6 6-3 3-6-6z" /><path d="M12.5 8.5L3 18l3 3 9.5-9.5" /></Svg>
);
export const IconBeer = (p: P) => (
  <Svg {...p}><path d="M5 7h10v13H5z" /><path d="M15 10h2.5a2 2 0 012 2v3a2 2 0 01-2 2H15" /><path d="M5 7a2.5 2.5 0 012.5-3c.8-1 3.7-1 4.5 0A2.5 2.5 0 0115 7" /><path d="M8.5 11v6M11.5 11v6" /></Svg>
);
export const IconTarget = (p: P) => (
  <Svg {...p}><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="4" /><circle cx="12" cy="12" r=".8" /></Svg>
);
export const IconBed = (p: P) => (
  <Svg {...p}><path d="M3 19V6M3 15h18v4M21 15v-3a3 3 0 00-3-3h-7v6" /><circle cx="7" cy="11.5" r="2" /></Svg>
);
export const IconBoard = (p: P) => (
  <Svg {...p}><path d="M3 4h18v12H3z" /><path d="M7 20l2-4M17 20l-2-4" /><path d="M6 7h5v4H6zM13 7h5M13 10h4M13 13h5" /></Svg>
);
export const IconCoin = ({ size = 16, className }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="10" fill="#d9a441" stroke="#8a6420" strokeWidth="1.5" />
    <circle cx="12" cy="12" r="6.5" fill="none" stroke="#f6d78b" strokeWidth="1.2" />
    <path d="M12 8.5v7M10 10.5h4" stroke="#8a6420" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);
export const IconStar = ({ size = 12, className, filled = true }: P & { filled?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path d="M12 2.5l2.9 6.2 6.6.7-5 4.5 1.4 6.6L12 17.2l-5.9 3.3 1.4-6.6-5-4.5 6.6-.7z" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
  </svg>
);

export function JobIcon({ job, ...p }: P & { job: JobId }) {
  switch (job) {
    case 'warrior': return <IconSword {...p} />;
    case 'mage': return <IconStaff {...p} />;
    case 'scout': return <IconDagger {...p} />;
    case 'priest': return <IconCross {...p} />;
  }
}

export function QuestIcon({ type, ...p }: P & { type: QuestType }) {
  switch (type) {
    case 'hunt': return <IconSkull {...p} />;
    case 'gather': return <IconLeaf {...p} />;
    case 'escort': return <IconCart {...p} />;
    case 'ruins': return <IconRuins {...p} />;
  }
}

export function SlotIcon({ slot, ...p }: P & { slot: Slot }) {
  switch (slot) {
    case 'weapon': return <IconSword {...p} />;
    case 'armor': return <IconShield {...p} />;
    case 'accessory': return <IconRing {...p} />;
  }
}

export function FacilityIcon({ id, ...p }: P & { id: FacilityId }) {
  switch (id) {
    case 'hq': return <IconCastle {...p} />;
    case 'tavern': return <IconBeer {...p} />;
    case 'training': return <IconTarget {...p} />;
    case 'smithy': return <IconHammer {...p} />;
    case 'barracks': return <IconBed {...p} />;
    case 'board': return <IconBoard {...p} />;
  }
}

/** ギルドの紋章ロゴ */
export function Crest({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="cg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f3d27a" />
          <stop offset="1" stopColor="#a8742a" />
        </linearGradient>
      </defs>
      <path d="M32 4l24 8v17c0 15-10.5 26-24 31C18.5 55 8 44 8 29V12z" fill="#1f1912" stroke="url(#cg)" strokeWidth="3" />
      <path d="M22 44L42 20M42 44L22 20" stroke="url(#cg)" strokeWidth="4" strokeLinecap="round" />
      <path d="M19 41l6 6M45 41l-6 6" stroke="url(#cg)" strokeWidth="4" strokeLinecap="round" />
      <circle cx="32" cy="32" r="5" fill="#8b2b2b" stroke="url(#cg)" strokeWidth="2" />
    </svg>
  );
}
