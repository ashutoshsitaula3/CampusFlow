import { closeEdges, walkSeconds } from './costs';
import { distancesFrom } from './search';
import { formatClock } from './schedule';
import type { Network } from './network';

export interface Walker { start: number; pace: number }
export type Goal = 'longest' | 'total';

export function startingGroup(net: Network): Walker[] {
  const buildings = net.ids.map((_,i) => i).filter(i => net.categories[i] !== 'junction');
  if (buildings.length < 2) return [];
  const a = net.index.get('hanson-hall') ?? buildings[0];
  const b = net.index.get('science-center') ?? buildings.find(i => i !== a)!;
  return [{ start: a, pace: 80 }, { start: b, pace: 80 }];
}

// One shortest-time tree per person covers every potential venue.
export function meetingOptions(net: Network, group: Walker[], closed: Set<number>, skipSteps: boolean) {
  const costs = group.map(w => {
    const cost = closeEdges(walkSeconds(net, w.pace / 60), closed);
    if (skipSteps) for (let i = 0; i < net.m; i++) if (net.dataset.edges[i].kind === 'stairs') cost[i] = Infinity;
    return cost;
  });
  const times = group.map((w,i) => distancesFrom(net, w.start, costs[i]));
  const venues = [];
  if (group.length >= 2) for (let i = 0; i < net.n; i++) {
    if (net.categories[i] === 'junction') continue;
    const seconds = times.map(row => row[i]);
    if (!seconds.every(Number.isFinite)) continue;
    venues.push({ node: i, seconds, longest: Math.max(...seconds), total: seconds.reduce((a,b) => a+b,0) });
  }
  return { costs, venues };
}

export type Venue = ReturnType<typeof meetingOptions>['venues'][number];

export function rankVenues(venues: Venue[], goal: Goal) {
  const tie = goal === 'longest' ? 'total' : 'longest';
  return [...venues].sort((a,b) => Math.round(a[goal]*1000) - Math.round(b[goal]*1000) ||
    Math.round(a[tie]*1000) - Math.round(b[tie]*1000) || a.node - b.node);
}

export function leaveAt(arrival: number, seconds: number) {
  if (!seconds) return 'Already there';
  const leave = arrival - Math.ceil(seconds / 60);
  const days = Math.floor(leave / 1440);
  return formatClock(leave) + (days === -1 ? ' previous day' : days < -1 ? ' (' + -days + ' days earlier)' : '');
}
