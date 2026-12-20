// ===== ドット絵を <img>/<div> として表示する React コンポーネント =====
import { useMemo, type CSSProperties } from 'react';
import { composeCharacter, spriteKey, SPRITE_H, SPRITE_W, type Pose } from '../gfx/character';
import { lookOf, type CharLook } from '../gfx/draw';
import { cachedCanvas, createImage, type PixelImage } from '../gfx/pixel';
import { composeCart, composeChest, composeHerb, composeItemIcon, composeMonster, composeUiIcon, type MonsterKind } from '../gfx/sprites';
import { questEmblem } from '../gfx/expedition';
import type { Adventurer, Equipment, Rarity } from '../game/types';

const stripCache = new Map<string, string>();

/** 複数フレームを横に並べたスプライトシートの dataURL */
function stripUrl(key: string, frames: (() => PixelImage)[], scale: number): { url: string; w: number; h: number } {
  const k = `${key}@${scale}`;
  const first = cachedCanvas(`${key}#0`, frames[0]);
  const w = first.width * scale;
  const h = first.height * scale;
  let url = stripCache.get(k);
  if (!url) {
    const c = document.createElement('canvas');
    c.width = w * frames.length;
    c.height = h;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      frames.forEach((f, i) => ctx.drawImage(cachedCanvas(`${key}#${i}`, f), i * w, 0, w, h));
    }
    url = c.toDataURL();
    stripCache.set(k, url);
  }
  return { url, w, h };
}

function Strip({ id, frames, scale, fps = 2, className, style, flip, label }: {
  id: string; frames: (() => PixelImage)[]; scale: number; fps?: number; className?: string; style?: CSSProperties; flip?: boolean; label?: string;
}) {
  const s = useMemo(() => stripUrl(id, frames, scale), [id, scale]); // eslint-disable-line react-hooks/exhaustive-deps
  const n = frames.length;
  return (
    <div
      className={`pxstrip ${className ?? ''}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      style={{
        width: s.w,
        height: s.h,
        backgroundImage: `url(${s.url})`,
        backgroundSize: `${s.w * n}px ${s.h}px`,
        animation: n > 1 ? `strip${n} ${n / fps}s steps(${n}) infinite` : undefined,
        ['--strip-w' as string]: `-${s.w * n}px`,
        transform: flip ? 'scaleX(-1)' : undefined,
        ...style,
      }}
    />
  );
}

export function CharSprite({ look, pose = 'idle', scale = 3, className, flip, bandage, fps }: {
  look: CharLook; pose?: Pose; scale?: number; className?: string; flip?: boolean; bandage?: boolean; fps?: number;
}) {
  const opt = { weapon: look.weapon, armorRarity: look.armorRarity, bandage };
  const nFrames = pose === 'walk' ? 4 : pose === 'attack' ? 3 : 2;
  const frames = Array.from({ length: nFrames }, (_, i) => () => composeCharacter(look.ap, pose, i, opt));
  const id = spriteKey(look.ap, pose, 0, opt);
  return <Strip id={id} frames={frames} scale={scale} className={className} flip={flip} fps={fps ?? (pose === 'walk' ? 8 : pose === 'attack' ? 6 : 2)} />;
}

export function AdvSprite({ adv, inventory, pose, scale = 3, className, flip }: {
  adv: Adventurer; inventory: Equipment[]; pose?: Pose; scale?: number; className?: string; flip?: boolean;
}) {
  const look = lookOf(adv, inventory);
  const p: Pose = pose ?? (adv.status === 'injured' ? 'rest' : 'idle');
  return <CharSprite look={look} pose={p} scale={scale} className={className} flip={flip} bandage={adv.status === 'injured'} />;
}

/** 顔アップの肖像 (メダル枠用に上半分を切り出し) */
export function Portrait({ adv, inventory, size = 48, className }: { adv: Adventurer; inventory: Equipment[]; size?: number; className?: string }) {
  const scale = Math.max(2, Math.round(size / 14));
  return (
    <div className={`portrait j-${adv.job} ${adv.status === 'injured' ? 'is-injured' : ''} ${className ?? ''}`} style={{ width: size, height: size }}>
      <div className="portrait-inner" style={{ marginTop: -scale * 6, marginLeft: (size - SPRITE_W * scale) / 2 }}>
        <AdvSprite adv={adv} inventory={inventory} scale={scale} pose={adv.status === 'injured' ? 'idle' : 'idle'} />
      </div>
    </div>
  );
}

export function ItemIcon({ baseId, rarity, scale = 3, className }: { baseId: string; rarity: Rarity; scale?: number; className?: string }) {
  return <Strip id={`icon|${baseId}|${rarity}`} frames={[() => composeItemIcon(baseId, rarity)]} scale={scale} className={`item-icon ${className ?? ''}`} />;
}

export function MonsterSprite({ kind, scale = 3, className }: { kind: MonsterKind; scale?: number; className?: string }) {
  const frames = [0, 1].map((f) => () => composeMonster(kind, f));
  return <Strip id={`mon|${kind}`} frames={frames} scale={scale} className={className} fps={3} />;
}

export function UiIcon({ id, scale = 2, className }: { id: string; scale?: number; className?: string }) {
  return <Strip id={`ui|${id}`} frames={[() => composeUiIcon(id)]} scale={scale} className={className} />;
}

export const EMPTY = () => createImage(1, 1);
export { SPRITE_H };

export function QuestEmblem({ quest, scale = 2 }: { quest: { type: import('../game/types').QuestType; name: string; tier: number }; scale?: number }) {
  const e = questEmblem(quest);
  if (e.kind === 'monster') return <MonsterSprite kind={e.monster} scale={scale} />;
  const make = e.kind === 'herb' ? () => composeHerb(0) : e.kind === 'cart' ? () => composeCart(0) : () => composeChest(false, quest.tier >= 5 ? 'epic' : 'common');
  return <Strip id={`emb|${e.kind}|${quest.tier >= 5}`} frames={[make]} scale={scale} />;
}
