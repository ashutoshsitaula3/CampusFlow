import { expect, it } from 'vitest';
import { buildNetwork } from '../src/engine/network';
import { leaveAt, meetingOptions, rankVenues } from '../src/engine/meet';

const net = buildNetwork({
  id: 'line', title: 'Line', metric: 'planar', description: '', provenance: 'simulated',
  nodes: [0, 100, 200].map(x => ({id:String(x), x, y:0, name:String(x), category:'academic'})),
  edges: [
    {a:'0', b:'100', metres:100, kind:'walk', source:'simulated'},
    {a:'100', b:'200', metres:100, kind:'stairs', source:'simulated'},
  ],
});
const walkers = [{start:0, pace:60}, {start:2, pace:120}, {start:0, pace:60}];

it('minimizes the longest walk or total seconds with different paces', () => {
  const {venues} = meetingOptions(net, walkers, new Set(), false);
  expect(rankVenues(venues, 'longest')[0]).toEqual({node:1,seconds:[100,100,100],longest:100,total:300});
  expect(rankVenues(venues, 'total')[0]).toEqual({node:0,seconds:[0,150,0],longest:150,total:150});
});

it('excludes unreachable venues and obeys both closures and stair exclusions', () => {
  expect(meetingOptions(net,walkers,new Set([0]),false).venues).toEqual([]);
  expect(meetingOptions(net,walkers,new Set(),true).venues).toEqual([]);
  expect(meetingOptions(net,[walkers[0],walkers[2]],new Set([0]),false).venues).toHaveLength(1);
});

it('rounds departure times conservatively and marks the previous day', () => {
  expect(leaveAt(1,61)).toBe('23:59 previous day');
  expect(leaveAt(1,60)).toBe('00:00');
  expect(leaveAt(720,0)).toBe('Already there');
});

it('breaks equal totals by shortest longest walk without mutating the input', () => {
  const {venues} = meetingOptions(net,[walkers[0],{start:2,pace:60}],new Set(),false);
  expect(rankVenues(venues,'total')[0].node).toBe(1);
  expect(venues[0].node).toBe(0);
});
