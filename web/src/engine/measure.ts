import { isRecord } from '../lib/storage';

export interface Prediction {
  from: string;
  to: string;
  path: string[];
  pace: number;
  metres: number;
  predicted: number;
}
export interface Trial extends Prediction {
  started: number;
  actual?: number;
}
export type Sample = Trial & { actual: number };
export interface Journal { active: Trial | null; samples: Sample[] }

const positive = (x: unknown) => typeof x === 'number' && Number.isFinite(x) && x > 0;
function isTrial(t: unknown): t is Trial {
  return isRecord(t) && typeof t.from === 'string' && typeof t.to === 'string' &&
    Array.isArray(t.path) && t.path.length >= 2 && t.path.every(x => typeof x === 'string') &&
    positive(t.pace) && positive(t.metres) && positive(t.predicted) &&
    typeof t.started === 'number' && positive(t.started) && t.started <= 8640000000000000 &&
    (t.actual === undefined || positive(t.actual));
}

export function isJournal(value: unknown): value is Journal {
  return isRecord(value) && (value.active === null || isTrial(value.active)) &&
    Array.isArray(value.samples) && value.samples.every(s => isTrial(s) && s.actual !== undefined);
}

export function timingStats(rows: Sample[]) {
  if (!rows.length) return null;
  const errors = rows.map(s => s.actual - s.predicted);
  return {
    meanAbsolute: errors.reduce((sum, e) => sum + Math.abs(e), 0) / rows.length,
    bias: errors.reduce((sum, e) => sum + e, 0) / rows.length,
    withinMinute: errors.filter(e => Math.abs(e) <= 60).length,
  };
}

export function clock(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

// Imported place names may be interpreted as formulas by spreadsheet software.
function cell(value: string | number) {
  if (typeof value === 'number') return String(value);
  const safe = /^[\s\u0000-\u001f]*[=+@-]/.test(value) ? "'" + value : value;
  return '"' + safe.replace(/"/g, '""') + '"';
}

export function walkCsv(dataset: string, samples: Sample[]) {
  const header = 'dataset,start_utc,from,to,path_ids,pace_m_per_min,planned_metres,predicted_seconds,actual_seconds,actual_minus_predicted_seconds';
  const rows = samples.map(s => [
    dataset, new Date(s.started).toISOString(), s.from, s.to, JSON.stringify(s.path),
    s.pace, s.metres, s.predicted, s.actual, s.actual - s.predicted,
  ].map(cell).join(','));
  return [header, ...rows].join('\r\n') + '\r\n';
}
