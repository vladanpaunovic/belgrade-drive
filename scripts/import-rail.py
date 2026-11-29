"""Build the Belgrade rail layer from an OSM Serbia extract and operator PDF tables.

Usage: uv run --with osmium --with pymupdf python scripts/import-rail.py SERBIA.osm.pbf TIMETABLE_DIRECTORY
The directory contains the six PDFs listed in the data credits. Requires pdftotext.
"""

import argparse
import base64
from collections import defaultdict
from functools import lru_cache
import heapq
import json
import math
from pathlib import Path
import re
import subprocess
import struct
import unicodedata

import osmium
import pymupdf


CYRILLIC = str.maketrans(dict(zip(
    'абвгдђежзијклљмнњопрстћуфхцчџш',
    'a b v g d dj e z z i j k l lj m n nj o p r s t c u f h c c dz s'.split(),
)))
TIMETABLES = ('southwest', 'south', 'west', 'east', 'north', 'commuter')
TRAIN = re.compile(r'(?<!\S)\d{3,5}(?!\S)')
TIME = re.compile(r'(?<!\d)([0-2]?\d)[., :](\d{2})(?!\d)')
FLAGS = re.compile('[❶❷❸❹❺]')
CELL = re.compile(r'(?<!\d)([0-2]?\d)[., :](\d{2})(?!\d)|[│|]')
STOP_LABELS = {
    'altina': 'Altina', 'batajnica': 'Batajnica', 'beograd centar': 'Beograd Centar',
    'barajevo': 'Barajevo', 'barajevo centar': 'Barajevo Centar', 'bela reka': 'Bela Reka',
    'beli potok': 'Beli Potok', 'beska': 'Beška', 'golubinci': 'Golubinci', 'indjija': 'Inđija',
    'jajinci': 'Jajinci', 'kamendin': 'Kamendin',
    'karadjordjev park': 'Karađorđev park', 'kijevo': 'Kijevo', 'klenje': 'Klenje', 'knezevac': 'Kneževac',
    'kovacevac': 'Kovačevac', 'kraljevci': 'Kraljevci',
    'krnjaca': 'Krnjača', 'krnjaca most': 'Krnjača most', 'lajkovac': 'Lajkovac', 'lazarevac': 'Lazarevac',
    'mladenovac': 'Mladenovac', 'nova pazova': 'Nova Pazova', 'novi beograd': 'Novi Beograd',
    'ovca': 'Ovča', 'pancevacki most': 'Pančevački most', 'pancevo glavna': 'Pančevo glavna',
    'pancevo varos': 'Pančevo varoš', 'pancevo vojlovica': 'Pančevo Vojlovica',
    'petlovo brdo': 'Petlovo brdo', 'petrovaradin': 'Petrovaradin', 'pinosava': 'Pinosava',
    'putinci': 'Putinci', 'rakovica': 'Rakovica', 'ralja': 'Ralja',
    'resnik': 'Resnik', 'ripanj': 'Ripanj', 'ripanj kolonija': 'Ripanj kolonija', 'ruma': 'Ruma',
    'sebes': 'Sebeš', 'sopot kosmajski': 'Sopot Kosmajski', 'sremski karlovci': 'Sremski Karlovci',
    'stara pazova': 'Stara Pazova', 'valjevo': 'Valjevo', 'vlasko polje': 'Vlaško Polje',
    'stepojevac': 'Stepojevac', 'tosin bunar': 'Tošin bunar', 'vukov spomenik': 'Vukov spomenik',
    'veliki borak': 'Veliki Borak', 'vreoci': 'Vreoci', 'leskovac kolubarski': 'Leskovac Kolubarski',
    'nenadovac': 'Nenadovac', 'zemun': 'Zemun', 'zemunsko polje': 'Zemunsko polje',
}


def key(value):
    text = value.lower().translate(CYRILLIC).replace('đ', 'dj')
    text = ''.join(c for c in unicodedata.normalize('NFD', text) if not unicodedata.combining(c))
    text = re.sub(r'\s+(?:stajaliste|staj\.?|ukr\.?|ukrsnica|stanica)$', '', text.strip())
    return {'inđija': 'indjija', 'indija': 'indjija', 'sremski karlovci stajaliste': 'sremski karlovci'}.get(text, text)


def project(location):
    return round((location.lon - 20.458) * 78830, 2), round((44.8175 - location.lat) * 111130, 2)


def parse_tables(pdf, source):
    content = subprocess.check_output(['pdftotext', '-layout', str(pdf), '-'], text=True)
    for table in re.split(r'(?im)(?=^ *(?:broj voza|број воза))', content)[1:]:
        rows = table.replace('\f', '\n\f\n').split('\n')
        header = next((i for i, line in enumerate(rows[:5]) if len(list(TRAIN.finditer(line))) >= 2), None)
        if header is None:
            continue
        columns = [(m.group(), (m.start() + m.end()) / 2) for m in TRAIN.finditer(rows[header])]
        calls = defaultdict(list)
        flags = {}
        new_page = False
        for line in rows[header + 1:]:
            if line == '\f':
                new_page = True
                continue
            if new_page:
                anchor = list(CELL.finditer(line))
                if len(anchor) == len(columns) and any(m[0] in ('|', '│') for m in anchor):
                    columns = [(number, (m.start() + m.end()) / 2) for (number, _), m in zip(columns, anchor)]
                    new_page = False

            def column(match):
                center = (match.start() + match.end()) / 2
                number, col = min(columns, key=lambda c: abs(c[1] - center))
                return number if abs(col - center) <= 3.5 else None

            if 'Kalendar saobraćaja' in line:
                flags.update((column(m), m.group()) for m in FLAGS.finditer(line))
            prefix = int(columns[0][1]) - len(columns[0][0]) // 2
            name = key(line[:prefix - 1])
            if name not in STOP_LABELS:
                continue
            for match in TIME.finditer(line, max(0, prefix - 1)):
                number = column(match)
                if number:
                    minute = int(match[1]) * 60 + int(match[2])
                    if calls[number] and minute < calls[number][-1][1]:
                        if calls[number][-1][1] - minute < 720:
                            continue
                        minute += 1440
                    calls[number].append((name, minute))

        for number, times in calls.items():
            flag = flags.get(number)
            if ((source == 'north' and flag in ('❸', '❹')) or
                    (source == 'southwest' and flag in ('❸', '❺'))):
                continue
            if source == 'southwest' and number in ('1130', '1131'):
                continue  # Seasonal Bar service ended before the bundled validity window.
            if len({name for name, _ in times}) >= 2:
                yield number, flag, times


def rolling_stock(number, source):
    if source == 'commuter':
        return 'rvr'
    if number in ('432', '433'):
        return 'bar'
    if source == 'north' and (number.startswith('125') or 540 <= int(number) <= 559):
        # Both classes are published for Soko. Public passenger timetables omit unit allocation.
        return 'kiss' if int(number) % 4 in (0, 1) else 'tiger'
    if number in ('620', '621', '622', '623'):
        return 'diesel'
    return 'flirt'


def timetable(directory):
    trips = {}
    for source in TIMETABLES:
        for number, flag, calls in parse_tables(directory / (source + '.pdf'), source):
            previous = trips.get(number)
            if previous and source != 'commuter':
                _, _, old = previous
                common = {name for name, _ in calls}
                calls = sorted([*calls, *((name, time) for name, time in old if name not in common)], key=lambda item: item[1])
            trips[number] = source, flag, calls
    return trips


def commuter_weekdays(pdf):
    # The 8000 header is flattened into a graphic on the operator's first page.
    weekdays = {'8000'}
    with pymupdf.open(pdf) as document:
        for page in document:
            numbers = [word for word in page.get_text('words') if re.fullmatch(r'[78]\d{3}', word[4])]
            for drawing in page.get_drawings():
                fill = drawing['fill']
                bounds = drawing['rect']
                if not fill or not (.75 < fill[0] < .85 and fill[1] > .99 and bounds.width > 20):
                    continue
                candidates = [(bounds.x0 - x1, number) for _, y0, x1, y1, number, *_ in numbers
                              if bounds.y0 <= (y0 + y1) / 2 <= bounds.y1 and 0 < bounds.x0 - x1 < 30]
                if candidates:
                    weekdays.add(min(candidates)[1])
    return weekdays


def extract_network(pbf):
    points, graph, names, ways = {}, defaultdict(list), defaultdict(list), []
    filters = osmium.filter.TagFilter(('railway', 'rail'), ('railway', 'station'),
                                     ('railway', 'halt'), ('railway', 'stop'),
                                     ('public_transport', 'stop_position'))
    network = osmium.FileProcessor(str(pbf)).with_locations().with_filter(filters)
    for item in network:
        if isinstance(item, osmium.osm.Node):
            if item.location.valid():
                for tag in ('name:sr-Latn', 'name', 'name:sr', 'name:en'):
                    station = key(item.tags.get(tag, ''))
                    if station in STOP_LABELS:
                        names[station].append((project(item.location), item.id))
            continue
        if not isinstance(item, osmium.osm.Way) or item.tags.get('railway') != 'rail':
            if isinstance(item, osmium.osm.Way) and item.tags.get('railway') in ('station', 'halt'):
                station = key(item.tags.get('name:sr-Latn') or item.tags.get('name', ''))
                positions = [project(n.location) for n in item.nodes if n.location.valid()]
                if station in STOP_LABELS and positions:
                    names[station].append((tuple(sum(axis) / len(axis) for axis in zip(*positions)), item.id))
            continue
        if item.tags.get('construction') == 'yes' or item.tags.get('disused') == 'yes':
            continue
        nodes = [(node.ref, project(node.location)) for node in item.nodes if node.location.valid()]
        if not any(-81000 < x < 34000 and -61000 < z < 92000 for _, (x, z) in nodes):
            continue
        tunnel = item.tags.get('tunnel') not in (None, 'no')
        bridge = item.tags.get('bridge') not in (None, 'no')
        # Main running lines take precedence over yard and siding shortcuts.
        weight = 3 if item.tags.get('service') in ('yard', 'siding', 'spur') else 1
        way = len(ways)
        ways.append((tunnel, bridge, nodes))
        points.update(nodes)
        direction = item.tags.get('railway:preferred_direction')
        for (before, a), (after, b) in zip(nodes, nodes[1:]):
            cost = math.dist(a, b) * weight
            graph[before].append((after, cost * (5 if direction == 'backward' else 1), way))
            graph[after].append((before, cost * (5 if direction == 'forward' else 1), way))
    stations = {}
    for name, candidates in names.items():
        center = candidates[0][0]
        rail_stops = {node for _, node in candidates if node in graph}
        nearby = heapq.nsmallest(4, points, key=lambda node: math.dist(center, points[node]))
        rail_stops.update(node for node in nearby if math.dist(center, points[node]) <= 135)
        if rail_stops:
            stations[name] = sorted(rail_stops, key=lambda node: math.dist(center, points[node]))[:8]
    return points, graph, ways, stations


def shortest(graph, start, end):
    if start == end:
        return None
    queue = [(0, start)]
    distance = {start: 0}
    previous = {}
    while queue:
        cost, node = heapq.heappop(queue)
        if cost != distance[node]:
            continue
        if node == end:
            edges = []
            while node != start:
                before, way = previous[node]
                edges.append((before, node, way))
                node = before
            return cost, edges[::-1]
        for neighbor, weight, way in graph[node]:
            candidate = cost + weight
            if candidate < distance.get(neighbor, math.inf):
                distance[neighbor] = candidate
                previous[neighbor] = node, way
                heapq.heappush(queue, (candidate, neighbor))
    return None


def rail_heights(points, ways):
    root = Path('public/data/city')
    manifest = json.loads((root / 'manifest.json').read_text())
    size, step = manifest['tileSize'], manifest['step']
    stride = size // step + 1

    @lru_cache(maxsize=100)
    def tile(col, row):
        path = root / f'{col}_{row}.json'
        if not path.exists():
            return None
        data = base64.b64decode(json.loads(path.read_text())['height'])
        return struct.unpack('<' + 'h' * (len(data) // 2), data)

    @lru_cache(maxsize=None)
    def ground(x, z):
        col, row = math.floor(x / size), math.floor(z / size)
        values = tile(col, row)
        if values is None:
            return -52
        u, v = (x - col * size) / step, (z - row * size) / step
        i, j = min(math.floor(u), stride - 2), min(math.floor(v), stride - 2)
        s, t = u - i, v - j
        index = j * stride + i
        a, b, c, d = (values[k] for k in (index, index + 1, index + stride, index + stride + 1))
        return (.1 * (a + (b - a) * s + (c - a) * t) if s + t <= 1
                else .1 * (d + (c - d) * (1 - s) + (b - d) * (1 - t)))

    @lru_cache(maxsize=None)
    def elevations(way):
        tunnel, bridge, nodes = ways[way]
        first, last = nodes[0][1], nodes[-1][1]
        if bridge:
            # The terrain grid contains the river or road under a bridge.
            low, high = ground(*first), ground(*last)
            long_span = math.dist(first, last) > 90
            heights = {}
            for node, (x, z) in nodes:
                t = min(1, math.dist(first, (x, z)) / max(1, math.dist(first, last)))
                height = low + (high - low) * t + (2.0 if long_span else .7)
                if -2730 < x < -1170 and 1400 < z < 2480:
                    # The Sava Commission gives a 90 m soffit. Estimate rail level 3.2 m above it.
                    amount = min(1, (x + 2730) / 875, (-1170 - x) / 355)
                    height += max(0, -33.0 - height) * amount
                heights[node] = height
            return heights
        return {node: ground(*p) + (.23 if not tunnel else -6) for node, p in nodes}

    return lambda node, way: round(elevations(way).get(node, ground(*points[node])), 2)


def generate(pbf, directory):
    points, graph, ways, stations = extract_network(pbf)
    height = rail_heights(points, ways)
    legs, routes, journeys = [], {}, []
    services = {}
    commuter_workdays = commuter_weekdays(directory / 'commuter.pdf')
    print('Mapped stations:', ', '.join(stations))

    @lru_cache(maxsize=None)
    def connection(start, end):
        return shortest(graph, start, end)

    @lru_cache(maxsize=None)
    def running_lines(station_ids):
        # A station can sit on parallel tracks. Choose the stop on the running line,
        # using the whole journey instead of forcing a reversal at each point pin.
        options = {node: (0, []) for node in stations[station_ids[0]]}
        for station in station_ids[1:]:
            possible = {}
            for end in stations[station]:
                for start, (cost, previous) in options.items():
                    candidate = connection(start, end)
                    if candidate is None:
                        continue
                    length, edges = candidate
                    if previous:
                        before = previous[-1][-1][0]
                        if before == edges[0][1]:
                            continue
                    total = cost + length
                    if total < possible.get(end, (math.inf, []))[0]:
                        possible[end] = (total, [*previous, edges])
            if not possible:
                return []
            options = possible
        return min(options.values(), key=lambda value: value[0])[1]

    for number, (source, flag, calls) in timetable(directory).items():
        if source == 'southwest' and flag == '❹' and int(number) % 2 == 1:
            continue
        if source == 'southwest' and flag == '❷' and int(number) % 2 == 0:
            continue
        if source == 'west' and flag == '❸':
            continue
        calls = [(stop, time) for stop, time in calls if stop in stations]
        stops = []
        for name, time in calls:
            if stops and stops[-1][0] == name:
                stops[-1][2] = time * 60
            else:
                stops.append([name, time * 60, time * 60])
        if len(stops) < 2:
            continue
        route = running_lines(tuple(stop[0] for stop in stops))
        if not route:
            print('No continuous track for', number, [stop[0] for stop in stops])
            continue
        for first, last, edges in zip(stops, stops[1:], route):
            a, b = first[0], last[0]
            if last[1] <= first[2]:
                continue
            path_id = edges[0][0], edges[-1][1]
            if path_id not in routes:
                routes[path_id] = len(legs)
                def point(node, way):
                    tunnel, bridge, *_ = ways[way]
                    return [*points[node], int(tunnel) + 2 * int(bridge), height(node, way)]

                legs.append([point(start, way) for start, _, way in edges] + [point(edges[-1][1], edges[-1][2])])
            leg = routes[path_id]
            sunday = flag == '❶' and source in ('east', 'west', 'south')
            saturday = flag == '❷' and source in ('north', 'west', 'south')
            weekdays = ((flag == '❶' and source in ('north', 'southwest')) or
                        (source == 'commuter' and number in commuter_workdays))
            mask = 127 & ~(64 if sunday or weekdays else 0) & ~(32 if saturday or weekdays else 0)
            journeys.append([number, rolling_stock(number, source), leg, a, b, first[1], first[2], last[1], mask])
            services[source] = services.get(source, 0) + 1
    print('Legs by service:', services)
    return {
        'start': '20261129', 'end': '20261212', 'legs': legs, 'journeys': journeys,
        'stations': {name: [STOP_LABELS[name], *points[nodes[0]]] for name, nodes in stations.items()},
    }


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('pbf', type=Path)
    parser.add_argument('timetables', type=Path)
    args = parser.parse_args()
    result = generate(args.pbf, args.timetables)
    if not result['journeys']:
        raise RuntimeError('No scheduled rail journeys were imported')
    Path('public/data/rail.json').write_text(json.dumps(result, ensure_ascii=False, separators=(',', ':')) + '\n')
