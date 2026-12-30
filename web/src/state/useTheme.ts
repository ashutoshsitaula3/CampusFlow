import { useEffect } from 'react';
import { isNullableString, } from './types';
import { usePersisted } from '../lib/storage';

export type Theme = 'light' | 'dark';

const systemTheme = (): Theme => (globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');

/** Theme preference: null follows the system setting until the person picks one. */
export function useTheme(): [Theme, () => void] {
  const [pref, setPref] = usePersisted<string | null>('campusflow.v2.theme', null, isNullableString);
  const theme: Theme = pref === 'light' || pref === 'dark' ? pref : systemTheme();
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  return [theme, () => setPref(theme === 'dark' ? 'light' : 'dark')];
}
