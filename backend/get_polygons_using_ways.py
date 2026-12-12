#!/usr/bin/env python3
"""
Download OpenStreetMap ways from the Overpass API and save each one as a
GeoJSON file named after its `name` tag.

- Closed ways are written as Polygon geometries (exterior ring counter-clockwise,
  as required by RFC 7946). Open ways fall back to LineString so nothing is lost.
- Ways with no name tag are saved as way_<id>.json.
- If several ways share a name, the way ID is appended so no file is overwritten.

Usage:  python download_osm_ways.py [output_dir]
Needs:  Python 3.8+, no third-party packages.
"""
import json
import re
import sys
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path

WAY_IDS = [
    1585221043, 1585221046, 1585221045, 1585221047, 1585221048, 1585221049,
    1585232471, 1585232473, 1585221042, 1585221044, 1585220404, 1585221045,
    1585220400, 1585220401, 1585220402, 1585220403, 1585221048,
]

ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]
USER_AGENT = "osm-way-downloader/1.0 (personal script)"


def fetch_xml(ids):
    """Ask Overpass for the ways as XML, with full node geometry inline."""
    query = f"[out:xml][timeout:90];way(id:{','.join(map(str, ids))});out geom;"
    data = urllib.parse.urlencode({"data": query}).encode()
    last_err = None
    for attempt in range(3):
        for url in ENDPOINTS:
            try:
                req = urllib.request.Request(url, data=data, headers={"User-Agent": USER_AGENT})
                with urllib.request.urlopen(req, timeout=120) as resp:
                    return resp.read()
            except Exception as err:  # network error, 429, 504, ...
                last_err = err
                print(f"  {url} failed: {err}", file=sys.stderr)
        time.sleep(5 * (attempt + 1))
    raise RuntimeError(f"All Overpass endpoints failed: {last_err}")


def signed_area(ring):
    """Positive = counter-clockwise (shoelace formula)."""
    return sum(x1 * y2 - x2 * y1 for (x1, y1), (x2, y2) in zip(ring, ring[1:])) / 2


def way_to_feature(way):
    """Convert one <way> XML element to a GeoJSON Feature."""
    wid = way.get("id")
    coords = [
        [float(nd.get("lon")), float(nd.get("lat"))]
        for nd in way.findall("nd")
        if nd.get("lat") is not None
    ]
    tags = {t.get("k"): t.get("v") for t in way.findall("tag")}

    closed = len(coords) >= 4 and coords[0] == coords[-1]
    if closed:
        if signed_area(coords) < 0:  # make exterior ring counter-clockwise
            coords.reverse()
        geometry = {"type": "Polygon", "coordinates": [coords]}
    else:
        geometry = {"type": "LineString", "coordinates": coords}

    return {
        "type": "Feature",
        "id": f"way/{wid}",
        "properties": {"@id": f"way/{wid}", **tags},
        "geometry": geometry,
    }


def safe_name(name):
    """Strip characters that are illegal in filenames, keep unicode."""
    return re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", name).strip(" .")[:120]


def save_features(features, out_dir):
    out_dir.mkdir(parents=True, exist_ok=True)

    stems = []
    for f in features:
        wid = f["id"].split("/")[1]
        stems.append(safe_name(f["properties"].get("name", "")) or f"way_{wid}")

    counts = Counter(s.lower() for s in stems)  # lower() = safe on Windows/macOS too
    written = []
    for f, stem in zip(features, stems):
        wid = f["id"].split("/")[1]
        if counts[stem.lower()] > 1:
            stem = f"{stem}_{wid}"
        path = out_dir / f"{stem}.json"
        collection = {"type": "FeatureCollection", "features": [f]}
        path.write_text(json.dumps(collection, ensure_ascii=False, indent=2), encoding="utf-8")
        written.append((path, f["geometry"]["type"]))
    return written


def main():
    out_dir = Path(sys.argv[1] if len(sys.argv) > 1 else "geojson_out")
    ids = list(dict.fromkeys(WAY_IDS))  # de-duplicate, keep order
    print(f"Requesting {len(ids)} unique ways...")

    root = ET.fromstring(fetch_xml(ids))
    features = [way_to_feature(w) for w in root.findall("way")]

    found = {int(f["id"].split("/")[1]) for f in features}
    for missing in sorted(set(ids) - found):
        print(f"  warning: way {missing} not returned by Overpass", file=sys.stderr)

    for path, gtype in save_features(features, out_dir):
        note = "" if gtype == "Polygon" else "  (open way, saved as LineString)"
        print(f"  saved {path}{note}")


if __name__ == "__main__":
    main()
