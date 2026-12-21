import { useEffect, useRef, useState } from 'react';

/** Current time in ms, refreshed every `everyMs`. Used so timed closures expire without a reload. */
export function useNow(everyMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(t);
  }, [everyMs]);
  return now;
}

/** Returns the previous Set while the contents are unchanged, so memoised work keyed on it does not rerun. */
export function useStableSet<T>(next: Set<T>): Set<T> {
  const ref = useRef(next);
  const prev = ref.current;
  let same = prev.size === next.size;
  if (same) for (const x of next) if (!prev.has(x)) { same = false; break; }
  if (!same) ref.current = next;
  return ref.current;
}
