// Shared data contract: costs are integer metres; every edge is undirected.
export const METRES_PER_UNIT = 0.65;
export const edgeKey = (a,b) => [a,b].sort().join(':');
export function parseCampus(csv) {
  const nodes = new Map(), edges = [], adj = new Map(), seen = new Set();
  const rows = csv.split(/\r?\n/).map(l=>l.trim()).filter(l=>l && !l.startsWith('#')).map(l=>l.split(','));
  for(const [type,id,name,category,x,y] of rows.filter(r=>r[0]==='node')){
    if(!id || nodes.has(id) || !Number.isFinite(Number(x)) || !Number.isFinite(Number(y))) throw Error('Invalid node: '+id);
    nodes.set(id,{id,name,category,x:Number(x),y:Number(y)}); adj.set(id,[]);
  }
  for(const [type,a,b,multiplier,kind] of rows.filter(r=>r[0]==='edge')){
    const start=nodes.get(a), end=nodes.get(b), m=Number(multiplier), key=edgeKey(a,b);
    if(!start || !end || a===b || !Number.isFinite(m) || m<1 || seen.has(key) || !['walk','stairs'].includes(kind)) throw Error('Invalid edge: '+key);
    seen.add(key);
    const metres=Math.ceil(Math.hypot(end.x-start.x,end.y-start.y)*METRES_PER_UNIT*m);
    edges.push({a,b,metres,kind,key}); adj.get(a).push({to:b,metres,kind,key}); adj.get(b).push({to:a,metres,kind,key});
  }
  if(!nodes.size || rows.some(r=>!['node','edge'].includes(r[0]))) throw Error('Invalid dataset');
  return {nodes,edges,adj};
}
class MinHeap {
  constructor(){this.items=[]}
  push(entry){const a=this.items;a.push(entry);let i=a.length-1;while(i>0){let p=(i-1)>>1;if(a[p].priority<=entry.priority)break;a[i]=a[p];i=p;}a[i]=entry;}
  pop(){const a=this.items, root=a[0],last=a.pop();if(a.length){let i=0;while(i*2+1<a.length){let c=i*2+1;if(c+1<a.length&&a[c+1].priority<a[c].priority)c++;if(a[c].priority>=last.priority)break;a[i]=a[c];i=c;}a[i]=last;}return root;}
  get length(){return this.items.length}
}
export function shortestPath(graph,start,end,{algorithm='astar',avoidStairs=false,closed=[],speed=80}={}){
  if(!graph.nodes.has(start)||!graph.nodes.has(end))throw Error('Unknown location');
  if(!['astar','dijkstra'].includes(algorithm))throw Error('Unknown algorithm');
  if(!Number.isFinite(speed)||speed<30||speed>150)throw Error('Speed must be between 30 and 150 m/min');
  const goal=graph.nodes.get(end), disabled=new Set(closed), dist=new Map([[start,0]]), prev=new Map(), visited=new Set(), queue=new MinHeap();
  const heuristic=id=>{const node=graph.nodes.get(id);return algorithm==='astar'?Math.hypot(node.x-goal.x,node.y-goal.y)*METRES_PER_UNIT:0};
  queue.push({id:start,cost:0,priority:heuristic(start)});
  while(queue.length){
    const {id,cost}=queue.pop();
    if(cost!==dist.get(id)||visited.has(id))continue;
    visited.add(id);if(id===end)break;
    for(const e of graph.adj.get(id)){
      if(disabled.has(e.key)||(avoidStairs&&e.kind==='stairs'))continue;
      const next=cost+e.metres;
      if(next<(dist.get(e.to)??Infinity)){dist.set(e.to,next);prev.set(e.to,id);queue.push({id:e.to,cost:next,priority:next+heuristic(e.to)});}
    }
  }
  if(!visited.has(end))return {found:false,path:[],distance:0,minutes:0,visited:visited.size,algorithm};
  const path=[];for(let n=end;n!==undefined;n=prev.get(n))path.unshift(n);
  const distance=dist.get(end);
  return {found:true,path,distance,minutes:Math.ceil(distance/speed),visited:visited.size,algorithm};
}
export function compareAlgorithms(graph,start,end,options={}){
  return ['dijkstra','astar'].map(algorithm=>shortestPath(graph,start,end,{...options,algorithm}));
}
export function planDay(graph,origin,events,options={},buffer=5){
  let from=origin;return [...events].sort((a,b)=>a.time.localeCompare(b.time)).map(event=>{
    const route=shortestPath(graph,from,event.location,options);
    const [h,m]=event.time.split(':').map(Number);
    const departure=h*60+m-route.minutes-buffer;
    const leave=route.found?(departure<0?'Previous day '+clockText(departure):clockText(departure)):'No route';
    const step={...event,from,route,leave};from=event.location;return step;
  });
}
function clockText(n){n=((n%1440)+1440)%1440;return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')}
