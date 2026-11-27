"""Import Belgrade's stop timetables, scheduled vehicle routes and realtime lookup."""
import csv
import gzip
import io
import json
import sys
import urllib.request
import zipfile
from collections import defaultdict
from math import hypot
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATALOG = "https://data.gov.rs/api/1/datasets/gradski-javni-prevoz-u-beogradu-gtfs/"
BOUNDS = json.loads((ROOT / "public/data/stari-grad.json").read_text())["bounds"]


def read_archive():
    if len(sys.argv) > 1:
        return zipfile.ZipFile(sys.argv[1])
    with urllib.request.urlopen(CATALOG, timeout=20) as response:
        resources = json.load(response)["resources"]
    resource = max((item for item in resources if item["format"].lower() == "zip"),
                   key=lambda item: item["last_modified"])
    with urllib.request.urlopen(resource["url"], timeout=60) as response:
        return zipfile.ZipFile(io.BytesIO(response.read()))


def records(archive, table):
    with archive.open(table + ".txt") as entry:
        yield from csv.DictReader(io.TextIOWrapper(entry, encoding="utf-8-sig"))


def seconds(clock):
    hours, minutes, seconds = map(int, clock.split(":"))
    return hours * 3600 + minutes * 60 + seconds


def city_point(lat, lon):
    return (round((float(lon) - 20.458) * 78830, 1), round((44.8175 - float(lat)) * 111130, 1))


def simplify_shape(points):
    """Drop redundant shape points within half a metre of the retained segments."""
    if len(points) < 3:
        return points
    keep = {0, len(points) - 1}
    pending = [(0, len(points) - 1)]
    while pending:
        first, last = pending.pop()
        x, z = points[first]
        dx, dz = points[last][0] - x, points[last][1] - z
        span = dx * dx + dz * dz
        furthest = (0.25, None)
        for i in range(first + 1, last):
            px, pz = points[i][0] - x, points[i][1] - z
            t = min(1, max(0, (px * dx + pz * dz) / span)) if span else 0
            error = (px - dx * t) ** 2 + (pz - dz * t) ** 2
            if error > furthest[0]:
                furthest = (error, i)
        split = furthest[1]
        if split is not None:
            keep.add(split)
            pending.extend(((first, split), (split, last)))
    return [points[i] for i in sorted(keep)]


def shape_path(points):
    path = []
    distance = 0
    for x, z in points:
        if path:
            step = hypot(x - path[-1][0], z - path[-1][1])
            if not step:
                continue
            distance += step
        path.append((x, z, distance))
    return path


def locate_stops(path, stops):
    """Project stops onto the shape in trip order, including shapes that loop."""
    positions = []
    previous = 0
    previous_stop = path[0][:2]
    for stop_x, stop_z in stops:
        nearest = (float("inf"), previous)
        direct = hypot(stop_x - previous_stop[0], stop_z - previous_stop[1])
        for (x, z, start), (end_x, end_z, end) in zip(path, path[1:]):
            if end < previous:
                continue
            dx, dz = end_x - x, end_z - z
            t = ((stop_x - x) * dx + (stop_z - z) * dz) / (dx * dx + dz * dz)
            t = min(1, max(0, (previous - start) / (end - start), t))
            distance = start + (end - start) * t
            error = hypot(stop_x - x - dx * t, stop_z - z - dz * t)
            # Prefer the nearby pass when an out-and-back shape revisits the stop.
            detour = max(0, distance - previous - 2 * direct - 50)
            nearest = min(nearest, (error + detour / 500, distance))
        previous = nearest[1]
        previous_stop = (stop_x, stop_z)
        positions.append(round(previous, 1))
    return positions


def scheduled_fleet(archive, routes, trips, stops, calls):
    raw_shapes = defaultdict(list)
    for row in records(archive, "shapes"):
        point = city_point(row["shape_pt_lat"], row["shape_pt_lon"])
        raw_shapes[row["shape_id"]].append((int(row["shape_pt_sequence"]), point))
    paths = {key: shape_path(simplify_shape([point for _, point in sorted(points)]))
             for key, points in raw_shapes.items()}
    shapes = []
    shape_indices = {}
    stop_positions = {}
    routes_and_stops = []
    route_indices = {}
    patterns = defaultdict(set)

    for trip_id, times in calls.items():
        trip = trips[trip_id]
        shape_id = trip["shape_id"]
        path = paths.get(shape_id, [])
        if len(times) < 2 or len(path) < 2:
            continue
        times.sort()
        stop_ids = tuple(stop for _, stop, _, _ in times)
        key = (shape_id, stop_ids)
        if key not in stop_positions:
            stop_positions[key] = locate_stops(path, [stops[stop][1:] for stop in stop_ids])
        positions = stop_positions[key]
        start, end = times[0][3], times[-1][2]
        if start >= end or positions[0] >= positions[-1]:
            continue
        if shape_id not in shape_indices:
            shape_indices[shape_id] = len(shapes)
            xs, zs, _ = zip(*path)
            shapes.append([[min(xs), max(xs), min(zs), max(zs)], [[x, z] for x, z, _ in path]])
        line, kind = routes[trip["route_id"]]
        route = (shape_indices[shape_id], line, kind, trip["trip_headsign"], tuple(positions))
        if route not in route_indices:
            route_indices[route] = len(routes_and_stops)
            routes_and_stops.append(route)
        timing = tuple((arrival - start, departure - start) if departure > arrival and i else max(0, arrival - start)
                       for i, (_, _, arrival, departure) in enumerate(times))
        patterns[route_indices[route], trip["service_id"], timing].add(start)
    return {"shapes": shapes, "routes": routes_and_stops,
            "patterns": [[*key, sorted(starts)] for key, starts in patterns.items()]}


def build(archive):
    feed = next(records(archive, "feed_info"))
    routes = {row["route_id"]: [row["route_short_name"], int(row["route_type"])]
              for row in records(archive, "routes") if row["route_type"] in ("0", "3", "11")}
    trips = {row["trip_id"]: row for row in records(archive, "trips") if row["route_id"] in routes}

    west, east, north, south = BOUNDS
    stops = {}
    central_stops = {}
    for row in records(archive, "stops"):
        x, z = city_point(row["stop_lat"], row["stop_lon"])
        stops[row["stop_id"]] = (row["stop_name"], x, z)
        if west - 32 <= x <= east + 32 and north - 32 <= z <= south + 32:
            central_stops[row["stop_id"]] = (row["stop_name"], x, z, defaultdict(set))

    calls = defaultdict(list)
    for row in records(archive, "stop_times"):
        stop_id = row["stop_id"]
        stop = central_stops.get(stop_id)
        trip = trips.get(row["trip_id"])
        if not trip or not row["departure_time"]:
            continue
        departure = seconds(row["departure_time"])
        if stop:
            line = routes[trip["route_id"]][0]
            stop[3][trip["service_id"], line].add(departure)
        if stop_id in stops and row["arrival_time"]:
            calls[row["trip_id"]].append((int(row["stop_sequence"]), stop_id, seconds(row["arrival_time"]), departure))

    days = "monday tuesday wednesday thursday friday saturday sunday".split()
    services = {row["service_id"]: {
        "start": row["start_date"], "end": row["end_date"], "days": [int(row[day]) for day in days],
    } for row in records(archive, "calendar")}
    exceptions = [[row["service_id"], row["date"], int(row["exception_type"])]
                  for row in records(archive, "calendar_dates")]
    timetable = {
        "version": feed["feed_version"],
        "start": feed["feed_start_date"],
        "end": feed["feed_end_date"],
        "services": services,
        "exceptions": exceptions,
        "stops": [[name, x, z, [[service, line, sorted(times)] for (service, line), times in departures.items()]]
                  for name, x, z, departures in central_stops.values() if departures],
    }
    lookup = {
        "routes": routes,
        "trips": {key: [row["route_id"], row["trip_headsign"]] for key, row in trips.items()},
    }
    return timetable, lookup, scheduled_fleet(archive, routes, trips, stops, calls)


def packed(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    with read_archive() as archive:
        timetable, lookup, fleet = build(archive)
    output = ROOT / "public/data/transit.json"
    output.write_text(packed(timetable) + "\n", encoding="utf-8")
    output.with_name("transit-fleet.json.gz").write_bytes(gzip.compress(packed(fleet).encode(), mtime=0))
    index = ROOT / "server/data/transit-index.json.gz"
    index.parent.mkdir(parents=True, exist_ok=True)
    index.write_bytes(gzip.compress(packed(lookup).encode(), mtime=0))
    print(f'{len(timetable["stops"])} stops, {len(lookup["routes"])} routes and {len(fleet["patterns"])} trip patterns imported')
