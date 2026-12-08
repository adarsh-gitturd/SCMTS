#!/usr/bin/env python3
"""
Stitches OSM multipolygon building relations (outer walls + inner courtyard cutouts)
for VIT Vellore (SMV Hexagon, SJT, TT, Dr. MGR Main Building, GDN, Q/R/K/L/M/N Hostels,
Ladies' Hostels) into buildings.geojson, and generates multi-story 3D architectural
facade layers (building_details.geojson):
  - Ground-floor granite/stone structural podiums
  - Floor-by-floor concrete slab spandrels + glazed curtain-wall bands (PRP, SJT, TT, MGB, Q/R/K/L/M/N...)
  - Rooftop parapet crowns, PRP green roof terraces, and Main Building central heritage tower/dome
"""

import json
import math
import pathlib


def stitch_ways_to_rings(way_coord_lists: list[list[list[float]]]) -> list[list[list[float]]]:
    """Stitches 1 or more connected OSM member ways into closed [lng, lat] rings."""
    unused = [list(w) for w in way_coord_lists if len(w) >= 2]
    rings = []
    while unused:
        cur = unused.pop(0)
        changed = True
        while changed and cur[0] != cur[-1]:
            changed = False
            for i, cand in enumerate(unused):
                if cand[0] == cur[-1]:
                    cur.extend(cand[1:])
                    unused.pop(i)
                    changed = True
                    break
                if cand[-1] == cur[-1]:
                    cur.extend( reversed(cand[:-1]) )
                    unused.pop(i)
                    changed = True
                    break
                if cand[-1] == cur[0]:
                    cur = cand[:-1] + cur
                    unused.pop(i)
                    changed = True
                    break
                if cand[0] == cur[0]:
                    cur = list(reversed(cand[1:])) + cur
                    unused.pop(i)
                    changed = True
                    break
        if len(cur) >= 4:
            if cur[0] != cur[-1]:
                cur.append(cur[0])
            rings.append(cur)
    return rings


def signed_area(ring: list[list[float]]) -> float:
    area = 0.0
    for i in range(len(ring) - 1):
        x1, y1 = ring[i]
        x2, y2 = ring[i + 1]
        area += (x1 * y2) - (x2 * y1)
    return area / 2.0


def ensure_ccw(ring: list[list[float]], ccw: bool = True) -> list[list[float]]:
    is_ccw = signed_area(ring) > 0
    if is_ccw != ccw:
        return list(reversed(ring))
    return ring


def pt_in_ring(x: float, y: float, ring: list[list[float]]) -> bool:
    inside = False
    for i in range(len(ring) - 1):
        x1, y1 = ring[i]
        x2, y2 = ring[i + 1]
        if ((y1 > y) != (y2 > y)) and (x < (x2 - x1) * (y - y1) / (y2 - y1 + 1e-12) + x1):
            inside = not inside
    return inside


def ring_centroid(ring: list[list[float]]) -> tuple[float, float]:
    pts = ring[:-1] if len(ring) > 1 and ring[0] == ring[-1] else ring
    return sum(c[0] for c in pts) / len(pts), sum(c[1] for c in pts) / len(pts)


def scale_ring_toward_centroid(ring: list[list[float]], factor: float) -> list[list[float]]:
    cx, cy = ring_centroid(ring)
    out = [[round(cx + (x - cx) * factor, 7), round(cy + (y - cy) * factor, 7)] for x, y in ring[:-1]]
    out.append(out[0])
    return out


def classify_vit_building(name: str, tags: dict) -> tuple[int, float, str, str]:
    """Returns (levels, total_height_m, category, facade_style)."""
    low = name.lower()
    btype = tags.get("building", "yes").lower()

    raw_levels = None
    if "building:levels" in tags:
        try:
            raw_levels = max(1, int(float(tags["building:levels"])))
        except ValueError:
            raw_levels = None

    # VIT Vellore ground-truth floor counts & signature exterior styles
    if "perl research" in low or "pearl research" in low:
        levels = 8  # G+7 glass & terraced research complex
        return levels, 30.4, "academic_glass", "glass_terraced"
    if "silver jubilee" in low or low == "sjt":
        levels = 9  # G+8 angled glass & concrete high-rise
        return levels, 34.2, "academic_glass", "glass_modern"
    if "technology tower" in low or low == "tt":
        levels = 7  # G+6 symbolic central tower
        return levels, 27.5, "academic_tower", "tower_modern"
    if "visvesvaraya" in low or "smv" in low:
        levels = 4  # The Hexagon (G+3 courtyard block)
        return levels, 16.0, "academic_hexagon", "courtyard_academic"
    if "main building" in low or "mgr" in low:
        levels = 3  # Dr. M.G.R. heritage white block + central dome
        return levels, 14.5, "heritage_main", "heritage_dome"
    if "naidu" in low or "gdn" in low:
        levels = 3
        return levels, 13.0, "academic_classic", "courtyard_academic"
    if "mahatma gandhi" in low or "mgb" in low:
        levels = 5
        return levels, 20.0, "academic_glass", "glass_modern"
    if "cdmm" in low or "ruby tower" in low or "tt annexe" in low:
        levels = raw_levels or 5
        return levels, round(levels * 3.8, 1), "academic_classic", "glass_modern"
    if "auditorium" in low or "library" in low or "periyar" in low:
        levels = raw_levels or 4
        return levels, 16.5, "landmark", "landmark_hall"

    if any(k in low for k in ("pump", "wtp", "substation", "lift", "security")):
        return 1, 5.0, "amenity", "lowrise"

    # High-rise & courtyard hostels (Q=15, R=18, M/N=11, K/L=10, etc.)
    if any(k in low for k in ("block", "annexe", "hostel", "scudder", "suu kyi", "jhansi", "teresa", "guest house")) or btype in ("dormitory", "residential", "apartments"):
        if low.startswith("r block"):
            levels = 18
        elif low.startswith("q block"):
            levels = 15
        elif low.startswith(("m block", "n block", "p block", "s block", "t block")):
            levels = raw_levels or 11
        elif low.startswith(("k block", "l block")):
            levels = raw_levels or 10
        else:
            levels = raw_levels or 6
        style = "hostel_highrise" if levels >= 9 else "hostel_midrise"
        return levels, round(levels * 3.35, 1), style, style

    levels = raw_levels or 3
    if any(k in low for k in ("food", "bakery", "bites", "plaza", "bank", "health", "store", "gate")):
        return 2, 8.0, "amenity", "lowrise"
    return levels, round(levels * 3.5, 1), "campus", "lowrise"


def main():
    cdir = pathlib.Path("campuses/vit-vellore")
    way_buildings = json.loads((cdir / "buildings.geojson").read_text())

    rel_path = cdir / "osm_relations.json"
    rel_features = []
    rel_member_way_ids = set()

    if rel_path.exists():
        osm_rel = json.loads(rel_path.read_text())
        nodes = {e["id"]: [round(e["lon"], 7), round(e["lat"], 7)] for e in osm_rel["elements"] if e["type"] == "node"}
        ways = {}
        for e in osm_rel["elements"]:
            if e["type"] == "way":
                coords = [nodes[nid] for nid in e.get("nodes", []) if nid in nodes]
                if len(coords) >= 2:
                    ways[e["id"]] = coords

        for e in osm_rel["elements"]:
            if e["type"] != "relation":
                continue
            tags = e.get("tags", {})
            if "building" not in tags:
                continue
            outer_ways, inner_ways = [], []
            for m in e.get("members", []):
                if m.get("type") == "way" and m.get("ref") in ways:
                    rel_member_way_ids.add(m["ref"])
                    role = m.get("role", "outer")
                    if role == "inner":
                        inner_ways.append(ways[m["ref"]])
                    else:
                        outer_ways.append(ways[m["ref"]])

            outers = [ensure_ccw(r, True) for r in stitch_ways_to_rings(outer_ways)]
            inners = [ensure_ccw(r, False) for r in stitch_ways_to_rings(inner_ways)]
            if not outers:
                continue

            bname = tags.get("name") or tags.get("building:name") or tags.get("official_name") or ""
            short = tags.get("short_name", "")
            if short and short not in bname:
                bname = f"{bname} ({short})" if bname else short
            levels, height, category, style = classify_vit_building(bname, tags)

            for idx, outer in enumerate(outers):
                holes = [inn for inn in inners if pt_in_ring(inn[0][0], inn[0][1], outer)]
                cx, cy = ring_centroid(outer)
                rel_features.append({
                    "type": "Feature",
                    "properties": {
                        "osm_id": int(e["id"]) * 10 + idx,
                        "name": bname,
                        "official_name": tags.get("official_name", ""),
                        "building": tags.get("building", "university"),
                        "levels": levels,
                        "height": height,
                        "category": category,
                        "facade": style,
                        "courtyards": len(holes),
                        "center": [round(cy, 6), round(cx, 6)],
                    },
                    "geometry": {
                        "type": "Polygon",
                        "coordinates": [outer] + holes,
                    },
                })

    # Re-classify existing way buildings (excluding any member ways or relation IDs already rebuilt)
    rel_osm_ids = {rf["properties"]["osm_id"] for rf in rel_features}
    merged_buildings = []
    for f in way_buildings["features"]:
        oid = f["properties"].get("osm_id")
        if oid in rel_member_way_ids or oid in rel_osm_ids or (isinstance(oid, int) and oid > 100_000_000_000 and rel_features):
            continue
        bname = f["properties"].get("name", "")
        if bname == "Perl Research Park":
            bname = "Pearl Research Park (PRP)"
        levels, height, category, style = classify_vit_building(
            bname,
            {"building": f["properties"].get("building", "yes"), "building:levels": str(f["properties"].get("levels", ""))},
        )
        raw_rings = f["geometry"]["coordinates"]
        outer = ensure_ccw(raw_rings[0], True)
        holes = [ensure_ccw(h, False) for h in raw_rings[1:]]
        f["properties"].update({
            "name": bname,
            "levels": levels,
            "height": height,
            "category": category,
            "facade": style,
            "courtyards": len(holes),
        })
        f["geometry"]["coordinates"] = [outer] + holes
        merged_buildings.append(f)

    merged_buildings.extend(rel_features)

    # Now generate multi-tier 3D architectural facade layers (building_details.geojson)!
    # MapLibre renders overlapping/stacked extrusions cleanly when inner bands sit on the
    # exact outer footprint at distinct [base, height] intervals!
    detail_features = []

    for b in merged_buildings:
        props = b["properties"]
        coords = b["geometry"]["coordinates"]
        outer = coords[0]
        levels = props["levels"]
        total_h = props["height"]
        facade = props["facade"]
        bname = props["name"]

        # 1. Ground-floor podium base (0 -> min(3.8m, 30% height))
        podium_h = round(min(3.8, total_h * 0.32), 2)
        detail_features.append({
            "type": "Feature",
            "properties": {"part": "podium", "facade": facade, "base": 0.0, "height": podium_h, "name": bname},
            "geometry": {"type": "Polygon", "coordinates": coords},
        })

        # 2. Story-by-story alternating glass/window bands & concrete floor slabs for multi-story buildings!
        if levels >= 3:
            floor_h = (total_h - podium_h) / max(1, levels - 1)
            for lv in range(1, levels):
                z0 = round(podium_h + (lv - 1) * floor_h, 2)
                slab_top = round(min(total_h, z0 + floor_h * 0.24), 2)
                win_top = round(min(total_h, z0 + floor_h * 0.96), 2)
                # Concrete floor slab spandrel band
                detail_features.append({
                    "type": "Feature",
                    "properties": {"part": "slab", "facade": facade, "base": z0, "height": slab_top, "name": bname},
                    "geometry": {"type": "Polygon", "coordinates": coords},
                })
                # Glazed window / wall story band
                if win_top > slab_top:
                    detail_features.append({
                        "type": "Feature",
                        "properties": {"part": "story", "facade": facade, "base": slab_top, "height": win_top, "name": bname},
                        "geometry": {"type": "Polygon", "coordinates": coords},
                    })
        else:
            detail_features.append({
                "type": "Feature",
                "properties": {"part": "story", "facade": facade, "base": podium_h, "height": total_h, "name": bname},
                "geometry": {"type": "Polygon", "coordinates": coords},
            })

        # 3. Signature Rooftop Crowns, PRP Green Terraces, and Main Building Heritage Dome/Tower!
        if len(coords) == 1 and levels >= 4:
            # Recessed rooftop penthouse / mechanical solar deck
            crown_ring = scale_ring_toward_centroid(outer, 0.55)
            detail_features.append({
                "type": "Feature",
                "properties": {
                    "part": "green_roof" if facade == "glass_terraced" else "penthouse",
                    "facade": facade,
                    "base": total_h,
                    "height": round(total_h + (1.2 if facade == "glass_terraced" else 2.6), 2),
                    "name": bname,
                },
                "geometry": {"type": "Polygon", "coordinates": [crown_ring]},
            })

        if facade == "heritage_dome":
            # Dr. M.G.R. Main Building central clock/dome tower rising above the center!
            cx, cy = ring_centroid(outer)
            tower_ring = []
            for i in range(12):
                ang = i * (2 * math.pi / 12)
                dx = (8.5 / 6371000.0) * (180 / math.pi) / math.cos(math.radians(cy)) * math.cos(ang)
                dy = (8.5 / 6371000.0) * (180 / math.pi) * math.sin(ang)
                tower_ring.append([round(cx + dx, 7), round(cy + dy, 7)])
            tower_ring.append(tower_ring[0])
            detail_features.append({
                "type": "Feature",
                "properties": {"part": "dome_base", "facade": facade, "base": total_h, "height": round(total_h + 6.5, 2), "name": bname},
                "geometry": {"type": "Polygon", "coordinates": [tower_ring]},
            })
            dome_top = scale_ring_toward_centroid(tower_ring, 0.62)
            detail_features.append({
                "type": "Feature",
                "properties": {"part": "dome_cap", "facade": facade, "base": round(total_h + 6.5, 2), "height": round(total_h + 10.0, 2), "name": bname},
                "geometry": {"type": "Polygon", "coordinates": [dome_top]},
            })

    buildings_fc = {"type": "FeatureCollection", "features": merged_buildings}
    details_fc = {"type": "FeatureCollection", "features": detail_features}

    for out_dir in (cdir, pathlib.Path("frontend/public/campuses/vit-vellore")):
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / "buildings.geojson").write_text(json.dumps(buildings_fc, separators=(",", ":")) + "\n")
        (out_dir / "building_details.geojson").write_text(json.dumps(details_fc, separators=(",", ":")) + "\n")

    print(f"Merged {len(merged_buildings)} VIT buildings ({len(rel_features)} multipolygon courtyard landmarks)")
    print(f"Generated {len(detail_features)} multi-story 3D architectural facade slices")


if __name__ == "__main__":
    main()
