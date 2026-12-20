// ===== 出発演出 =====
import { useEffect } from 'react';
import { QUEST_TYPES } from '../game/data';
import { useGame } from '../store';
import { ExpeditionView } from './Scenes';

export function Departure({ activeId, onDone }: { activeId: string; onDone: () => void }) {
  const s = useGame();
  const aq = s.active.find((a) => a.id === activeId);
  useEffect(() => {
    const t = window.setTimeout(onDone, 2600);
    return () => window.clearTimeout(t);
  }, [onDone]);
  if (!aq) return null;
  return (
    <div className="depart" onClick={onDone} data-testid="departure">
      <div className="depart-card">
        <div className="depart-banner">出発!</div>
        <div className="depart-quest">{QUEST_TYPES[aq.quest.type].name}・★{aq.quest.tier}</div>
        <div className="depart-name">{aq.quest.name}</div>
        <div className="depart-stage"><ExpeditionView aq={aq} /></div>
        <div className="muted small center">タップで閉じる</div>
      </div>
    </div>
  );
}
