export type Category = 'academic' | 'residence' | 'student' | 'food' | 'fitness' | 'junction' | 'other';
export type EdgeKind = 'walk' | 'stairs';
/** Where an edge comes from. Only 'surveyed' counts as verified; OSM is community-mapped and unaudited. */
export type EdgeSource = 'simulated' | 'osm' | 'derived' | 'surveyed';
export type Wheelchair = 'yes' | 'limited' | 'no';

export interface DatasetNode {
  id: string;
  name: string;
  category: Category;
  /** Planar datasets: metres in an arbitrary local frame. */
  x?: number;
  y?: number;
  /** Geographic datasets: WGS84 degrees. */
  lat?: number;
  lon?: number;
}

export interface DatasetEdge {
  a: string;
  b: string;
  kind: EdgeKind;
  /** Walking length in metres (must be >= straight-line distance between endpoints). */
  metres: number;
  source: EdgeSource;
  /** OSM `wheelchair` tag if present. Absent means unknown, not accessible. */
  wheelchair?: Wheelchair;
  /** OSM `surface` tag if present. */
  surface?: string;
  /** Polyline for drawing: [lat, lon] pairs from the first to the second endpoint. */
  shape?: [number, number][];
}

/** A routing dataset. `provenance` states where the data comes from; the UI always displays it. */
export interface Dataset {
  id: string;
  title: string;
  provenance: 'simulated' | 'osm-import' | 'surveyed';
  description: string;
  metric: 'planar' | 'geo';
  /** Required credit line when the data comes from OpenStreetMap. */
  attribution?: string;
  nodes: DatasetNode[];
  edges: DatasetEdge[];
}

export type Algorithm = 'dijkstra' | 'astar' | 'bidirectional';

export interface SearchResult {
  found: boolean;
  nodes: number[];
  cost: number;
  settled: number;
  relaxed: number;
}

export interface TraceEvent {
  kind: 'push' | 'settle';
  node: number;
  /** Distance from the search origin when the event happened. */
  cost: number;
  /** Which search the event belongs to (bidirectional only). */
  side: 'f' | 'b';
}
