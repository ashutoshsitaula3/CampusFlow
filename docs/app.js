import {parseCampus,shortestPath,compareAlgorithms,planDay,edgeKey} from './engine.js';
const $=id=>document.getElementById(id);
const storageKey='campusflow.schedule.v1';
let graph, route=null, events=[], backend=false, requestId=0;
const colors={academic:'#477c6b',residence:'#c69a65',student:'#7088a9',food:'#7088a9',fitness:'#7088a9'};
const safeText=(tag,text,cls)=>{let el=document.createElement(tag);el.textContent=text;if(cls)el.className=cls;return el};
const options=()=>({algorithm:$('algorithm').value,avoidStairs:$('stairs').checked,closed:$('closure').checked?[edgeKey('j2','j5')]:[],speed:Number($('speed').value)});
function setup(){
  const buildings=[...graph.nodes.values()].filter(n=>n.category!=='junction').sort((a,b)=>a.name.localeCompare(b.name));
  for(const select of [$('start'),$('end'),$('eventLocation')])for(const n of buildings){const opt=document.createElement('option');opt.value=n.id;opt.textContent=n.name;select.append(opt)}
  $('start').value='hanson';$('end').value='science';$('eventLocation').value='library';
  try{const stored=JSON.parse(localStorage.getItem(storageKey)||'[]');if(Array.isArray(stored))events=stored.filter(e=>e&&typeof e.name==='string'&&e.name.length<=60&&typeof e.id==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(e.time)&&buildings.some(n=>n.id===e.location)).slice(0,50)}catch{}
  $('calculate').addEventListener('click',calculate);
  for(const id of ['start','end','algorithm','stairs','closure'])$(id).addEventListener('change',calculate);
  $('speed').addEventListener('input',()=>{$('speedValue').textContent=$('speed').value+' m/min';calculate()});
  $('swap').addEventListener('click',()=>{const old=$('start').value;$('start').value=$('end').value;$('end').value=old;calculate()});
  $('map').addEventListener('click',e=>{const rect=$('map').getBoundingClientRect();const x=(e.clientX-rect.left)*960/rect.width,y=(e.clientY-rect.top)*655/rect.height;const n=buildings.find(n=>Math.hypot(n.x-x,n.y-y)<33);if(n){$('end').value=n.id;calculate()}});
  $('dayForm').addEventListener('submit',e=>{e.preventDefault();if(events.length>=50){alert('Maximum 50 stops per day.');return}const name=$('eventName').value.trim();if(!name)return;events.push({id:globalThis.crypto?.randomUUID?.()??Date.now()+'-'+Math.random(),name,time:$('eventTime').value,location:$('eventLocation').value});$('eventName').value='';saveDay();renderDay()});
  $('sample').addEventListener('click',()=>{if(events.length&&!confirm('Replace your current schedule with the sample day?'))return;events=[{id:'sample1',name:'Morning study',time:'08:45',location:'library'},{id:'sample2',name:'CS lecture',time:'10:00',location:'science'},{id:'sample3',name:'Lunch',time:'12:30',location:'dining'}];saveDay();renderDay()});
  $('clearDay').addEventListener('click',()=>{if(events.length&&confirm('Clear your saved schedule?')){events=[];saveDay();renderDay()}});
  calculate();
}
function saveDay(){try{localStorage.setItem(storageKey,JSON.stringify(events))}catch{$('engineStatus').textContent='Storage unavailable · session only'}}
async function calculate(){
  const id=++requestId, start=$('start').value,end=$('end').value,opt=options();
  // Always generate the same reference result locally; the Java service is the primary route when available.
  let local=shortestPath(graph,start,end,opt);
  let comparisons=compareAlgorithms(graph,start,end,opt);
  route=local;render();renderCompare(comparisons);renderDay();draw();
  if(backend){
    try{
      const params=new URLSearchParams({start,end,algorithm:opt.algorithm,speed:String(opt.speed),avoidStairs:String(opt.avoidStairs),closed:opt.closed.join(',')});
      const res=await fetch('/api/compare?'+params,{signal:AbortSignal.timeout(3500)});if(!res.ok)throw Error('API unavailable');
      const data=await res.json();
      if(id!==requestId)return;
      route=data.find(r=>r.algorithm===opt.algorithm)||local;
      $('engineStatus').textContent='Java REST API · connected';
      render();renderCompare(data);draw();
    }catch{if(id===requestId)$('engineStatus').textContent='Browser engine · Java API unavailable'}
  }
}
function render(){
  const root=$('result');root.replaceChildren();
  if(!route?.found){root.append(safeText('p','No route available under these constraints.','error'));return}
  const stats=safeText('div','','stats');
  for(const [val,label] of [[route.minutes+' min','Estimated walk'],[route.distance+' m','Modeled distance']]){
    const card=safeText('div','','metric');card.append(safeText('span',label),safeText('strong',val));stats.append(card);
  }root.append(stats);
  const path=safeText('div','','path-list');
  route.path.forEach((id,i)=>{if(i)path.append(safeText('span','→'));path.append(safeText('b',graph.nodes.get(id).name))});root.append(path);
}
function renderCompare(data){
  const root=$('compare');root.replaceChildren();
  for(const r of data){
    const row=safeText('div','','compare-row'),head=safeText('div','','compare-title');
    head.append(safeText('span',r.algorithm==='astar'?'A* search':'Dijkstra'),safeText('small',r.found?r.distance+' m · '+r.visited+' nodes':r.visited+' nodes · no route'));
    const track=safeText('div','','track'),bar=safeText('div','',r.algorithm==='astar'?'bar alt':'bar');bar.style.width=(100*r.visited/graph.nodes.size).toFixed(2)+'%';track.append(bar);row.append(head,track);root.append(row)
  }
  const a=data.find(r=>r.algorithm==='astar'),d=data.find(r=>r.algorithm==='dijkstra');
  const statement=!a.found?'No feasible route for the selected constraints.':a.distance!==d.distance?'Unexpected cost mismatch.':a.visited<d.visited?'A* expanded '+(d.visited-a.visited)+' fewer nodes with the same shortest-path cost.':a.visited===d.visited?'Both searches expanded the same number of nodes on this route.':'Both searches returned the same cost; this tie-breaking order expanded more nodes with A*.';
  root.append(safeText('p',statement,'sub'));
}
function renderDay(){
  const root=$('dayList');root.replaceChildren();
  if(!events.length){root.append(safeText('p','Your schedule is empty. Add your first stop or load a sample day.','empty'));return}
  for(const event of planDay(graph,$('start').value,events,options())){
    const row=safeText('div','','stop'),time=safeText('time',event.time),details=safeText('div','');
    details.append(safeText('strong',event.name),safeText('p',graph.nodes.get(event.location).name));
    details.append(safeText('p',event.route.found?'Leave '+graph.nodes.get(event.from).name+' by '+event.leave+' · '+event.route.minutes+' min walk':'No feasible route from previous stop'));
    const remove=safeText('button','×');remove.type='button';remove.setAttribute('aria-label','Remove '+event.name);remove.addEventListener('click',()=>{events=events.filter(e=>e.id!==event.id);saveDay();renderDay()});row.append(time,details,remove);root.append(row);
  }
}
function roundRect(ctx,x,y,w,h,r,fill,stroke){ctx.beginPath();ctx.roundRect(x,y,w,h,r);if(fill){ctx.fillStyle=fill;ctx.fill()}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1;ctx.stroke()}}
function draw(){
  const canvas=$('map'),ctx=canvas.getContext('2d'),W=960,H=655;const dpr=Math.min(window.devicePixelRatio||1,2);
  if(canvas.width!==W*dpr){canvas.width=W*dpr;canvas.height=H*dpr}ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);
  ctx.fillStyle='#edf1e4';ctx.fillRect(0,0,W,H);
  // Original schematic park blocks; these shapes do not represent surveyed building footprints.
  const parks=[[35,28,225,210],[375,25,255,108],[700,32,225,75],[375,285,258,95],[50,465,260,140],[355,460,140,140],[765,460,160,150]];
  for(const [x,y,w,h] of parks)roundRect(ctx,x,y,w,h,17,'#dbe7cc','#d1dfc2');
  ctx.save();ctx.strokeStyle='#f9faf5';ctx.lineWidth=20;ctx.beginPath();ctx.moveTo(25,295);ctx.lineTo(940,295);ctx.moveTo(640,5);ctx.lineTo(640,645);ctx.stroke();ctx.strokeStyle='#cdd8c5';ctx.lineWidth=1;ctx.setLineDash([6,6]);ctx.beginPath();ctx.moveTo(25,295);ctx.lineTo(940,295);ctx.moveTo(640,5);ctx.lineTo(640,645);ctx.stroke();ctx.restore();
  ctx.fillStyle='#849778';ctx.font='600 10px system-ui';ctx.letterSpacing='1px';ctx.fillText('CENTRAL CAMPUS',390,323);ctx.fillText('RESIDENTIAL AREA',752,67);
  const closed=new Set(options().closed);
  for(const e of graph.edges){
    const a=graph.nodes.get(e.a),b=graph.nodes.get(e.b);ctx.save();ctx.lineCap='round';ctx.lineWidth=7;ctx.strokeStyle='#f9fbf6';ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();ctx.lineWidth=2;ctx.strokeStyle=closed.has(e.key)?'#b45f50':e.kind==='stairs'?'#c4a56c':'#b2c0a8';if(e.kind==='stairs'||closed.has(e.key))ctx.setLineDash([4,5]);ctx.stroke();ctx.restore();
    if(closed.has(e.key)){const x=(a.x+b.x)/2,y=(a.y+b.y)/2;ctx.fillStyle='#a34c40';ctx.beginPath();ctx.arc(x,y,10,0,Math.PI*2);ctx.fill();ctx.fillStyle='white';ctx.font='bold 14px system-ui';ctx.textAlign='center';ctx.fillText('×',x,y+5);ctx.textAlign='left'}
  }
  for(const n of graph.nodes.values())if(n.category==='junction'){ctx.fillStyle='#bbc9b3';ctx.beginPath();ctx.arc(n.x,n.y,3.5,0,Math.PI*2);ctx.fill()}
  if(route?.found&&route.path.length>1){
    ctx.save();ctx.lineJoin='round';ctx.lineCap='round';ctx.strokeStyle='#e9f6d9';ctx.lineWidth=15;ctx.beginPath();route.path.forEach((id,i)=>{const n=graph.nodes.get(id);i?ctx.lineTo(n.x,n.y):ctx.moveTo(n.x,n.y)});ctx.stroke();ctx.strokeStyle='#22744f';ctx.lineWidth=7;ctx.stroke();ctx.restore();
  }
  for(const n of graph.nodes.values())if(n.category!=='junction'){
    const start=n.id===$('start').value,end=n.id===$('end').value,selected=start||end;
    if(selected){ctx.fillStyle='#c2e6aa';ctx.beginPath();ctx.arc(n.x,n.y,24,0,Math.PI*2);ctx.fill()}
    roundRect(ctx,n.x-14,n.y-14,28,28,7,selected?'#185945':colors[n.category],'white');
    ctx.fillStyle='white';ctx.font='bold 10px system-ui';ctx.textAlign='center';ctx.fillText(selected?(start?'A':'B'):(n.category==='academic'?'▤':n.category==='residence'?'⌂':'●'),n.x,n.y+4);
    const label=n.name==='College Union Building'?'College Union':n.name;
    ctx.font=selected?'bold 12px system-ui':'600 11px system-ui';const w=ctx.measureText(label).width+12;
    roundRect(ctx,n.x-w/2,n.y+20,w,22,5,selected?'#fff':'#f7f9f1e8',selected?'#acd49b':null);ctx.fillStyle='#2d493c';ctx.fillText(label,n.x,n.y+35);ctx.textAlign='left';
  }
  ctx.save();ctx.translate(910,585);ctx.fillStyle='#4b7058';ctx.font='bold 11px system-ui';ctx.textAlign='center';ctx.fillText('N',0,-20);ctx.beginPath();ctx.moveTo(0,-14);ctx.lineTo(-6,7);ctx.lineTo(0,3);ctx.lineTo(6,7);ctx.closePath();ctx.fill();ctx.restore();
  ctx.fillStyle='#6b826a';ctx.font='600 10px system-ui';ctx.fillText('ILLUSTRATIVE NETWORK · NOT TO SCALE',24,632);
}
async function init(){
  try{const r=await fetch('./data/campus.csv');if(!r.ok)throw Error('Dataset unavailable');graph=parseCampus(await r.text());
    try{const health=await fetch('/api/health',{signal:AbortSignal.timeout(1500)});backend=health.ok&&(await health.json()).service==='CampusFlow'}catch{}
    $('engineStatus').textContent=backend?'Java REST API · connected':'Browser engine · no account needed';setup();
  }catch(e){$('engineStatus').textContent='Unable to load campus data';$('result').replaceChildren(safeText('p',e.message,'error'))}
}
init();
