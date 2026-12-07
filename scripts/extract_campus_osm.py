#!/usr/bin/env python3
"""
Extract a reusable campus map pack (buildings, drivable roads, pedestrian walkways)
from OpenStreetMap via the Overpass API.

Designed to be campus-agnostic: pass any college's bounding box to onboard a new campus.

Usage:
    python3 scripts/extract_campus_osm.py \
        --name vit-vellore \
        --bbox 12.9660,79.1510,12.9785,79.1680 \
        --out campuses/vit-vellore
"""

import argparse
import json
import math
import pathlib
import sys
import urllib.parse
import urllib.request

OVERPASS_URLS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]

DRIVABLE_HIGHWAYS = {
    "primary",
    "secondary",
    "tertiary",
    "unclassified",
    "residential",
    "service",
    "living_street",
    "road",
    "primary_link",
    "secondary_link",
    "tertiary_link",
}

WALKABLE_HIGHWAYS = {
    "footway",
    "path",
    "pedestrian",
    "steps",
    "living_street",
    "service",
    "residential",
    "unclassified",
    "tertiary",
    "track",
}


def query_overpass(bbox: str) -> dict:
    # Overpass bbox order: south,west,north,east
    q = f"""
[out:json][timeout:60];
(
  way["highway"]({bbox});
  way["building"]({bbox});
  relation["building"]({bbox});
  node["amenity"]({bbox});
  node["name"]({bbox});
);
out body;
>;
out skel qt;
"""
    data = urllib.parse.urlencode({"data": q}).encode("utf-8")
    last_err = None
    for url in OVERPASS_URLS:
        try:
            req = urllib.request.Request(
                url,
                data=data,
                headers={"User-Agent": "SCMTS-Campus-Extractor/1.0"},
            )
            with urllib.request.urlopen(req, timeout=65) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except Exception as e:
            last_err = e
            print(f"Overpass {url} failed: {e}", file=sys.stderr)
    raise RuntimeError(f"All Overpass endpoints failed: {last_err}")


def centroid(coords):
    if not coords:
        return None
    lng = sum(c[0] for c in coords) / len(coords)
    lat = sum(c[1] for c in coords) / len(coords)
    return [round(lng, 6), round(lat, 6)]


def build_campus_pack(osm: dict, name: str, bbox: list[float]) -> dict:
    nodes = {}
    for el in osm.get("elements", []):
        if el.get("type") == "node":
            nodes[el["id"]] = (round(el["lon"], 6), round(el["lat"], 6), el.get("tags", {}))

    road_features = []
    walkway_features = []
    building_features = []
    named_pois = []

    for el in osm.get("elements", []):
        if el.get("type") == "node":
            tags = el.get("tags", {})
            if "name" in tags:
                named_pois.append({
                    "id": el["id"],
                    "name": tags["name"],
                    "lat": round(el["lat"], 6),
                    "lng": round(el["lon"], 6),
                    "tags": {k: v for k, v in tags.items() if k in ("amenity", "building", "highway", "barrier", "public_transport", "shop", "leisure")},
                })
            continue

        if el.get("type") != "way":
            continue
        tags = el.get("tags", {})
        nds = el.get("nodes", [])
        coords = [[nodes[nid][0], nodes[nid][1]] for nid in nds if nid in nodes]
        if len(coords) < 2:
            continue

        hw = tags.get("highway")
        if hw:
            access = tags.get("access", "")
            motor = tags.get("motor_vehicle", "")
            foot = tags.get("foot", "")
            service = tags.get("service", "")

            # Drivable roads for campus shuttles (exclude parking aisles, private/no motor_vehicle)
            if hw in DRIVABLE_HIGHWAYS and motor != "no" and access != "no" and service != "parking_aisle":
                road_features.append({
                    "type": "Feature",
                    "properties": {
                        "osm_id": el["id"],
                        "highway": hw,
                        "name": tags.get("name", ""),
                        "oneway": tags.get("oneway", "no"),
                        "service": service,
                    },
                    "geometry": {"type": "LineString", "coordinates": coords},
                })

            # Pedestrian walkable network
            if hw in WALKABLE_HIGHWAYS and foot != "no" and access != "no":
                walkway_features.append({
                    "type": "Feature",
                    "properties": {
                        "osm_id": el["id"],
                        "highway": hw,
                        "name": tags.get("name", ""),
                        "layer": tags.get("layer", "0"),
                        "tunnel": tags.get("tunnel", "no"),
                    },
                    "geometry": {"type": "LineString", "coordinates": coords},
                })

        if "building" in tags and len(coords) >= 4:
            if coords[0] != coords[-1]:
                coords = coords + [coords[0]]
            ctr = centroid(coords[:-1])
            bname = tags.get("name") or tags.get("short_name") or tags.get("alt_name") or ""
            building_features.append({
                "type": "Feature",
                "properties": {
                    "osm_id": el["id"],
                    "name": bname,
                    "building": tags.get("building", "yes"),
                    "center": [ctr[1], ctr[0]] if ctr else None,  # [lat, lng]
                },
                "geometry": {"type": "Polygon", "coordinates": [coords]},
            })

    return {
        "meta": {
            "campus": name,
            "bbox": bbox,
            "center": [round((bbox[0] + bbox[2]) / 2, 6), round((bbox[1] + bbox[3]) / 2, 6)],
            "counts": {
                "roads": len(road_features),
                "walkways": len(walkway_features),
                "buildings": len(building_features),
                "named_buildings": sum(1 for b in building_features if b["properties"]["name"]),
                "named_pois": len(named_pois),
            },
        },
        "roads": {"type": "FeatureCollection", "features": road_features},
        "walkways": {"type": "FeatureCollection", "features": walkway_features},
        "buildings": {"type": "FeatureCollection", "features": building_features},
        "pois": named_pois,
    }


def main():
    ap = argparse.ArgumentParser(description="Extract campus OSM pack via Overpass API")
    ap.add_argument("--name", required=True, help="Campus slug, e.g. vit-vellore")
    ap.add_argument("--bbox", required=True, help="south,west,north,east")
    ap.add_argument("--out", required=True, help="Output directory")
    args = ap.parse_args()

    bbox = [float(x) for x in args.bbox.split(",")]
    if len(bbox) != 4:
        sys.exit("--bbox must be south,west,north,east")

    print(f"Querying Overpass API for {args.name} ({args.bbox})...")
    osm = query_overpass(args.bbox)
    pack = build_campus_pack(osm, args.name, bbox)

    out = pathlib.Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    (out / "campus.json").write_text(json.dumps(pack["meta"], indent=2) + "\n")
    (out / "roads.geojson").write_text(json.dumps(pack["roads"], separators=(",", ":")) + "\n")
    (out / "walkways.geojson").write_text(json.dumps(pack["walkways"], separators=(",", ":")) + "\n")
    (out / "buildings.geojson").write_text(json.dumps(pack["buildings"], separators=(",", ":")) + "\n")
    (out / "pois.json").write_text(json.dumps(pack["pois"], indent=2) + "\n")

    print("Extracted:", json.dumps(pack["meta"]["counts"], indent=2))


if __name__ == "__main__":
    main()
