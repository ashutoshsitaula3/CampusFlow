import { useRef, type ReactNode } from 'react';
import type { Tab } from '../state/types';

export const TAB_LABELS: Record<Tab, string> = { route: 'Route', reach: 'Reach', meet: 'Meet', errands: 'Errands', schedule: 'Schedule', lab: 'Algorithms', data: 'Data' };
const ORDER: Tab[] = ['route', 'reach', 'meet', 'errands', 'schedule', 'lab', 'data'];

export function TabBar({ tab, onChange }: { tab: Tab; onChange: (t: Tab) => void }) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const move = (e: React.KeyboardEvent, i: number) => {
    let n = -1;
    if (e.key === 'ArrowRight') n = (i + 1) % ORDER.length;
    else if (e.key === 'ArrowLeft') n = (i + ORDER.length - 1) % ORDER.length;
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = ORDER.length - 1;
    if (n >= 0) { e.preventDefault(); onChange(ORDER[n]); refs.current[ORDER[n]]?.focus(); }
  };
  return (
    <div role="tablist" aria-label="Planner sections" className="tabs">
      {ORDER.map((t, i) => (
        <button
          key={t}
          ref={(el) => { refs.current[t] = el; }}
          role="tab"
          id={`tab-${t}`}
          aria-selected={tab === t}
          aria-controls={`panel-${t}`}
          tabIndex={tab === t ? 0 : -1}
          className="tab"
          onClick={() => onChange(t)}
          onKeyDown={(e) => move(e, i)}
        >
          {TAB_LABELS[t]}
        </button>
      ))}
    </div>
  );
}

export function TabPanel({ tab, active, children }: { tab: Tab; active: Tab; children: ReactNode }) {
  if (tab !== active) return null;
  return <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="tabpanel" tabIndex={-1}>{children}</div>;
}
