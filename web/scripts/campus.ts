import { readFileSync, writeFileSync } from 'node:fs';
import { DOMParser } from '@xmldom/xmldom';
import { convertOsm, parseOsmText, type OsmWay } from '../src/import/osm';
import type { Category } from '../src/engine/types';

const data = parseOsmText(readFileSync(process.argv[2], 'utf8'), DOMParser as never);
const places: Record<string, Category> = {
  'Hanson Hall': 'residence', 'Paul Hall': 'residence', 'Patrick Hall': 'residence',
  'Masters Hall': 'academic', 'Glatfelter Hall': 'academic', 'Musselman Library': 'academic',
  'Science Center': 'academic', 'Schmucker Hall': 'academic', 'Weidensall Hall': 'academic',
  'Jaeger Center': 'fitness', 'The Dining Center': 'food', 'College Union Building': 'student',
  'Pennsylvania Hall': 'other', 'Christ Chapel': 'other', 'Breidenbaugh Hall': 'academic',
  'Stine Hall': 'residence', 'Eddie Plank Gymnasium': 'fitness', 'Brua Hall': 'academic',
};
// Clip ways at the campus boundary. Never join two runs across a gap.
const ways: OsmWay[] = [];
for (const w of data.ways) {
  if (w.tags.building) {
    if (Object.hasOwn(places, w.tags.name)) ways.push(w);
    continue;
  }
  if (!['footway', 'pedestrian', 'path', 'steps'].includes(w.tags.highway)) continue;
  let run: string[] = [];
  for (const id of w.nds) {
    const n = data.nodes.get(id);
    if (n && n.lat >= 39.8335 && n.lat <= 39.83795 && n.lon >= -77.23975 && n.lon <= -77.2323) {
      run.push(id);
      if (run.length === 2) ways.push({ ...w, nds: run });
    } else run = [];
  }
}
for (const n of data.nodes.values()) {
  if (!Object.hasOwn(places, n.tags.name)) delete n.tags.building;
}
const { dataset, report } = convertOsm({ ...data, ways }, {
  id: 'gettysburg-osm', title: 'Gettysburg College', categoryOverrides: places,
});
console.log(report);
writeFileSync('public/datasets/gettysburg-osm.json', JSON.stringify(dataset) + '\n');
