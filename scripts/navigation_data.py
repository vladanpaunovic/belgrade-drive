"""Extract the routable roads and searchable addresses for the offline navigator."""

from collections import defaultdict
from shapely import Point, LineString, prepare
import osmium


WEIGHT = {
    'motorway': 100, 'motorway_link': 108, 'trunk': 104, 'trunk_link': 110,
    'primary': 110, 'primary_link': 116, 'secondary': 115, 'secondary_link': 119,
    'tertiary': 120, 'tertiary_link': 125, 'residential': 136, 'unclassified': 135,
    'living_street': 150, 'service': 165, 'track': 210,
}
WALKWAYS = {'pedestrian', 'footway', 'cycleway', 'path', 'steps'}
DENIED = {'private', 'no', 'customers', 'delivery', 'agricultural', 'forestry'}


def extract_navigation(pbf, coverage, xy, road_name, latin):
    area = coverage.buffer(125)
    prepare(area)
    west, north, east, south = area.bounds
    names, labels = {}, []
    node_ids, nodes = {}, []
    ways, addresses = [], {}
    street_locations = defaultdict(list)
    way_ids = {}
    restrictions = []

    def inside(x, z):
        return west <= x <= east and north <= z <= south

    def record_address(tags, x, z):
        street = tags.get('addr:street') or tags.get('addr:place')
        number = tags.get('addr:housenumber')
        if not street or not number or not area.covers(Point(x, z)):
            return
        street = latin(street.strip())
        zone = latin((tags.get('addr:suburb') or tags.get('addr:city') or '').strip())
        for token in number.split(';'):
            house = latin(token.strip())
            if not house or len(house) > 32:
                continue
            key = street.casefold(), house.casefold(), round(x / 10), round(z / 10)
            addresses[key] = [street, house, round(x), round(z), zone]

    for item in osmium.FileProcessor(str(pbf)).with_locations():
        tags = item.tags
        if item.is_node():
            if tags.get('addr:housenumber') and item.location.valid():
                x, z = xy(item.location.lon, item.location.lat)
                if inside(x, z):
                    record_address(tags, x, z)
            continue
        if item.is_relation():
            restriction = tags.get('restriction:motorcar') or tags.get('restriction:motor_vehicle') or tags.get('restriction')
            if tags.get('type') != 'restriction' or not restriction or tags.get('except') and any(
                key in tags['except'] for key in ('motorcar', 'motor_vehicle', 'vehicle')
            ):
                continue
            members = [(member.role, member.type, member.ref) for member in item.members]
            by_role = {role: (kind, ref) for role, kind, ref in members}
            if len(members) == 3 and by_role.get('via', ('',))[0] == 'n' and all(
                by_role.get(role, ('',))[0] == 'w' for role in ('from', 'to')
            ) and restriction.startswith(('no_', 'only_')):
                restrictions.append([by_role['via'][1], by_role['from'][1], by_role['to'][1], restriction.startswith('only_')])
            continue
        highway = tags.get('highway')
        access = tags.get('motorcar') or tags.get('motor_vehicle') or tags.get('vehicle') or tags.get('access')
        road = (highway in WEIGHT and access not in DENIED and tags.get('area') != 'yes' and
                tags.get('tunnel') in (None, 'no') and not tags.get('ford'))
        label = road_name(tags) if road or highway in WALKWAYS else ''
        if not road and not label and not tags.get('addr:housenumber'):
            continue
        refs = [(node.ref, *xy(node.lon, node.lat)) for node in item.nodes if node.location.valid()]
        if len(refs) < 2 or not any(inside(x, z) for _, x, z in refs):
            continue
        if tags.get('addr:housenumber'):
            points = refs[:-1] if item.is_closed() else refs
            record_address(tags, sum(x for _, x, _ in points) / len(points), sum(z for _, _, z in points) / len(points))
        if label:
            _, x, z = refs[len(refs) // 2]
            if area.covers(Point(x, z)):
                street_locations[(label, round(x / 1800), round(z / 1800))].append((round(x), round(z)))
        if not road or not area.intersects(LineString([(x, z) for _, x, z in refs])):
            continue

        if label not in names:
            names[label] = len(labels)
            labels.append(label)
        one_way = tags.get('oneway')
        direction = -1 if one_way == '-1' else int(one_way in {'yes', 'true', '1'} or one_way is None and (
            highway == 'motorway' or tags.get('junction') in {'roundabout', 'circular'}
        ))
        path = []
        for ref, x, z in refs:
            if ref not in node_ids:
                node_ids[ref] = len(nodes)
                nodes.append([round(x, 1), round(z, 1)])
            if not path or path[-1] != node_ids[ref]:
                path.append(node_ids[ref])
        if len(path) < 2:
            continue
        way_ids[item.id] = len(ways)
        ways.append([names[label], direction, WEIGHT[highway], path])

    turns = [[node_ids[node], way_ids[before], way_ids[after], int(only)]
             for node, before, after, only in restrictions if node in node_ids and before in way_ids and after in way_ids]
    streets = [[label, *points[len(points) // 2]] for (label, _, _), points in street_locations.items()]
    return {'names': labels, 'nodes': nodes, 'ways': ways, 'turns': turns}, {'addresses': list(addresses.values()), 'streets': streets}
