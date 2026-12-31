import { useEffect, useMemo, useState } from 'react';
import { meetingOptions, rankVenues, leaveAt, type Walker, type Goal } from '../engine/meet';
import { search } from '../engine/search';
import { parseClock } from '../engine/schedule';
import { clock } from '../engine/measure';
import type { Network } from '../engine/network';
import type { MapOverlay } from '../state/types';

export interface MeetingSettings { goal: Goal; time: string; skipSteps: boolean }

interface Props {
  settings: MeetingSettings;
  update: (s: MeetingSettings) => void;
  net: Network;
  group: Walker[];
  change: (group: Walker[]) => void;
  closed: Set<number>;
  pin: number | null;
  pick: (i: number | null) => void;
  onOverlay: (o: MapOverlay) => void;
}

export function MeetPanel({settings, update, net, group, change, closed, pin, pick, onOverlay}: Props) {
  const { goal, time, skipSteps } = settings;
  const [copy, setCopy] = useState('');
  const buildings = useMemo(() => net.ids.map((_,i) => i).filter(i => net.categories[i] !== 'junction')
    .sort((a,b) => net.names[a].localeCompare(net.names[b])), [net]);
  const {costs, venues} = useMemo(() => meetingOptions(net, group, closed, skipSteps), [net, group, closed, skipSteps]);
  const ranked = useMemo(() => rankVenues(venues, goal), [venues, goal]);
  const best = ranked[0];
  const spot = pin === null ? best : ranked.find(v => v.node === pin);
  const arrival = time ? parseClock(time) : null;
  const plan = spot && arrival !== null ? [
    'Meet at ' + net.names[spot.node] + ' at ' + time,
    ...group.map((w,i) => (i+1) + '. ' + net.names[w.start] + ' · ' + (spot.seconds[i] ? 'leave by ' : '') + leaveAt(arrival,spot.seconds[i])),
    'Estimated walking times · CampusFlow',
  ].join('\n') : '';
  useEffect(() => setCopy(''), [plan]);

  useEffect(() => {
    const routes: MapOverlay['routes'] = [];
    const markers: MapOverlay['markers'] = [];
    for (const [i, w] of group.entries()) {
      if (!markers.some(m => m.node === w.start) && w.start !== spot?.node) {
        markers.push({node:w.start, kind:'stop', label:String(i+1)});
      }
      if (spot && spot.node !== w.start) {
        const path = search(net, w.start, spot.node, costs[i], 'dijkstra');
        routes.push({ nodes: path.nodes, role: 'leg', walker: i });
      }
    }
    if (spot) markers.push({node:spot.node,kind:'stop',label:'M'});
    const fitNodes = [...markers.map(m=>m.node), ...routes.flatMap(r => r.nodes)];
    onOverlay({ routes, markers, fitNodes, trace:null, fitKey: 'meet-' + fitNodes.join('.') });
  }, [net, group, costs, spot, onOverlay]);

  if (!group.length) return <p>This map needs at least two buildings for group planning.</p>;
  function edit(i: number, patch: Partial<Walker>) {
    change(group.map((w,k) => i === k ? {...w,...patch} : w));
  }
  return <div className="stack meet">
    <section>
      <h2 className="h2">Where should we meet?</h2>
      <div className="meet-labels" aria-hidden="true"><span>Starting building</span><span>m/min</span></div>
      {group.map((w,i) => <div className="meet-person" key={i}>
        <span className={'person p'+i}>{i+1}</span>
        <select className="input" aria-label={'Walker '+(i+1)+' start'} value={w.start} onChange={e=>edit(i,{start:+e.target.value})}>
          {buildings.map(n=><option key={n} value={n}>{net.names[n]}</option>)}
        </select>
        <select className="input" aria-label={'Walker '+(i+1)+' pace in metres per minute'} value={w.pace} onChange={e=>edit(i,{pace:+e.target.value})}>
          {[40,50,60,70,80,90,100,110,120,130].map(p=><option key={p}>{p}</option>)}
        </select>
        {group.length > 2 && <button className="meet-remove" aria-label={'Remove walker '+(i+1)} onClick={()=>change(group.filter((_,k)=>k!==i))}>×</button>}
      </div>)}
      <div className="walk-row">
        {group.length < 5 && <button className="btn btn-quiet" onClick={()=>change([...group,{start:buildings.find(n=>!group.some(w=>w.start===n)) ?? buildings[0],pace:80}])}>+ Add walker</button>}
        <label>Meet at <input aria-label="Meeting time" className="input" type="time" value={time} onChange={e=>update({...settings, time: e.target.value})}/></label>
      </div>
      <label className="check"><input type="checkbox" checked={skipSteps} onChange={e=>update({...settings, skipSteps: e.target.checked})}/> Exclude mapped stairs</label>
      <fieldset className="segmented">
        <legend className="field-label">Minimize walking time</legend>
        {(['longest','total'] as const).map(g=><label key={g} className={'seg'+(goal===g?' is-on':'')}>
          <input type="radio" name="meet-goal" checked={goal===g} onChange={()=>{ update({...settings, goal:g}); pick(null); }}/>
          <span>{g==='longest'?'Longest walk':'Group total'}</span>
        </label>)}
      </fieldset>
      {pin !== null && <button className="reach-link" onClick={()=>pick(null)}>Return to recommended spot</button>}
    </section>
    <section>
      {!spot ? <p role="status">{best ? 'Someone cannot reach that building. Choose another spot.' : 'No building is reachable by everyone. Check the closures in Route or change the starting buildings.'}</p> : <>
        <div className="meet-sign" role="status">
          <span>{pin===null ? 'Recommended' : 'Selected'} · {ranked.length} reachable places</span>
          <h3>{net.names[spot.node]}</h3>
          <div className="walk-row"><span>Longest <b>{clock(spot.longest)}</b></span><span>Total <b>{clock(spot.total)}</b></span></div>
        </div>
        <p className="note">M marks the meeting spot. Times use minutes and seconds. Leave times round up the walk. Shared starts show one number.</p>
        {group.map((w,i)=><div className="meet-trip" key={i}>
          <span className={'person p'+i}>{i+1}</span>
          <div><strong>{net.names[w.start]}</strong><div className="meet-bar"><i className={'p'+i} style={{width:(100*spot.seconds[i]/(spot.longest||1))+'%'}}/></div></div>
          <div><b>{clock(spot.seconds[i])}</b><br/>{arrival!==null && (spot.seconds[i]?'Leave ':'')}{arrival!==null && leaveAt(arrival,spot.seconds[i])}</div>
        </div>)}
        {!plan ? <p className="note">Set a meeting time for departure suggestions.</p> :
          <button className="btn" onClick={async()=>{try{await navigator.clipboard.writeText(plan);setCopy('Copied');}catch{setCopy('Select and copy the plan below');}}}>Copy meeting plan</button>}
        {copy && <p role="status">{copy}</p>}
        {copy && copy!=='Copied' && <textarea className="input" aria-label="Meeting plan" rows={6} readOnly value={plan} onFocus={e=>e.target.select()}/>}
      </>}
    </section>
    <section>
      <h2 className="h2">Compare meeting spots</h2>
      <p className="note">Choose a building below or on the map. Starting buildings are eligible. Active path closures apply. Building access, opening hours and step-free access are unverified.</p>
      {ranked.map(v=><button className="reach-row" key={v.node} aria-pressed={spot===v} onClick={()=>pick(v.node)}>
        <span>{net.names[v.node]}<small>Longest {clock(v.longest)} · Total {clock(v.total)}</small></span>
        {best===v && <b>Best</b>}
      </button>)}
    </section>
  </div>;
}
