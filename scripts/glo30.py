"""Read Copernicus GLO-30 tiles (tiled GeoTIFF, deflate, floating point predictor).

Only what these tiles use. It will be replaced by the `terreno` crate."""

import struct
import zlib

import numpy as np


class Tile:
    def __init__(self, path):
        self.data = path.read_bytes()
        assert self.data[:4] == b"II*\0", "not a little-endian TIFF"
        offset = struct.unpack_from("<I", self.data, 4)[0]
        tags = {}
        for i in range(struct.unpack_from("<H", self.data, offset)[0]):
            tag, kind, count, value = struct.unpack_from("<HHII", self.data, offset + 2 + 12 * i)
            size = {3: 2, 4: 4, 12: 8, 16: 8}.get(kind)
            if size is None:
                continue
            at = value if count * size > 4 else offset + 10 + 12 * i
            code = {3: "H", 4: "I", 12: "d", 16: "Q"}[kind]
            tags[tag] = struct.unpack_from(f"<{count}{code}", self.data, at)
        keys = tags[34735]
        assert any(keys[i] == 1025 and keys[i + 3] == 2 for i in range(4, len(keys), 4)), "not pixel-is-point"
        assert (tags[259][0], tags[317][0], tags[339][0], tags[258][0]) == (8, 3, 3, 32)
        width, height = tags[256][0], tags[257][0]
        tw, th = tags[322][0], tags[323][0]
        self.dx, self.dy = tags[33550][0], tags[33550][1]
        self.west, self.north = tags[33922][3], tags[33922][4]
        across = (width + tw - 1) // tw
        self.values = np.zeros((height, width), dtype=np.float32)
        for i, (at, size) in enumerate(zip(tags[324], tags[325])):
            raw = np.frombuffer(zlib.decompress(self.data[at : at + size]), dtype=np.uint8)
            rows = np.cumsum(raw.reshape(th, tw * 4), axis=1, dtype=np.uint8)
            planes = rows.reshape(th, 4, tw).transpose(0, 2, 1)
            tile = np.ascontiguousarray(planes).view(">f4").reshape(th, tw)
            row, col = divmod(i, across)
            y, x = row * th, col * tw
            self.values[y : y + th, x : x + tw] = tile[: height - y, : width - x]

    def sample(self, lat, lon):
        """Bilinear height at arrays of points inside the tile. The tiles are
        "pixel is point": value (0, 0) is the height at (north, west)."""
        r = (self.north - lat) / self.dy
        c = (lon - self.west) / self.dx
        height, width = self.values.shape
        assert r.min() > -0.5 and c.min() > -0.5 and r.max() < height - 0.5 and c.max() < width - 0.5
        r, c = np.clip(r, 0, height - 1.000001), np.clip(c, 0, width - 1.000001)
        r0, c0 = r.astype(int), c.astype(int)
        fr, fc = r - r0, c - c0
        v = self.values
        top = v[r0, c0] * (1 - fc) + v[r0, c0 + 1] * fc
        bottom = v[r0 + 1, c0] * (1 - fc) + v[r0 + 1, c0 + 1] * fc
        return top * (1 - fr) + bottom * fr
