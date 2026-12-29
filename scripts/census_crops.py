#!/usr/bin/env python3
"""Which irrigated crops do small farms grow? Counts farm units from the 2021 agricultural census.

    census_crops.py FOLDER

FOLDER holds the INE microdata of the VIII Censo Agropecuario y Forestal (year 2020/21), tables
Seccion_1 and Seccion_9_* of "Actividad silvoagropecuaria" as .csv, from
ine.gob.cl, Censo Agropecuario, "Bases de datos". The files are not committed.

A unit counts for a crop when it irrigates any area of it. Small means 12 ha or less irrigated in
all: INDAP's limit is 12 ha of "basic irrigation", which the census does not give, so this is a
stand-in. Orchard rows add trees in formation and in production; elsewhere the two irrigated-area
columns are two views of one area. Greenhouse vegetables are left out: the card is for open air."""

import collections
import csv
import sys

# table: (species code column, irrigated area columns, irrigation method columns)
TABLES = {
    "Cereales": ("SS64", ["SS65", "SS68"], ["SS67"]),
    "Leguminosas_Tuberculos": ("SS69", ["SS70", "SS73"], ["SS72"]),
    "Industriales": ("SS74", ["SS75", "SS78"], ["SS77"]),
    "Frutales": ("SS92", ["SS95", "SS99"], ["SS94", "SS98"]),
    "Hortalizas": ("SS79", ["SS84"], ["SS83"]),
    "Vinas": ("SS101", ["SS102", "SS105"], ["SS104"]),
    "Forrajeras": ("SS138", ["SS139", "SS142"], ["SS141"]),
    "Praderas": (None, ["SS147", "SS150"], ["SS149"]),
}
SMALL_HA = 12
GRAVITY = {"TENDIDO", "SURCO", "OTRO TRADICIONAL"}
DRIP = {"GOTEO O CINTA", "MICROASPERSIÓN O MICROJET"}

# Crops of the page today, by the start of the census name. "BERRIES" is not split in the data.
ON_PAGE = ("PAPA", "ALFALFA", "TOMATE", "PALTO", "CEREZO", "NOGAL", "LIMONERO", "OLIVO", "DURAZNERO",
           "NECTARINO", "MANZANA", "UVA DE MESA", "TINTAS", "BLANCAS", "PISQUERAS", "ALMENDRO", "KIWI",
           "CIRUELO", "DAMASCO", "PERA", "NARANJO", "MANDARINA", "CLEMENTINA")

GROUPS = {
    "maize and sweet corn": ("MAÍZ", "CHOCLO"),
    "beans": ("POROTO",),
    "pasture and clover": ("PRADERAS", "TRÉBOL"),
    "onion": ("CEBOLLA", "CEBOLLÍN"),
    "lettuce": ("LECHUGA",),
    "squash and zucchini": ("ZAPALLO",),
    "chard and spinach": ("ACELGA", "ESPINACA"),
    "peas and broad beans": ("ARVEJA", "HABA"),
    "oats": ("AVENA",),
    "wheat": ("TRIGO",),
    "peppers": ("AJÍ", "PIMIENTO"),
    "cabbage family": ("REPOLLO", "COLIFLOR", "BRÓCOLI"),
}


def reviewed(row):
    """Copiapó to Curicó, where the card has been reviewed."""
    return int(row["CUT_REGION"]) in (3, 4, 5, 13, 6) or row["CUT_COMUNA"].startswith("73")


def number(text):
    try:
        value = float(text.replace(",", "."))
    except ValueError:
        return 0.0
    return value if value > 0 else 0.0


def read(path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        yield from csv.DictReader(f, delimiter=";")


def main(folder):
    area = collections.defaultdict(float)
    rows = []  # (unit, census name, in the reviewed zone, methods)
    for table, (code, areas, methods) in TABLES.items():
        for row in read(f"{folder}/Seccion_9_{table}.csv"):
            parts = [number(row[c]) for c in areas]
            ha = sum(parts) if table == "Frutales" else max(parts)
            if ha <= 0:
                continue
            name = row[f"{code}_Glo"].strip() if code else "PRADERAS"
            used = {row.get(f"{c}_Glo", "").strip() for c in methods}
            used -= {"", "<LINE_BREAK>", "SIN RIEGO", "NO RESPONDE"}
            rows.append((row["GUID"], name, reviewed(row), used))
            area[row["GUID"]] += ha
    small = {unit for unit, ha in area.items() if ha <= SMALL_HA}
    rows = [r for r in rows if r[0] in small]
    total = {r["GUID"]: number(r["SUP_UPA"]) for r in read(f"{folder}/Seccion_1.csv") if "SUP_UPA" in r}
    listed = {unit for unit, name, _, _ in rows if name.startswith(ON_PAGE)}
    print(f"irrigating units {len(area)}, small {len(small)}, "
          f"small with no crop of the page {len(small - listed)}")
    print("group;small;reviewed zone;total area <=12 ha;not reached today;% gravity;% drip or micro")
    table = []
    for group, names in GROUPS.items():
        mine = [r for r in rows if r[1].startswith(names)]
        units = {r[0] for r in mine}
        used = collections.defaultdict(set)
        for unit, _, _, methods in mine:
            used[unit] |= methods
        known = [u for u in used.values() if u]
        share = lambda kinds: round(100 * sum(bool(u & kinds) for u in known) / len(known))
        table.append((len(units), group, len({r[0] for r in mine if r[2]}),
                      sum(total.get(u, 1e9) <= SMALL_HA for u in units), len(units - listed),
                      share(GRAVITY), share(DRIP)))
    for count, group, *rest in sorted(table, reverse=True):
        print(";".join(map(str, (group, count, *rest))))


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
