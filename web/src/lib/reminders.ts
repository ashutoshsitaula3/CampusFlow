import type { Leg } from '../engine/schedule';
import { formatClock } from '../engine/schedule';

export interface Reminder { id: string; atMinute: number; message: string }

/**
 * Reminders for today's walks that are still in the future. `lead` minutes before the recommended leave-by time.
 * Pure function so it can be tested without timers; the UI schedules them while the page is open.
 */
export function upcomingReminders(legs: Leg[], lead: number, nowMinute: number, buildingName: (id: string | null) => string): Reminder[] {
  const out: Reminder[] = [];
  for (const leg of legs) {
    if (leg.leaveBy === null || leg.distanceMetres <= 0 || leg.status === 'unknown-location' || leg.status === 'unreachable') continue;
    const at = leg.leaveBy - lead;
    if (at < nowMinute) continue;
    out.push({
      id: leg.to.id,
      atMinute: at,
      message: `Leave by ${formatClock(leg.leaveBy)} for ${leg.to.title} at ${buildingName(leg.to.buildingId)}`,
    });
  }
  return out.sort((a, b) => a.atMinute - b.atMinute);
}
