"""Conservative OSM height estimates for apartment buildings with local support."""

import re
from bisect import bisect_right
from collections import Counter, defaultdict
from statistics import median


PROTECTED_TAGS = {
    'building:part', 'building:height', 'building:min_height', 'building:min_level',
    'min_height', 'est_height', 'roof:height', 'roof:levels', 'historic', 'heritage',
    'wikipedia', 'wikidata',
}


def apartment_sample(tags, area, ring, core_bounds):
    if tags.get('building') != 'apartments' or not 75 <= area < 1600:
        return None
    if any(key in tags for key in PROTECTED_TAGS) or tags.get('roof:shape') not in (None, 'flat'):
        return None
    west, east, north, south = core_bounds
    x, z = zip(*ring)
    if min(x) < 2 * (east + 165) and max(x) > 2 * (west - 165) and \
            min(z) < 2 * (south + 165) and max(z) > 2 * (north - 165):
        return None

    band = bisect_right((105, 210, 460, 900), area)
    if 'height' in tags:
        match = re.fullmatch(r'\s*(\d+(?:\.\d+)?)\s*m?\s*', tags['height'])
        if match and 3 <= (height := float(match[1])) <= 100:
            return band, height
    elif 'building:levels' in tags:
        levels = tags['building:levels'].strip()
        if re.fullmatch(r'\d{1,2}', levels) and 1 <= (count := int(levels)) <= 32:
            return band, 3 * count + .9
    else:
        return band, None
    return None


def fit_apartment_heights(references):
    bands = defaultdict(list)
    by_tile = Counter()
    for owner, band, height in references:
        bands[band].append((owner, height))
        by_tile[owner] += 1
    priors = {
        band: median(height for _, height in samples)
        for band, samples in bands.items()
        if len(samples) >= 30 and len({owner for owner, _ in samples}) >= 5
    }
    return priors, by_tile


def estimate_apartment_height(model, owner, band, fallback):
    priors, by_tile = model
    if band not in priors:
        return fallback
    i, j = owner
    nearby = [by_tile[x, z] for x in range(i - 1, i + 2) for z in range(j - 1, j + 2)]
    if sum(nearby) < 30 or sum(n >= 5 for n in nearby) < 2:
        return fallback
    return round(max(fallback - 6, min(fallback + 18, priors[band])), 1)
