import { useCallback, useEffect, useRef, useState } from 'react';

/** Reads JSON from localStorage; returns the fallback on any failure (blocked storage, bad JSON, failed validation). */
export function loadJson<T>(key: string, fallback: T, validate: (v: unknown) => v is T): T {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (raw == null) return fallback;
    const parsed: unknown = JSON.parse(raw);
    return validate(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export function saveJson(key: string, value: unknown): boolean {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** useState that persists to localStorage. `ok` is false once a write has failed (private mode, quota). */
export function usePersisted<T>(key: string, initial: T, validate: (v: unknown) => v is T): [T, (v: T | ((prev: T) => T)) => void, boolean] {
  const [value, setValue] = useState<T>(() => loadJson(key, initial, validate));
  const [ok, setOk] = useState(true);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setOk(saveJson(key, value));
  }, [key, value]);
  const set = useCallback((v: T | ((prev: T) => T)) => setValue(v), []);
  return [value, set, ok];
}

export const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
