import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseCampus,shortestPath,compareAlgorithms,planDay,edgeKey} from '../docs/engine.js';
const graph=parseCampus(readFileSync(new URL('../docs/data/campus.csv',import.meta.url),'utf8'));
test('campus graph has 24 nodes and 37 undirected edges',()=>{
  assert.equal(graph.nodes.size,24);assert.equal(graph.edges.length,37);
  for(const e of graph.edges){assert.equal(graph.adj.get(e.a).find(a=>a.to===e.b).metres,e.metres);assert.equal(graph.adj.get(e.b).find(a=>a.to===e.a).metres,e.metres)}
});
test('A* equals Dijkstra for every ordered node pair and stairs setting',()=>{
  for(const start of graph.nodes.keys())for(const end of graph.nodes.keys())for(const avoidStairs of [false,true]){
    const [d,a]=compareAlgorithms(graph,start,end,{avoidStairs});
    assert.equal(a.found,d.found);assert.equal(a.distance,d.distance);
    if(a.found){assert.equal(a.path[0],start);assert.equal(a.path.at(-1),end);let cost=0;for(let i=1;i<a.path.length;i++){const e=graph.adj.get(a.path[i-1]).find(e=>e.to===a.path[i]);assert.ok(e);assert.ok(!avoidStairs||e.kind!=='stairs');cost+=e.metres}assert.equal(cost,a.distance)}
  }
});
test('closed shortcut and stair avoidance reroute to a longer path',()=>{
  const direct=shortestPath(graph,'library','penn'),stairs=shortestPath(graph,'library','penn',{avoidStairs:true}),closed=shortestPath(graph,'library','penn',{closed:[edgeKey('library','penn')]});
  assert.ok(stairs.distance>direct.distance);assert.equal(closed.distance,stairs.distance)
});
test('same location and unreachable routes',()=>{
  const same=shortestPath(graph,'hanson','hanson');assert.deepEqual(same.path,['hanson']);assert.equal(same.distance,0);assert.equal(same.minutes,0);
  const closed=graph.adj.get('hanson').map(e=>e.key);assert.equal(shortestPath(graph,'hanson','penn',{closed}).found,false)
});
test('input validation and invalid dataset',()=>{
  assert.throws(()=>shortestPath(graph,'unknown','penn'),/Unknown location/);assert.throws(()=>shortestPath(graph,'penn','hanson',{speed:0}),/Speed/);
  assert.throws(()=>shortestPath(graph,'penn','hanson',{algorithm:'bfs'}),/Unknown algorithm/);
  assert.throws(()=>parseCampus('node,a,A,academic,0,0\nedge,a,z,1,walk'),/Invalid edge/)
});
test('scheduled events sorted and previous location used',()=>{
  const events=[{id:'b',name:'Lunch',time:'12:00',location:'dining'},{id:'a',name:'Lecture',time:'09:00',location:'science'}];
  const plan=planDay(graph,'hanson',events);assert.equal(plan[0].id,'a');assert.equal(plan[1].from,'science');assert.equal(plan[1].id,'b');assert.match(plan[0].leave,/^08:/);assert.equal(events[0].id,'b');
  const early=planDay(graph,'hanson',[{name:'Early',time:'00:01',location:'science'}]);assert.match(early[0].leave,/Previous day/)
});
