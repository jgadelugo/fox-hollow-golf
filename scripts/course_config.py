"""Where each course's files live, from scripts/courses.json.

Fox Hollow is the original course ("legacy": true): its files stay where the
live site has always loaded them (course-data.js and green-data.js at the
root, data/osm_raw.json). Every other course gets its own folder:

    data/<id>/osm_raw.json            raw Overpass download (scripts/fetch_osm.py)
    data/<id>/<id>.geojson            plain GeoJSON, for inspection
    courses/<id>/course-data.js       window.COURSE  (scripts/build_course.py)
    courses/<id>/green-data.js        window.GREENS  (scripts/build_greens.py)

and is listed for the page in courses/index.js.
"""
import argparse
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG = ROOT / "scripts" / "courses.json"
DEFAULT = "fox-hollow"


def all_courses():
    return json.loads(CONFIG.read_text(encoding="utf-8"))


def load(course_id):
    courses = all_courses()
    if course_id not in courses:
        raise SystemExit(f"unknown course {course_id!r}; add it to {CONFIG.relative_to(ROOT)} (known: {', '.join(courses)})")
    c = dict(courses[course_id], id=course_id)
    if c.get("legacy"):
        c["raw"] = ROOT / "data" / "osm_raw.json"
        c["geojson"] = ROOT / "data" / f"{course_id}.geojson"
        c["course_js"] = ROOT / "course-data.js"
        c["greens_js"] = ROOT / "green-data.js"
    else:
        c["raw"] = ROOT / "data" / course_id / "osm_raw.json"
        c["geojson"] = ROOT / "data" / course_id / f"{course_id}.geojson"
        c["course_js"] = ROOT / "courses" / course_id / "course-data.js"
        c["greens_js"] = ROOT / "courses" / course_id / "green-data.js"
    return c


def parse_args(doc):
    ap = argparse.ArgumentParser(description=doc.strip().splitlines()[0])
    ap.add_argument("--course", default=DEFAULT, help=f"course id from scripts/courses.json (default {DEFAULT})")
    return load(ap.parse_args().course)


def metres_per_degree(lat0):
    """Local flat projection: plenty accurate over a ~2 km course and avoids pyproj."""
    return 111_320.0 * math.cos(math.radians(lat0)), 111_132.0
