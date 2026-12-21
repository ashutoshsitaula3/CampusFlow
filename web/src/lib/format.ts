export const fmtMetres = (m: number): string => (m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`);

/** Whole minutes, rounded up: a 61 second walk is "2 min" so people are never early to nothing. */
export const fmtMinutes = (minutes: number): string => {
  const m = Math.max(1, Math.ceil(minutes - 1e-9));
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
};

export const fmtSeconds = (seconds: number): string => fmtMinutes(seconds / 60);

export const fmtPercent = (fraction: number): string => `${Math.round(fraction * 100)}%`;

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** Adds a signed difference: "+42 m" / "-8 m" / "same length". */
export const fmtDelta = (m: number): string => (Math.abs(m) < 0.5 ? 'same length' : `${m > 0 ? '+' : '-'}${Math.round(Math.abs(m))} m`);
