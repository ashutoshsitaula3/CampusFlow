#!/usr/bin/env python3
"""Render benchmarks/results/results.json to benchmarks/results/benchmark.svg.

Standard library only. Plots measured values only; nothing is interpolated
except the straight segments joining the three measured graph sizes.
Usage: python3 benchmarks/plot.py [results.json] [out.svg]
"""
import json, math, sys
from pathlib import Path

root = Path(__file__).resolve().parent
src = Path(sys.argv[1]) if len(sys.argv) > 1 else root / "results" / "results.json"
out = Path(sys.argv[2]) if len(sys.argv) > 2 else root / "results" / "benchmark.svg"
data = json.loads(src.read_text())
env = data["environment"]

SERIES = [  # key, label, colour (validated palette slots 1-5), marker
    ("dijkstra_lazy", "Dijkstra, lazy PQ", "#257de0", "circle"),
    ("dijkstra", "Dijkstra, indexed heap", "#f47230", "square"),
    ("astar", "A*", "#00b894", "diamond"),
    ("bidirectional", "Bidirectional", "#f2a600", "triangle"),
    ("alt", "ALT (16 landmarks)", "#ee7fac", "cross"),
]
sizes = data["sizes"]
nodes = [s["nodes"] for s in sizes]


def val(s, key, field):
    qs = s["querySets"]["random"]
    if key not in qs:
        raise SystemExit(f"missing algorithm {key!r}; keys: {list(qs)}")
    return qs[key][field]


W, H = 1100, 540
PANEL_W, PANEL_H = 280, 300
LEFT = [70, 600]
TOP = 96


def marker(kind, x, y, c):
    r = 4.5
    if kind == "circle":
        return f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r}" fill="{c}" stroke="#fff" stroke-width="1.5"/>'
    if kind == "square":
        return f'<rect x="{x-r:.1f}" y="{y-r:.1f}" width="{2*r}" height="{2*r}" fill="{c}" stroke="#fff" stroke-width="1.5"/>'
    if kind == "diamond":
        return f'<polygon points="{x:.1f},{y-r-1:.1f} {x+r+1:.1f},{y:.1f} {x:.1f},{y+r+1:.1f} {x-r-1:.1f},{y:.1f}" fill="{c}" stroke="#fff" stroke-width="1.5"/>'
    if kind == "triangle":
        return f'<polygon points="{x:.1f},{y-r-1:.1f} {x+r+1:.1f},{y+r:.1f} {x-r-1:.1f},{y+r:.1f}" fill="{c}" stroke="#fff" stroke-width="1.5"/>'
    return (f'<path d="M{x-r:.1f} {y-r:.1f}L{x+r:.1f} {y+r:.1f}M{x-r:.1f} {y+r:.1f}L{x+r:.1f} {y-r:.1f}" '
            f'stroke="{c}" stroke-width="2.5" fill="none"/>')


def panel(i, title, field, unit, decades, skip=(), rename=None):
    x0 = LEFT[i]
    lo, hi = decades
    ys = lambda v: TOP + PANEL_H - (math.log10(v) - lo) / (hi - lo) * PANEL_H
    xs = lambda n: x0 + (math.log10(n) - 3) / 2 * PANEL_W
    g = [f'<text x="{x0}" y="{TOP-34}" class="t">{title}</text>',
         f'<text x="{x0}" y="{TOP-16}" class="s">{unit}, log scale</text>']
    for d in range(lo, hi + 1):
        y = ys(10 ** d)
        g.append(f'<line x1="{x0}" x2="{x0+PANEL_W}" y1="{y:.1f}" y2="{y:.1f}" class="grid"/>')
        g.append(f'<text x="{x0-8}" y="{y+4:.1f}" class="a" text-anchor="end">{10**d:,}</text>')
    for n in nodes:
        g.append(f'<text x="{xs(n):.1f}" y="{TOP+PANEL_H+20}" class="a" text-anchor="middle">{n:,}</text>')
    g.append(f'<text x="{x0+PANEL_W/2}" y="{TOP+PANEL_H+40}" class="a" text-anchor="middle">graph nodes, log scale</text>')
    ends = []
    for key, label, c, m in SERIES:
        if key in skip:
            continue
        label = (rename or {}).get(key, label)
        pts = [(xs(s["nodes"]), ys(val(s, key, field))) for s in sizes]
        g.append(f'<polyline fill="none" stroke="{c}" stroke-width="2" points="{" ".join(f"{x:.1f},{y:.1f}" for x,y in pts)}"/>')
        for x, y in pts:
            g.append(marker(m, x, y, c))
        ends.append([pts[-1][1], label])
    # direct labels at the right end, nudged apart (min 13px)
    ends.sort()
    for k in range(1, len(ends)):
        if ends[k][0] - ends[k-1][0] < 13:
            ends[k][0] = ends[k-1][0] + 13
    for y, label in ends:
        g.append(f'<text x="{x0+PANEL_W+10}" y="{y+4:.1f}" class="l">{label}</text>')
    return "\n".join(g)


def decades_for(field):
    vals = [val(s, k, field) for s in sizes for k, *_ in SERIES]
    return math.floor(math.log10(min(vals))), math.ceil(math.log10(max(vals)))


body = [
    panel(0, "Median query time", "medianUs", "microseconds", decades_for("medianUs")),
    panel(1, "Nodes settled per query", "meanExplored", "nodes, mean", decades_for("meanExplored"),
          skip=("dijkstra_lazy",), rename={"dijkstra": "Dijkstra (both variants)"}),
]
foot1 = "Random source/target pairs on seeded synthetic street-like graphs."
foot2 = (f"{env['cpu']}, {env['availableProcessors']} logical CPUs, Java {env['java']}. "
         f"Shared VM: timings vary up to ~2x between runs.")
svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" aria-labelledby="ttl dsc" font-family="Barlow, Helvetica, Arial, sans-serif">
<title id="ttl">Shortest-path query cost by algorithm and graph size</title>
<desc id="dsc">Median query time and mean settled nodes for five algorithms on 1,000, 10,000 and 100,000 node synthetic graphs. Exact values are in benchmarks/results/results.md.</desc>
<style>
.t{{font-size:16px;font-weight:600;fill:#191919}} .s{{font-size:12px;fill:#666}} .a{{font-size:11px;fill:#666}}
.l{{font-size:12px;fill:#191919}} .grid{{stroke:#e6e6e6;stroke-width:1}} .f{{font-size:11px;fill:#666}}
</style>
<rect width="{W}" height="{H}" fill="#fff"/>
{chr(10).join(body)}
<text x="70" y="{H-52}" class="f">{foot1}</text>
<text x="70" y="{H-36}" class="f">{foot2}</text>
<text x="70" y="{H-20}" class="f">Both Dijkstra variants settle identical nodes, so the right panel draws them once. These numbers say nothing about a real campus graph. Reproduce with core/run-benchmark.sh.</text>
</svg>
'''
out.write_text(svg)
print("wrote", out)
