"""Extract street-visible tram tracks with matching cross sections at tile seams."""

from collections import defaultdict
from itertools import groupby
from math import ceil, floor

import osmium
from shapely import get_parts, line_merge, unary_union
from shapely.geometry import LineString, MultiLineString, Polygon

from city_projection import xy


def track_fragments(coords, size):
    def edges():
        for (ax, az), (bx, bz) in zip(coords, coords[1:]):
            dx, dz = bx - ax, bz - az
            cuts = {0, 1}
            for a, b, delta in ((ax, bx, dx), (az, bz, dz)):
                cuts.update((edge * size - a) / delta
                            for edge in range(floor(min(a, b) / size) + 1, ceil(max(a, b) / size)))
            cuts = sorted(cuts)
            def point(t):
                return round((ax + dx * t) * 100), round((az + dz * t) * 100)
            for start, end in zip(cuts, cuts[1:]):
                a, b = point(start), point(end)
                if a != b:
                    t = (start + end) / 2
                    yield (floor((ax + dx * t) / size), floor((az + dz * t) / size)), a, b

    chain = list(edges())
    if not chain:
        return
    closed = chain[0][1] == chain[-1][2]
    start = 0
    for key, parts in groupby(chain, key=lambda edge: edge[0]):
        segments = list(parts)
        end = start + len(segments)
        before = chain[start - 1][1] if start or closed else None
        after = chain[end % len(chain)][2] if end < len(chain) or closed else None
        yield key, [segments[0][1], *(b for _, _, b in segments)], before, after
        start = end


def import_tram_tracks(pbf, coverage, size):
    source = osmium.FileProcessor(str(pbf)).with_locations().with_filter(
        osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(
        osmium.filter.TagFilter(('railway', 'tram'), ('industrial', 'depot')))
    depots, tracks = [], []
    for way in source:
        tags = way.tags
        tram = tags.get('railway') == 'tram'
        depot = 'tram' in tags.get('depot', '').split(';')
        if not (tram or depot):
            continue
        if tram and (any(tags.get(key) not in (None, 'no') for key in ('bridge', 'tunnel', 'covered'))
                     or tags.get('layer') not in (None, '0')
                     or tags.get('location') in {'underground', 'indoor'}
                     or tags.get('indoor') == 'yes'
                     or tags.get('service') == 'yard'
                     or tags.get('access') in {'no', 'private'}):
            continue
        if len(way.nodes) < 2 or any(not node.location.valid() for node in way.nodes):
            continue
        points = [xy(node.lon, node.lat) for node in way.nodes]
        if depot and way.is_closed() and len(points) > 3:
            depots.append(Polygon(points).buffer(0))
        elif tram:
            tracks.append((tags.get('electrified') == 'contact_line', LineString(points)))

    visible = coverage.difference(unary_union(depots))
    lines = defaultdict(list)
    for contact, track in tracks:
        if visible.intersects(track):
            clipped = track if visible.covers(track) else track.intersection(visible)
            lines[contact].extend(part for part in get_parts(clipped) if part.geom_type == 'LineString')

    tiles = defaultdict(list)
    meters = 0
    for contact, parts in lines.items():
        # Reconnect OSM way splits before calculating rail offsets around a curve.
        for track in get_parts(line_merge(MultiLineString(parts))):
            meters += track.length
            for key, points, before, after in track_fragments(track.coords, size):
                tiles[key].append([int(contact), points, before, after])
    print(f'Tram tracks · {meters / 1000:.2f} km · {len(tiles)} tiles', flush=True)
    return tiles
