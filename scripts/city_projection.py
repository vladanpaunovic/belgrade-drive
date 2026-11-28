"""Local metres east and south of the Belgrade Drive origin."""

LON, LAT, EAST, NORTH = 20.458, 44.8175, 78830, 111130


def xy(lon, lat):
    return (lon - LON) * EAST, (LAT - lat) * NORTH


def lonlat(x, z):
    return LON + x / EAST, LAT - z / NORTH
