#!/usr/bin/env python3
"""Writes web/public/data/comunas.json: the 346 comunas of Chile with the position of their
seat, from GeoNames (CC BY 4.0).

Usage: make_comunas.py DIR, where DIR holds CL.txt and admin1CodesASCII.txt from
https://download.geonames.org/export/dump/ (CL.zip unpacked).
"""
import json
import sys
from pathlib import Path

SEATS = ["PPLC", "PPLA", "PPLA2", "PPLA3"]
# GeoNames names the regions half in English.
REGIONS = {
    "Arica y Parinacota Region": "Arica y Parinacota",
    "Coquimbo Region": "Coquimbo",
    "Valparaiso": "Valparaíso",
    "Santiago Metropolitan": "Metropolitana",
    "O'Higgins Region": "O'Higgins",
    "Maule Region": "Maule",
    "Biobio": "Biobío",
    "Araucania": "La Araucanía",
    "Los Ríos Region": "Los Ríos",
    "Los Lagos Region": "Los Lagos",
    "Region of Magallanes": "Magallanes",
}


def height(*places):
    """The first known height: -9999 marks a place the terrain model has no value for."""
    for r in places:
        value = int(r[15] or r[16])
        if value > -100:
            return value
    raise ValueError(places[0][1])


def main(folder):
    rows = [line.rstrip("\n").split("\t") for line in (folder / "CL.txt").open(encoding="utf-8")]
    regions = {}
    for line in (folder / "admin1CodesASCII.txt").open(encoding="utf-8"):
        code, name = line.split("\t")[:2]
        if code.startswith("CL."):
            regions[code[3:]] = name
    places = {}
    for r in rows:
        if r[6] == "P":
            places.setdefault((r[10], r[11], r[12]), []).append(r)
    out = []
    # The Antarctic comuna is left out: nobody waters there.
    for c in (r for r in rows if r[7] == "ADM3" and float(r[4]) > -60):
        inside = places.get((c[10], c[11], c[12]), [])
        # The administrative seat, else the most populous place, else the comuna's own point.
        best = max(inside, key=lambda r: (r[7] in SEATS, int(r[14] or 0)), default=c)
        name = c[1].removeprefix("Comuna de ").removeprefix("Comuna ")
        region = regions[c[10]]
        out.append([name, REGIONS.get(region, region), round(float(best[4]), 3), round(float(best[5]), 3),
                    height(best, c)])
    # Regions from north to south, comunas by name.
    middle = {g: sum(x[2] for x in out if x[1] == g) / sum(x[1] == g for x in out) for g in {x[1] for x in out}}
    out.sort(key=lambda x: (-middle[x[1]], x[0]))
    assert len(out) >= 340, len(out)
    path = Path(__file__).resolve().parent.parent / "web/public/data/comunas.json"
    path.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(len(out), "comunas,", path.stat().st_size, "bytes")


main(Path(sys.argv[1]))
