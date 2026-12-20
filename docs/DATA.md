# Dataset provenance

The dataset is a small, intentionally synthetic graph inspired by campus geography. Destination names and general placement are informed by:

- [Gettysburg College interactive campus map](https://www.gettysburg.edu/map) — official campus destination reference.
- [Musselman Library location information](https://www.gettysburg.edu/library/visitor-information/location) — the library is described as central, with Pennsylvania Hall to the south, Weidensall to the east, and Paul Hall to the north.
- [Gettysburg College campus map directory (archived PDF hosted by a third party)](https://static1.squarespace.com/static/5c4c4fc512b13f52d82668ca/t/636974b1cb951171f3cae955/1667855538169/Location%2Bof%2BESL.pdf) — older directory and relative layout. It is not a current accessibility audit.
- [Gettysburg College disability services and resources](https://www.gettysburg.edu/offices/human-resources/disability-services/) — authoritative source for campus accessibility guidance.

No map artwork, building footprints, or surveyed pedestrian geometry is reproduced. Coordinates are manually positioned in an abstract planar schematic. Edge types and costs were constructed for algorithm demonstrations. Even the stair and closure examples are hypothetical. Distances are computed from that abstract geometry and **must not** be interpreted as measured walking distances. The sample schedule is fictional.

## CSV schema

```csv
node,id,name,category,x,y
edge,start,end,multiplier,kind
```

Node IDs are unique lowercase identifiers. Types are `academic`, `residence`, `student`, `fitness`, `food` or `junction`. Edge endpoints must exist, multipliers must be at least 1, and kinds are `walk` or `stairs`. Edges are undirected and duplicates are rejected.

## Verification plan

To convert to real-world campus data, survey public routes with permission where needed; record GPS or map-derived geometry with provenance, obtain reliable accessible-route information, validate distances with walking observations, and verify each route before representing it as navigation. Any imported map dataset must comply with its attribution and licensing requirements.
