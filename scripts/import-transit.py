"""Import central stop timetables and the citywide route index from Belgrade's GTFS ZIP."""
import csv
import gzip
import io
import json
import sys
import urllib.request
import zipfile
from collections import defaultdict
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


def build(archive):
    feed = next(records(archive, "feed_info"))
    routes = {row["route_id"]: [row["route_short_name"], int(row["route_type"])]
              for row in records(archive, "routes") if row["route_type"] in ("0", "3", "11")}
    trips = {row["trip_id"]: row for row in records(archive, "trips") if row["route_id"] in routes}

    west, east, north, south = BOUNDS
    stops = {}
    for row in records(archive, "stops"):
        x = round((float(row["stop_lon"]) - 20.458) * 78830, 1)
        z = round((44.8175 - float(row["stop_lat"])) * 111130, 1)
        if west - 32 <= x <= east + 32 and north - 32 <= z <= south + 32:
            stops[row["stop_id"]] = (row["stop_name"], x, z, defaultdict(set))

    for row in records(archive, "stop_times"):
        stop = stops.get(row["stop_id"])
        trip = trips.get(row["trip_id"])
        if stop and trip and row["departure_time"]:
            line = routes[trip["route_id"]][0]
            stop[3][trip["service_id"], line].add(seconds(row["departure_time"]))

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
                  for name, x, z, departures in stops.values() if departures],
    }
    lookup = {
        "routes": routes,
        "trips": {key: [row["route_id"], row["trip_headsign"]] for key, row in trips.items()},
    }
    return timetable, lookup


def packed(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    with read_archive() as archive:
        timetable, lookup = build(archive)
    output = ROOT / "public/data/transit.json"
    output.write_text(packed(timetable) + "\n", encoding="utf-8")
    index = ROOT / "server/data/transit-index.json.gz"
    index.parent.mkdir(parents=True, exist_ok=True)
    index.write_bytes(gzip.compress(packed(lookup).encode(), mtime=0))
    print(f'{len(timetable["stops"])} stops and {len(lookup["routes"])} citywide routes imported')
