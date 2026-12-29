#!/usr/bin/env python3
"""Independent check of `satellite`: the same field, read and computed separately.

    python3 -I scripts/check_vigour.py <scene directory URL> <lon> <lat> <side in metres>

Its own TIFF tile reader (numpy) and its own UTM projection (Snyder's series)."""

import math
import struct
import sys
import urllib.request
import zlib

import numpy as np


def fetch(url, first, length):
    request = urllib.request.Request(url, headers={"Range": f"bytes={first}-{first + length - 1}",
                                                   "User-Agent": "riegocero-research"})
    with urllib.request.urlopen(request, timeout=120) as response:
        return response.read()


def window(url, west, south, east, north):
    head = fetch(url, 0, 65536)
    offset = struct.unpack_from("<I", head, 4)[0]
    tags = {}
    for i in range(struct.unpack_from("<H", head, offset)[0]):
        tag, kind, count, value = struct.unpack_from("<HHII", head, offset + 2 + 12 * i)
        if kind not in (3, 4, 12):
            continue
        code, size = {3: ("H", 2), 4: ("I", 4), 12: ("d", 8)}[kind]
        at = value if count * size > 4 else offset + 10 + 12 * i
        tags[tag] = struct.unpack_from(f"<{count}{code}", head, at)
    bits, predictor = tags[258][0], tags.get(317, (1,))[0]
    width, tw, th = tags[256][0], tags[322][0], tags[323][0]
    pixel, x0, y0 = tags[33550][0], tags[33922][3], tags[33922][4]
    c0, c1 = math.floor((west - x0) / pixel), math.ceil((east - x0) / pixel)
    r0, r1 = math.floor((y0 - north) / pixel), math.ceil((y0 - south) / pixel)
    out = np.zeros((r1 - r0, c1 - c0))
    across = (width + tw - 1) // tw
    dtype = np.uint16 if bits == 16 else np.uint8
    for ty in range(r0 // th, (r1 - 1) // th + 1):
        for tx in range(c0 // tw, (c1 - 1) // tw + 1):
            i = ty * across + tx
            raw = zlib.decompress(fetch(url, tags[324][i], tags[325][i]))
            tile = np.frombuffer(raw, dtype=dtype).reshape(th, tw)
            if predictor == 2:
                tile = np.cumsum(tile, axis=1, dtype=dtype)
            rows = slice(max(r0, ty * th), min(r1, (ty + 1) * th))
            cols = slice(max(c0, tx * tw), min(c1, (tx + 1) * tw))
            out[rows.start - r0:rows.stop - r0, cols.start - c0:cols.stop - c0] = tile[
                rows.start - ty * th:rows.stop - ty * th, cols.start - tx * tw:cols.stop - tx * tw]
    return out, x0 + c0 * pixel, y0 - r0 * pixel, pixel


def utm(lat, lon, zone, south):
    a, f, k0 = 6378137.0, 1 / 298.257223563, 0.9996
    e2 = f * (2 - f)
    ep2 = e2 / (1 - e2)
    phi, lam = math.radians(lat), math.radians(lon - (zone * 6 - 183))
    n = a / math.sqrt(1 - e2 * math.sin(phi) ** 2)
    t, c, big = math.tan(phi) ** 2, ep2 * math.cos(phi) ** 2, math.cos(phi) * lam
    m = a * ((1 - e2 / 4 - 3 * e2**2 / 64 - 5 * e2**3 / 256) * phi
             - (3 * e2 / 8 + 3 * e2**2 / 32 + 45 * e2**3 / 1024) * math.sin(2 * phi)
             + (15 * e2**2 / 256 + 45 * e2**3 / 1024) * math.sin(4 * phi)
             - (35 * e2**3 / 3072) * math.sin(6 * phi))
    x = k0 * n * (big + (1 - t + c) * big**3 / 6
                  + (5 - 18 * t + t**2 + 72 * c - 58 * ep2) * big**5 / 120) + 500000
    y = k0 * (m + n * math.tan(phi) * (big**2 / 2 + (5 - t + 9 * c + 4 * c**2) * big**4 / 24
              + (61 - 58 * t + t**2 + 600 * c - 330 * ep2) * big**6 / 720))
    return x, y + (10_000_000 if south else 0)


def main(url, lon, lat, side):
    lon, lat, side = float(lon), float(lat), float(side)
    dy = side / 2 / 111_320.0
    dx = dy / math.cos(math.radians(lat))
    corners = [utm(lat + sy * dy, lon + sx * dx, 19, True)
               for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    xs, ys = zip(*corners)
    box = (min(xs), min(ys), max(xs), max(ys))
    bands = {b: window(f"{url.rstrip('/')}/{b}.tif", *box) for b in ("B04", "B08", "SCL")}
    red, west, north, pixel = bands["B04"]
    values, pixels = [], 0
    for r in range(red.shape[0]):
        for c in range(red.shape[1]):
            x, y = west + (c + 0.5) * pixel, north - (r + 0.5) * pixel
            inside = False
            for (ax, ay), (bx, by) in zip(corners, corners[-1:] + corners[:-1]):
                if (ay > y) != (by > y) and x < ax + (y - ay) / (by - ay) * (bx - ax):
                    inside = not inside
            if not inside:
                continue
            pixels += 1
            scl, sw, sn, sp = bands["SCL"]
            if scl[int((sn - y) // sp), int((x - sw) // sp)] not in (4, 5, 7):
                continue
            nir, nw, nn, np_ = bands["B08"]
            a, b = red[r, c], nir[int((nn - y) // np_), int((x - nw) // np_)]
            if a > 0 and b > 0:
                a, b = max(a * 1e-4 - 0.1, 0), max(b * 1e-4 - 0.1, 0)
                if a + b > 0:
                    values.append((b - a) / (a + b))
    values.sort()
    ndvi = [values[int(math.floor((len(values) - 1) * q + 0.5))] for q in (0.1, 0.5, 0.9)] if values else None
    print(f"pixels {pixels}  clear {len(values) / max(pixels, 1):.3f}  ndvi {ndvi}")


if __name__ == "__main__":
    main(*sys.argv[1:5])
