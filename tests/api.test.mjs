import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseCampus,shortestPath} from '../docs/engine.js';
const base=process.env.CAMPUSFLOW_URL??'http://127.0.0.1:8080';
const graph=parseCampus(readFileSync(new URL('../docs/data/campus.csv',import.meta.url),'utf8'));
test('Java health and static serving',async()=>{
  const health=await fetch(base+'/api/health');assert.equal(health.status,200);assert.equal((await health.json()).nodes,24);
  const page=await fetch(base+'/');assert.equal(page.status,200);assert.match(await page.text(),/Find your way/);
  assert.equal((await fetch(base+'/missing')).status,404);
  assert.equal((await fetch(base+'/api/route',{method:'POST'})).status,405)
});
test('API validates invalid inputs',async()=>{
  for(const query of ['start=nope&end=penn','start=hanson&end=penn&speed=0','start=hanson&end=penn&algorithm=bfs'])assert.equal((await fetch(base+'/api/route?'+query)).status,400)
});
test('Java and browser engine produce equal shortest distances',async()=>{
  const cases=[['hanson','science'],['library','penn'],['dining','schmucker'],['paul','chapel'],['hanson','hanson']];
  for(const [start,end] of cases)for(const avoidStairs of [false,true])for(const algorithm of ['astar','dijkstra']){
    const options={algorithm,avoidStairs,speed:65,closed:['j2:j5']};
    const p=new URLSearchParams({start,end,algorithm,avoidStairs:String(avoidStairs),speed:'65',closed:'j2:j5'});
    const res=await fetch(base+'/api/route?'+p);assert.equal(res.status,200);const java=await res.json(),js=shortestPath(graph,start,end,options);
    assert.equal(java.distance,js.distance);assert.equal(java.minutes,js.minutes);assert.equal(java.found,js.found);
    assert.equal(java.path[0],start);assert.equal(java.path.at(-1),end)
  }
  const res=await fetch(base+'/api/compare?start=hanson&end=science');const data=await res.json();assert.equal(data.length,2);assert.equal(data[0].distance,data[1].distance)
});
