/** Plain-language names for each kind of line on the map. Shared by the map legend and the Data tab. */
export const LINE_LABELS: Record<string, string> = {
  surveyed: 'Surveyed path (verified)',
  osm: 'OpenStreetMap path (not independently verified)',
  derived: 'Building connector (modelled)',
  simulated: 'Simulated path',
  stairs: 'Stairs',
  closed: 'Closed path',
};

export const SOURCE_ORDER = ['surveyed', 'osm', 'derived', 'simulated'] as const;

export const PROVENANCE_LABEL: Record<string, string> = {
  simulated: 'Simulated data',
  'osm-import': 'OpenStreetMap data',
  surveyed: 'Surveyed data',
};

export const PROVENANCE_NOTE: Record<string, string> = {
  simulated: 'Building names are real, but the layout, distances, stairs and closures are simulated. Distances are estimates, not measurements of the real campus.',
  'osm-import': 'Paths and building positions come from OpenStreetMap, a community-edited map that this project has not surveyed or audited. Links from each building to its nearest path are modelled.',
  surveyed: 'Paths were measured on site. Distances and accessibility notes come from that survey.',
};
