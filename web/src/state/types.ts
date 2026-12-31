import type { ClassEvent } from '../engine/schedule';

import type { StairsMode } from '../engine/routing';
export type { StairsMode };
export type Tab = 'route' | 'reach' | 'meet' | 'errands' | 'schedule' | 'lab' | 'data';

export interface RouteOptions {
  /** Walking pace in metres per minute. */
  paceMpm: number;
  stairs: StairsMode;
}

export interface SavedRoute { id: string; from: string; to: string; stairs: StairsMode; paceMpm: number }
export interface WalkLogEntry { id: string; at: number; from: string; to: string; metres: number; seconds: number }
/** A closed path segment, identified by its endpoint ids so it survives dataset reloads. */
export interface Closure { key: string; until: number | null }

export interface ScheduleSettings {
  bufferMinutes: number;
  crowd: boolean;
  originId: string | null;
  remind: boolean;
  remindLead: number;
}

export interface MapOverlay {
  reach?: { minutes: number; times: Float64Array; lines: string; inside: Set<number>; selected: number | null };
  routes: { nodes: number[]; walker?: number; role: 'primary' | 'alt' | 'errand' | 'leg' }[];
  markers: { node: number; label: string; kind: 'from' | 'to' | 'stop' }[];
  trace: TraceOverlay | null;
  /** Changing this value re-fits the view to `fitNodes`. */
  fitKey: string;
  fitNodes: number[];
}

export interface TraceOverlay {
  /** Settled nodes in order, per search direction. */
  settledF: number[];
  settledB: number[];
  frontierF: number[];
  frontierB: number[];
  current: number | null;
}

export const emptyOverlay: MapOverlay = { routes: [], markers: [], trace: null, fitKey: '', fitNodes: [] };

export type { ClassEvent };

export const DEFAULT_PACE_MPM = 80;
export const DEFAULT_SCHEDULE_SETTINGS: ScheduleSettings = { bufferMinutes: 5, crowd: false, originId: null, remind: false, remindLead: 2 };

export function isClassEventArray(v: unknown): v is ClassEvent[] {
  return Array.isArray(v) && v.every((e) => e && typeof e.id === 'string' && typeof e.title === 'string' && e.title.length <= 80 && (e.buildingId === null || typeof e.buildingId === 'string')
    && Number.isInteger(e.day) && e.day >= 0 && e.day <= 6 && Number.isFinite(e.start) && Number.isFinite(e.end) && e.start >= 0 && e.end <= 1440 && e.end > e.start);
}
export const isClosureArray = (v: unknown): v is Closure[] => Array.isArray(v) && v.every((c) => c && typeof c.key === 'string' && (c.until === null || Number.isFinite(c.until)));
export const isSavedRoutes = (v: unknown): v is SavedRoute[] => Array.isArray(v) && v.every((r) => r && typeof r.id === 'string' && typeof r.from === 'string' && typeof r.to === 'string' && ['allow', 'avoid', 'never'].includes(r.stairs) && Number.isFinite(r.paceMpm));
export const isWalkLog = (v: unknown): v is WalkLogEntry[] => Array.isArray(v) && v.every((w) => w && typeof w.id === 'string' && Number.isFinite(w.at) && typeof w.from === 'string' && typeof w.to === 'string' && Number.isFinite(w.metres) && Number.isFinite(w.seconds));
export const isRouteOptions = (v: unknown): v is RouteOptions => !!v && typeof v === 'object' && Number.isFinite((v as RouteOptions).paceMpm) && ['allow', 'avoid', 'never'].includes((v as RouteOptions).stairs);
export const isScheduleSettings = (v: unknown): v is ScheduleSettings => !!v && typeof v === 'object' && Number.isFinite((v as ScheduleSettings).bufferMinutes) && typeof (v as ScheduleSettings).crowd === 'boolean' && typeof (v as ScheduleSettings).remind === 'boolean';
export const isNullableString = (v: unknown): v is string | null => v === null || typeof v === 'string';
