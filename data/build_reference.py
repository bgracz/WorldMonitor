"""Build the bounded reference bundle from public-domain and attributed datasets."""
import csv
import json
import os
import subprocess
from collections import defaultdict
from pathlib import Path

cache = Path(os.environ.get("REFERENCE_INPUT", "/tmp/globalpulse-reference"))
cache.mkdir(parents=True, exist_ok=True)
output = Path("reference")
output.mkdir(exist_ok=True)
earth = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_"
providers = {
    "natural-earth": ["Natural Earth", "https://www.naturalearthdata.com/", "Domena publiczna"],
    "ourairports": ["OurAirports", "https://ourairports.com/data/", "Domena publiczna"],
    "wri": ["WRI Global Power Plant Database · v1.3", "https://github.com/wri/global-power-plant-database", "CC BY 4.0"],
    "world-countries": ["World Countries · mledoze", "https://github.com/mledoze/countries", "ODbL 1.0"]
}
def download(name, url):
    target = cache / name
    if not target.exists():
        temp = target.with_suffix(target.suffix + ".tmp")
        subprocess.run(["curl", "-fsSL", "--max-time", "75", url, "-o", str(temp)], check=True)
        temp.replace(target)
    return target

def dump(name, data):
    (output / name).write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))

def geo(name):
    return json.loads(download(name + ".geojson", earth + name + ".geojson").read_bytes())["features"]

def rounded(x):
    return [rounded(item) for item in x] if isinstance(x, list) else round(x, 4)

def feature(shape, name, country="", detail="", rank=3):
    return {"type":"Feature","geometry":{"type":shape["type"],"coordinates":rounded(shape["coordinates"])},
            "properties":{"name":name,"country":country,"detail":detail,"rank":rank}}

def point(lat, lon):
    return {"type":"Point", "coordinates":[float(lon),float(lat)]}

layers = {}
def layer(key, title, group, source, features, color, zoom=1):
    if not features:
        return
    dump(key + ".json", features)
    layers[key] = {"id":key,"title":title,"group":group,"source":source,"count":len(features),"color":color,"zoom":zoom}

world = {}
for item in geo("110m_admin_0_countries"):
    props = item["properties"]
    iso = next((p for p in (props.get("ISO_A2_EH"),props.get("ISO_A2"),props.get("WB_A2")) if p and p != "-99"),"")
    world[props["ADM0_A3"]] = feature(item["geometry"],props.get("NAME_PL") or props["NAME"],iso)
dump("world.json", {"type":"FeatureCollection","features":list(world.values())})

countries = []
countries_url = "https://raw.githubusercontent.com/mledoze/countries/master/countries.json"
for row in json.loads(download("countries.json",countries_url).read_bytes()):
    countries.append({"code":row["cca2"],"code3":row["cca3"],"name":row["name"]["common"],"capital":row["capital"],
                      "region":row["region"],"subregion":row["subregion"],"currencies":list(row["currencies"]),
                      "area":row["area"],"center":row["latlng"],"languages":list(row["languages"].values())})
dump("countries.json", countries)
iso3 = {c["code3"]:c["code"] for c in countries}

cities = []
capitals = []
for item in geo("50m_populated_places_simple"):
    p = item["properties"]
    data = feature(item["geometry"],p["name"],p["iso_a2"],"~" + str(p["pop_max"]) + " mieszk. · Natural Earth",p["scalerank"])
    (capitals if p["adm0cap"] else cities).append(data)
layer("capitals","Stolice","geography","natural-earth",capitals,"#b8e3fc")
layer("cities","Duże miasta","geography","natural-earth",cities,"#aabde3",3)

specs = [
    ("ports","Porty handlowe","transport","10m_ports",lambda p: True,"#55b7e7",2),
    ("straits","Cieśniny i kanały","transport","10m_geography_marine_polys",lambda p: p["featurecla"] in ("strait","channel","narrows") or any(t in (p["name"] or "").lower() for t in ("suez","panama","hormuz","malacca","mandab","bosphor","gibraltar")),"#54dabc",2),
    ("seas","Morza i zatoki","geography","50m_geography_marine_polys",lambda p: True,"#467997",2),
    ("rails","Główne linie kolejowe","transport","10m_railroads",lambda p: p["scalerank"]<=4,"#bf9ce8",5),
    ("roads","Główne korytarze drogowe","transport","10m_roads",lambda p: p.get("min_zoom",10)<=4,"#c4a982",5),
    ("rivers","Rzeki","climate","10m_rivers_lake_centerlines",lambda p: p["scalerank"]<=5,"#5ab6e1",3),
    ("lakes","Jeziora","climate","50m_lakes",lambda p: True,"#638ed7",3),
    ("glaciers","Lodowce","climate","50m_glaciated_areas",lambda p: True,"#b8e4ed",3),
    ("regions","Regiony fizycznogeograficzne","geography","50m_geography_regions_points",lambda p: True,"#edccad",2),
    ("urban","Obszary zurbanizowane","geography","10m_urban_areas",lambda p:p["area_sqkm"]>=100,"#d4ad76",5),
    ("disputed","Spory graniczne · granice referencyjne","geo","50m_admin_0_boundary_lines_land",lambda p:"disput" in p["FEATURECLA"].lower() or "control" in p["FEATURECLA"].lower(),"#e4abbb",3),
]
for key,title,group,name,keep,color,zoom in specs:
    selected = []
    for item in geo(name):
        p = item["properties"]
        if item.get("geometry") and keep(p):
            selected.append(feature(item["geometry"],p.get("name_pl") or p.get("name") or p.get("NAME") or title,
                                    iso3.get(p.get("sov_a3"),""),p.get("featurecla") or p.get("FEATURECLA") or "",p.get("scalerank",3)))
    layer(key,title,group,"natural-earth",selected,color,zoom)

airport_path = download("airports.csv","https://raw.githubusercontent.com/davidmegginson/ourairports-data/main/airports.csv")
with airport_path.open() as file:
    airports = defaultdict(list)
    for row in csv.DictReader(file):
        if row["type"] not in ("large_airport","medium_airport") or row["scheduled_service"]!="yes":
            continue
        category = "airports" if row["type"]=="large_airport" else "regional"
        airports[category].append(feature(point(row["latitude_deg"],row["longitude_deg"]),row["name"],row["iso_country"],
                                         " · ".join(filter(None,[row["iata_code"],row["municipality"]])),1 if category=="airports" else 4))
layer("airports","Duże lotniska cywilne","transport","ourairports",airports["airports"],"#7dd6ff")
layer("regional","Lotniska regionalne","transport","ourairports",airports["regional"],"#91bcee",3)

power_path = download("power.csv","https://raw.githubusercontent.com/wri/global-power-plant-database/master/output_database/global_power_plant_database.csv")
fuels = {"Nuclear":("Atom","#f8b4ed"),"Hydro":("Hydroenergia","#78bff7"),"Wind":("Wiatr","#9ce5df"),
         "Solar":("Energia słoneczna","#f7df83"),"Gas":("Elektrownie gazowe","#d6abfe"),"Coal":("Węgiel","#d9a080"),
         "Oil":("Elektrownie olejowe","#d3b798"),"Biomass":("Biomasa","#aee6a3"),"Geothermal":("Geotermia","#faac6e"),
         "Waste":("Energia z odpadów","#b2c2d0")}
with power_path.open() as file:
    power = defaultdict(list)
    for row in csv.DictReader(file):
        fuel=row["primary_fuel"]
        if fuel not in fuels or not row["latitude"] or not row["longitude"]: continue
        capacity=float(row["capacity_mw"] or "0")
        power[fuel].append(feature(point(row["latitude"],row["longitude"]),row["name"],iso3.get(row["country"],""),
                                   f"{capacity:g} MW · {row['year_of_capacity_data'] or 'rok niepodany'}",1 if capacity>500 else 4 if capacity>50 else 5))
for fuel,(title,color) in fuels.items():
    layer(fuel.lower(),title,"energy","wri",power[fuel],color,2 if fuel=="Nuclear" else 3)

dump("catalog.json",{"providers":providers,"layers":list(layers.values())})
print(f"{len(layers)} layers, {sum(x['count'] for x in layers.values())} objects, {len(countries)} country profiles")
