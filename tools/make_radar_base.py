#!/usr/bin/env python3
"""Build the radar basemap SVGs for the Hot Sheet app (run once; output is static).

radar-base.svg    : water + land + inland lakes            (drawn UNDER the radar)
radar-overlay.svg : shorelines, state + county lines, cities (drawn OVER the radar)

Box: lon -88.5..-84.0, lat 43.3..46.3 in Web Mercator (EPSG:3857), the same box the
app asks the IEM radar WMS for, so the layers line up. viewBox 900x846.
Data: Natural Earth 10m (public domain) + US county outlines (plotly/datasets, Census-derived).
Usage: python3 make_radar_base.py /path/to/geojson-dir  (needs shapely)
"""
import json, math, os, sys
from shapely.geometry import shape, box, mapping
import warnings; warnings.simplefilter('ignore', DeprecationWarning)
from shapely.ops import transform

SRC = sys.argv[1] if len(sys.argv) > 1 else '/tmp/ne'
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
R = 20037508.342789244
X0, Y0, X1, Y1 = -9851775, 5357747, -9350837, 5828555
W, H = 900, 846
def px(lon, lat):
    x = lon * R / 180; y = math.log(math.tan((90 + lat) * math.pi / 360)) * R / math.pi
    return ((x - X0) / (X1 - X0) * W, (Y1 - y) / (Y1 - Y0) * H)
def proj(x, y, z=None): return px(x, y)
CLIP = box(-89.5, 42.6, -83.0, 47.0)

def feats(name):
    return json.load(open(os.path.join(SRC, name)))['features']
def geoms(name, keep=lambda p: True):
    out = []
    for f in feats(name):
        if not f.get('geometry') or not keep(f.get('properties') or {}): continue
        g = shape(f['geometry'])
        if not g.intersects(CLIP): continue
        g = g.intersection(CLIP)
        if g.is_empty: continue
        out.append(transform(proj, g).simplify(0.6, preserve_topology=True))
    return out
def d_poly(g):
    s = []
    polys = [g] if g.geom_type == 'Polygon' else [p for p in getattr(g, 'geoms', []) if p.geom_type == 'Polygon']
    for p in polys:
        for ring in [p.exterior, *p.interiors]:
            c = list(ring.coords)
            s.append('M' + 'L'.join(f'{x:.1f},{y:.1f}' for x, y in c) + 'Z')
    return ''.join(s)
def d_line(g):
    s = []
    if g.geom_type in ('Polygon', 'MultiPolygon'):
        return d_poly(g)
    lines = [g] if g.geom_type == 'LineString' else [l for l in getattr(g, 'geoms', []) if l.geom_type == 'LineString']
    for l in lines:
        c = list(l.coords)
        if len(c) > 1: s.append('M' + 'L'.join(f'{x:.1f},{y:.1f}' for x, y in c))
    return ''.join(s)

land = geoms('ne_10m_land.geojson')
lakes = geoms('ne_10m_lakes.geojson')
states = geoms('ne_10m_admin_1_states_provinces_lines.geojson')
counties = geoms('counties.geojson', lambda p: p.get('STATE') in ('26', '55'))  # MI, WI

WATER, LAND, LAND_EDGE = '#0d2a4a', '#566552', '#6b7a66'
base = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" preserveAspectRatio="none">',
        f'<rect width="{W}" height="{H}" fill="{WATER}"/>',
        f'<path fill="{LAND}" d="{"".join(d_poly(g) for g in land)}"/>',
        f'<path fill="{WATER}" d="{"".join(d_poly(g) for g in lakes)}"/>',
        '</svg>']
open(os.path.join(OUT, 'radar-base.svg'), 'w').write('\n'.join(base))

CITIES = [  # name, lon, lat, label dx, dy, anchor, big
    ('Traverse City', -85.6206, 44.7631, 16, 10, 'start', True),
    ('Green Bay', -88.0198, 44.5192, 12, 6, 'start', False),
    ('Ludington', -86.4498, 43.9553, 12, 8, 'start', False),
    ('Mackinaw City', -84.7278, 45.7775, -12, 9, 'end', False),
    ('Petoskey', -84.9553, 45.3736, 12, 8, 'start', False),
    ('Cadillac', -85.4012, 44.2519, 12, 8, 'start', False),
    ('Manistee', -86.3242, 44.2444, 12, 8, 'start', False),
    ('Escanaba', -87.0647, 45.7453, -12, 8, 'end', False),
    ('Sturgeon Bay', -87.3770, 44.8342, -12, 8, 'end', False),
    ('Manitowoc', -87.6573, 44.0886, 12, 8, 'start', False),
    ('Gaylord', -84.6748, 45.0275, 12, 8, 'start', False),
    ('Big Rapids', -85.4837, 43.6981, 12, 8, 'start', False),
]
ov = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" preserveAspectRatio="none" font-family="system-ui,-apple-system,Segoe UI,Roboto,sans-serif">',
      f'<path fill="none" stroke="#ffffff" stroke-opacity=".28" stroke-width="1" d="{"".join(d_line(g) for g in counties)}"/>',
      f'<path fill="none" stroke="#bfe3ff" stroke-width="2.2" stroke-linejoin="round" d="{"".join(d_poly(g) for g in land)}{"".join(d_poly(g) for g in lakes)}"/>',
      f'<path fill="none" stroke="#ffe08a" stroke-width="3.5" stroke-dasharray="10 5" stroke-opacity=".85" d="{"".join(d_line(g) for g in states)}"/>',
      '<g font-weight="800" fill="#ffffff" stroke="#000" stroke-width="5" stroke-linejoin="round" paint-order="stroke">',
      f'<text x="{px(-86.62,44.30)[0]:.0f}" y="{px(-86.62,44.30)[1]:.0f}" font-size="30" font-style="italic" fill="#9cc8f0" text-anchor="middle" transform="rotate(-72 {px(-86.62,44.30)[0]:.0f} {px(-86.62,44.30)[1]:.0f})">Lake Michigan</text>',
      f'<text x="{px(-88.25,45.25)[0]:.0f}" y="{px(-88.25,45.25)[1]:.0f}" font-size="26" fill="#ffe08a" text-anchor="start">WIS</text>',
      f'<text x="{px(-84.35,44.55)[0]:.0f}" y="{px(-84.35,44.55)[1]:.0f}" font-size="26" fill="#ffe08a" text-anchor="middle">MICH</text>']
for name, lon, lat, dx, dy, anc, big in CITIES:
    x, y = px(lon, lat)
    if big:
        ov.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="10" fill="#ffcc00" stroke="#000" stroke-width="3"/>')
        ov.append(f'<text x="{x+dx:.0f}" y="{y+dy:.0f}" font-size="40" font-weight="900" fill="#ffcc00">TVC</text>')
    else:
        ov.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="5.5" fill="#fff" stroke="#000" stroke-width="2"/>')
        ov.append(f'<text x="{x+dx:.0f}" y="{y+dy:.0f}" font-size="29" text-anchor="{anc}">{name}</text>')
ov += ['</g>', '</svg>']
open(os.path.join(OUT, 'radar-overlay.svg'), 'w').write('\n'.join(ov))
print('wrote radar-base.svg', os.path.getsize(os.path.join(OUT, 'radar-base.svg')), 'radar-overlay.svg', os.path.getsize(os.path.join(OUT, 'radar-overlay.svg')))
