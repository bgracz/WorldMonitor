"""Aggregate UCDP GED 26.1 by reporting country and year (CC BY 4.0)."""
import argparse
import csv
import io
import json
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("archive", type=Path)
parser.add_argument("reference", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()
countries = json.loads((args.reference / "countries.json").read_text())
iso = {c["name"].casefold(): c["code"] for c in countries}
iso.update({"congo": "CG", "drc": "CD", "dr congo": "CD", "congo, drc": "CD", "congo, democratic republic of": "CD",
            "democratic republic of congo": "CD", "democratic republic of the congo": "CD",
            "dr congo (zaire)": "CD", "kingdom of eswatini (swaziland)": "SZ", "cambodia (kampuchea)": "KH",
            "ivory coast": "CI", "cote d'ivoire": "CI", "myanmar (burma)": "MM", "burma": "MM",
            "yugoslavia": "RS", "turkey": "TR", "türkiye": "TR", "russia (soviet union)": "RU",
            "syria": "SY", "united states of america": "US", "united states": "US",
            "palestine": "PS", "palestine (west bank)": "PS", "israel/palestine": "PS",
            "north macedonia": "MK", "bosnia-herzegovina": "BA", "macedonia, fyr": "MK",
            "central african republic": "CF", "congo (brazzaville)": "CG", "congo (kinshasa)": "CD",
            "eswatini": "SZ", "swaziland": "SZ", "yemen (north yemen)": "YE", "republic of yemen": "YE"})
records = defaultdict(lambda: defaultdict(lambda: [0, Counter()]))
missing = Counter()
with zipfile.ZipFile(args.archive) as source, source.open("GEDEvent_v26_1.csv") as data:
    for row in csv.DictReader(io.TextIOWrapper(data, "utf-8-sig")):
        year = int(row["year"])
        if not 2023 <= year <= 2025:
            continue
        country = iso.get(row["country"].casefold())
        if not country:
            missing[row["country"]] += 1
            continue
        agg = records[country][year]
        agg[0] += 1
        agg[1][row["conflict_name"]] += 1
report = {code: [{"year": year, "n": total, **({"label": names.most_common(1)[0][0]} if year == 2025 else {})}
                 for year, (total, names) in sorted(series.items())] for code, series in records.items()}
data = {"year": 2025, "release": "26.1", "source": "https://ucdp.uu.se/downloads/#ged_global",
        "citation": "Uppsala Conflict Data Program (2026), Georeferenced Event Dataset 26.1. CC BY 4.0.",
        "country": report}
args.output.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
print(len(report), "country aggregates; unresolved:", dict(missing))
