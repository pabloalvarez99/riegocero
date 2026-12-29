#!/usr/bin/env python3
"""Writes web/public/data/soil/: the soil texture class of CLSoilMaps at 30 to 60 cm, where
roots drink, cut to the irrigated valleys from Copiapó to Curicó. The page only proposes from
it; the farmer confirms by hand.

Usage: make_soil.py DIR, where DIR holds Tex_Class.30-60cm.tif, from Textural_Classes.zip of
https://doi.org/10.5281/zenodo.7464210 (CC BY 4.0).

A tile is 200 by 200 bytes, north row first, each cell the commonest class of 3 by 3 source
pixels (about 300 m); 0 is no data. Its name is row_column counted in 0.6 degree steps from
the equator southwards and from Greenwich westwards.
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image

# Longitude and latitude of the source's north-west corner, and its pixel in degrees.
WEST, NORTH, PIXEL = -75.995306662, -17.317874680, 0.001
BOX = dict(south=-35.4, north=-27.0, west=-72.0, east=-69.6)
CELL, SIDE, FACTOR = 0.003, 200, 3
TILE = CELL * SIDE
OUT = Path(__file__).resolve().parent.parent / "web/public/data/soil"


def main():
    Image.MAX_IMAGE_PIXELS = None
    image = Image.open(Path(sys.argv[1]) / "Tex_Class.30-60cm.tif")
    source = np.asarray(image)
    source = np.where(np.isfinite(source), source, 0).astype(np.uint8)
    rows = range(int(-BOX["north"] / TILE), int(-BOX["south"] / TILE) + 1)
    columns = range(int(-BOX["east"] / TILE), int(-BOX["west"] / TILE) + 1)
    OUT.mkdir(parents=True, exist_ok=True)
    written = 0
    for row in rows:
        for column in columns:
            # Cell centres of the tile, then the 3 by 3 source pixels around each.
            lat = -row * TILE - (np.arange(SIDE) + 0.5) * CELL
            lon = -(column + 1) * TILE + (np.arange(SIDE) + 0.5) * CELL
            y = np.floor((NORTH - lat) / PIXEL).astype(int)
            x = np.floor((lon - WEST) / PIXEL).astype(int)
            steps = np.arange(FACTOR) - FACTOR // 2
            yy = np.clip((y[:, None] + steps).ravel(), 0, source.shape[0] - 1)
            xx = np.clip((x[:, None] + steps).ravel(), 0, source.shape[1] - 1)
            fine = source[np.ix_(yy, xx)].reshape(SIDE, FACTOR, SIDE, FACTOR)
            counts = np.stack([(fine == c).sum(axis=(1, 3)) for c in range(1, 12)])
            tile = np.where(counts.max(axis=0) > 0, counts.argmax(axis=0) + 1, 0)
            if tile.any():
                (OUT / f"{row}_{column}.bin").write_bytes(tile.astype(np.uint8).tobytes())
                written += 1
    print(written, "tiles,", sum(p.stat().st_size for p in OUT.iterdir()), "bytes")


if __name__ == "__main__":
    main()
