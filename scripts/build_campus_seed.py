#!/usr/bin/env python3
"""
Builds road-snapped shuttle route polylines from a campus OSM pack (roads.geojson)
and generates db/seed_vit.sql with real VIT Vellore stops, routes, and buses.

Usage:
    python3 scripts/build_campus_seed.py
"""

import heapq
import json
import math
import pathlib
import shutil

EARTH_R = 6371000.0

VIT_STOPS = [
    (1, "Main Gate", 12.968355, 79.155678),
    (2, "Anna Auditorium / Main Building", 12.969946, 79.155674),
    (3, "Periyar Central Library", 12.969328, 79.156858),
    (4, "Foodys / LH Gate", 12.968992, 79.158339),
    (5, "Ladies Hostel (G/H/J Blocks)", 12.968366, 79.159508),
    (6, "Technology Tower (TT)", 12.970874, 79.160199),
    (7, "Silver Jubilee Tower (SJT)", 12.971476, 79.163211),
    (8, "Pearl Research Park (PRP)", 12.971254, 79.166278),
    (9, "Mahatma Gandhi Block (MGB)", 12.972075, 79.167931),
    (10, "Men's Hostel West (Enzo / J Block)", 12.972099, 79.159133),
    (11, "Men's Hostel Central (Food Mall)", 12.972533, 79.162216),
    (12, "Men's Hostel East (P/Q/R Blocks)", 12.973551, 79.164658),
    (13, "CDMM & Health Centre", 12.969544, 79.154658),
    (14, "3A Gate (South Campus)", 12.967633, 79.158526),
    (15, "Men's Hostel North (B & F Blocks)", 12.974514, 79.157498),
    (16, "Outdoor Stadium", 12.975971, 79.160074),
    (17, "Men's Hostel Far East (S & T Blocks)", 12.974779, 79.165806),
]

VIT_ROUTES = [
    (1, "Shuttle 1 - Grand Campus Loop", [1, 13, 2, 3, 6, 7, 8, 9, 17, 16]),
    (2, "Shuttle 2 - Men's Hostels to PRP & MGB", [17, 12, 11, 10, 6, 7, 8, 9]),
    (3, "Shuttle 3 - Ladies Hostel to Academic & PRP", [14, 5, 4, 3, 2, 6, 7, 8]),
    (4, "Shuttle 4 - Stadium & North Hostels to Main Gate", [16, 15, 10, 2, 13, 1, 14]),
    (5, "Shuttle 5 - Cross-Campus Perimeter", [14, 1, 13, 15, 11, 12, 8, 9]),
    (6, "Shuttle 6 - Library, Foodys & East Hostels", [1, 3, 4, 6, 11, 16, 17]),
]

VIT_BUSES = [
    (1, "TN-23-VIT-01", 1, "on_route", 24.0),
    (2, "TN-23-VIT-02", 1, "on_route", 22.5),
    (3, "TN-23-VIT-03", 1, "delayed", 12.0),
    (4, "TN-23-VIT-04", 2, "on_route", 23.0),
    (5, "TN-23-VIT-05", 2, "on_route", 21.0),
    (6, "TN-23-VIT-06", 2, "delayed", 11.5),
    (7, "TN-23-VIT-07", 3, "on_route", 20.5),
    (8, "TN-23-VIT-08", 3, "on_route", 22.0),
    (9, "TN-23-VIT-09", 3, "on_route", 19.5),
    (10, "TN-23-VIT-10", 4, "on_route", 25.0),
    (11, "TN-23-VIT-11", 4, "on_route", 23.5),
    (12, "TN-23-VIT-12", 4, "delayed", 13.0),
    (13, "TN-23-VIT-13", 5, "on_route", 24.5),
    (14, "TN-23-VIT-14", 5, "on_route", 21.5),
    (15, "TN-23-VIT-15", 6, "on_route", 22.0),
    (16, "TN-23-VIT-16", 6, "out_of_service", 0.0),
]


def haversine(lat1, lng1, lat2, lng2):
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * EARTH_R * math.asin(math.sqrt(min(1.0, a)))


def build_road_graph(roads_geojson: dict):
    # Key nodes by rounded (lat, lng) so shared OSM intersections merge cleanly.
    adj = {}
    for feat in roads_geojson.get("features", []):
        coords = feat["geometry"]["coordinates"]
        for i in range(len(coords) - 1):
            lng1, lat1 = coords[i]
            lng2, lat2 = coords[i + 1]
            u = (round(lat1, 6), round(lng1, 6))
            v = (round(lat2, 6), round(lng2, 6))
            if u == v:
                continue
            d = haversine(u[0], u[1], v[0], v[1])
            adj.setdefault(u, []).append((v, d))
            adj.setdefault(v, []).append((u, d))

    # Keep the largest connected component so every snapped node can reach every other.
    visited = set()
    best_comp = set()
    for node in adj:
        if node in visited:
            continue
        comp = set()
        stack = [node]
        while stack:
            cur = stack.pop()
            if cur in comp:
                continue
            comp.add(cur)
            for nb, _ in adj[cur]:
                if nb not in comp:
                    stack.append(nb)
        visited |= comp
        if len(comp) > len(best_comp):
            best_comp = comp

    return {n: [(nb, d) for nb, d in adj[n] if nb in best_comp] for n in best_comp}


def nearest_node(graph, lat, lng):
    best = None
    best_d = float("inf")
    for node in graph:
        d = haversine(lat, lng, node[0], node[1])
        if d < best_d:
            best_d = d
            best = node
    return best, best_d


def shortest_path(graph, start, goal):
    pq = [(0.0, start)]
    dist = {start: 0.0}
    prev = {}
    while pq:
        d, u = heapq.heappop(pq)
        if u == goal:
            break
        if d > dist.get(u, float("inf")):
            continue
        for v, w in graph[u]:
            nd = d + w
            if nd < dist.get(v, float("inf")):
                dist[v] = nd
                prev[v] = u
                heapq.heappush(pq, (nd, v))
    if goal not in prev and start != goal:
        return [start, goal]
    path = []
    cur = goal
    while cur is not None:
        path.append(cur)
        cur = prev.get(cur)
    path.reverse()
    return path


def sql_escape(s: str) -> str:
    return s.replace("'", "''")


def main():
    campus_dir = pathlib.Path("campuses/vit-vellore")
    roads = json.loads((campus_dir / "roads.geojson").read_text())
    graph = build_road_graph(roads)
    print(f"Main connected drivable road graph: {len(graph)} nodes")

    stop_by_id = {sid: (name, lat, lng) for sid, name, lat, lng in VIT_STOPS}
    snapped = {}
    for sid, name, lat, lng in VIT_STOPS:
        node, dist_m = nearest_node(graph, lat, lng)
        snapped[sid] = node
        print(f"  Stop {sid:2d} ({name}): snapped {dist_m:.1f}m to road")

    route_paths = {}
    for rid, rname, stop_ids in VIT_ROUTES:
        full_pts = []
        for i in range(len(stop_ids) - 1):
            a = snapped[stop_ids[i]]
            b = snapped[stop_ids[i + 1]]
            seg = shortest_path(graph, a, b)
            if full_pts and seg and full_pts[-1] == seg[0]:
                full_pts.extend(seg[1:])
            else:
                full_pts.extend(seg)
        route_paths[rid] = [[p[0], p[1]] for p in full_pts]
        total_m = sum(
            haversine(full_pts[i][0], full_pts[i][1], full_pts[i + 1][0], full_pts[i + 1][1])
            for i in range(len(full_pts) - 1)
        )
        print(f"  Route {rid} ({rname}): {len(full_pts)} road waypoints, {total_m:.0f}m")

    # Write db/seed_vit.sql
    lines = [
        "-- SCMTS VIT Vellore Campus Seed Data",
        "-- Extracted from OpenStreetMap (Overpass API) with road-snapped shuttle routes.",
        "-- Run after schema.sql (and 002_route_path.sql if upgrading an existing DB):",
        "--   mysql -u <user> -p scmts < db/seed_vit.sql",
        "",
        "SET NAMES utf8mb4;",
        "START TRANSACTION;",
        "",
        "-- Test student account (id 1; set password with backend/cmd/seeduser -reset)",
        "INSERT INTO users (id, name, email, password_hash, role) VALUES",
        "    (1, 'VIT Student', 'student@vit.ac.in', 'PLACEHOLDER_NOT_A_HASH', 'student')",
        "ON DUPLICATE KEY UPDATE name = VALUES(name), email = VALUES(email), role = VALUES(role);",
        "",
        "-- D1: VIT Vellore campus stops (real OSM coordinates)",
        "INSERT INTO stops (id, name, lat, lng) VALUES",
    ]
    for i, (sid, name, lat, lng) in enumerate(VIT_STOPS):
        sep = "," if i < len(VIT_STOPS) - 1 else ""
        lines.append(f"    ({sid:2d}, '{sql_escape(name)}', {lat:.6f}, {lng:.6f}){sep}")
    lines.append("ON DUPLICATE KEY UPDATE name = VALUES(name), lat = VALUES(lat), lng = VALUES(lng);")
    lines.append("")

    lines.append("-- D1: VIT Vellore shuttle routes with road-snapped path_json")
    lines.append("INSERT INTO routes (id, name, path_json) VALUES")
    for i, (rid, rname, _) in enumerate(VIT_ROUTES):
        sep = "," if i < len(VIT_ROUTES) - 1 else ""
        pj = json.dumps(route_paths[rid], separators=(",", ":"))
        lines.append(f"    ({rid}, '{sql_escape(rname)}', '{sql_escape(pj)}'){sep}")
    lines.append("ON DUPLICATE KEY UPDATE name = VALUES(name), path_json = VALUES(path_json);")
    lines.append("")

    lines.append("-- D1: route_stops")
    lines.append("DELETE FROM route_stops WHERE route_id IN (1, 2, 3, 4, 5, 6);")
    lines.append("INSERT INTO route_stops (route_id, stop_id, stop_order) VALUES")
    rs_rows = []
    for rid, _, stop_ids in VIT_ROUTES:
        for order, sid in enumerate(stop_ids, start=1):
            rs_rows.append(f"    ({rid}, {sid}, {order})")
    lines.append(",\n".join(rs_rows) + ";")
    lines.append("")

    lines.append("-- D1: VIT shuttle buses (16 buses: 15 active, 1 out_of_service)")
    lines.append("INSERT INTO buses (id, plate, route_id, driver_id) VALUES")
    for i, (bid, plate, rid, _, _) in enumerate(VIT_BUSES):
        sep = "," if i < len(VIT_BUSES) - 1 else ""
        lines.append(f"    ({bid}, '{plate}', {rid}, NULL){sep}")
    lines.append("ON DUPLICATE KEY UPDATE plate = VALUES(plate), route_id = VALUES(route_id);")
    lines.append("")

    lines.append("-- D2: starting live positions (placed on each bus's route)")
    lines.append("INSERT INTO bus_live (bus_id, lat, lng, speed, status) VALUES")
    for i, (bid, _, rid, status, speed) in enumerate(VIT_BUSES):
        pts = route_paths[rid]
        # Stagger starting position along the route
        idx = (i * len(pts) // len(VIT_BUSES)) % len(pts)
        lat, lng = pts[idx]
        sep = "," if i < len(VIT_BUSES) - 1 else ""
        lines.append(f"    ({bid}, {lat:.6f}, {lng:.6f}, {speed:.1f}, '{status}'){sep}")
    lines.append(
        "ON DUPLICATE KEY UPDATE lat = VALUES(lat), lng = VALUES(lng), speed = VALUES(speed), status = VALUES(status);"
    )
    lines.append("")
    lines.append("COMMIT;")

    pathlib.Path("db/seed_vit.sql").write_text("\n".join(lines) + "\n")
    print("Wrote db/seed_vit.sql")

    # Copy campus pack into frontend/public/campuses/vit-vellore/ for static serving
    pub_dir = pathlib.Path("frontend/public/campuses/vit-vellore")
    pub_dir.mkdir(parents=True, exist_ok=True)
    for fname in ("campus.json", "roads.geojson", "walkways.geojson", "buildings.geojson", "greenery.geojson", "trees.geojson"):
        src = campus_dir / fname
        if src.exists():
            shutil.copy2(src, pub_dir / fname)
    print(f"Copied campus GeoJSON pack to {pub_dir}")


if __name__ == "__main__":
    main()
