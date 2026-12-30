/**
 * CLI: convert an OpenStreetMap export into a CampusFlow dataset.
 *
 *   npx tsx scripts/import-osm.ts <input.osm|input.json> --id gettysburg-osm --title "Gettysburg College (OSM)" \
 *        [--out public/datasets/gettysburg-osm.json] [--snap 120] [--detour 1.15] [--categories categories.json]
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DOMParser } from '@xmldom/xmldom';
import { convertOsm, parseOsmText, reportToMarkdown } from '../src/import/osm';

const args = process.argv.slice(2);
const input = args[0];
if (!input || input.startsWith('--')) {
  console.error('Usage: npx tsx scripts/import-osm.ts <input.osm|input.json> --id <id> --title <title> [--out file] [--snap metres] [--detour factor] [--categories file.json]');
  process.exit(2);
}
const opt = (name: string, fallback?: string) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };
const id = opt('id', 'campus-osm')!, title = opt('title', 'Campus (OpenStreetMap)')!;
const out = opt('out', `public/datasets/${id}.json`)!;
const categories = opt('categories') ? JSON.parse(readFileSync(opt('categories')!, 'utf8')) : undefined;

const data = parseOsmText(readFileSync(input, 'utf8'), DOMParser as never);
const { dataset, report } = convertOsm(data, { id, title, snapMetres: Number(opt('snap', '120')), connectorDetour: Number(opt('detour', '1.15')), categoryOverrides: categories });
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(dataset));
console.log(`Wrote ${out}\n\n${reportToMarkdown(report)}`);
