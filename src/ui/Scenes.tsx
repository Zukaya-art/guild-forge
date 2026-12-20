// ===== ギルドホール / 遠征シーンの React ラッパー =====
import { useRef } from 'react';
import { lookOf } from '../gfx/draw';
import { drawExpedition, EXP_H, expeditionStatus } from '../gfx/expedition';
import { GuildHallSim, HALL_H, hallLayout } from '../gfx/guildHall';
import { PixelStage } from '../gfx/stage';
import type { ActiveQuest, GameState } from '../game/types';
import { store } from '../store';

export function GuildHallView({ onSelect, selected }: { onSelect: (id: string) => void; selected?: string | null }) {
  const sim = useRef(new GuildHallSim());
  return (
    <PixelStage
      height={HALL_H}
      targetWidth={200}
      className="hall-stage"
      label="ギルドホールの様子。冒険者をタップすると詳細を表示"
      testId="guild-hall"
      draw={({ ctx, W, t, dt, now }) => {
        const s = store.getState();
        const L = hallLayout(W, s);
        sim.current.sync(s, L, t);
        sim.current.update(s, L, t, dt);
        sim.current.draw(ctx, s, L, t, now, selected);
      }}
      onTap={(x, y) => {
        const id = sim.current.hit(x, y);
        if (id) onSelect(id);
      }}
    />
  );
}

const lookCache = new Map<string, { key: string; look: ReturnType<typeof lookOf> }>();
function cachedLook(s: GameState, id: string) {
  const adv = s.adventurers.find((a) => a.id === id);
  if (!adv) return null;
  const key = `${adv.equipment.weapon}|${adv.equipment.armor}|${s.inventory.length}`;
  const c = lookCache.get(id);
  if (c && c.key === key) return c.look;
  const look = lookOf(adv, s.inventory);
  lookCache.set(id, { key, look });
  return look;
}

export function ExpeditionView({ aq, height = EXP_H }: { aq: ActiveQuest; height?: number }) {
  return (
    <PixelStage
      height={height}
      targetWidth={180}
      className={`exp-stage qt-${aq.quest.type}`}
      label={`${aq.quest.name}の遠征の様子`}
      draw={({ ctx, W, now }) => {
        const s = store.getState();
        const members = aq.members
          .map((id) => {
            const a = s.adventurers.find((x) => x.id === id);
            const look = cachedLook(s, id);
            return a && look ? { id, job: a.job, look } : null;
          })
          .filter(Boolean) as { id: string; job: string; look: ReturnType<typeof lookOf> }[];
        drawExpedition(ctx, W, aq, members, Math.min(now, aq.endsAt + 60_000));
      }}
    />
  );
}

export { expeditionStatus };
