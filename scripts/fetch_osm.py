"""Download every golf feature around one course from OpenStreetMap.

    python scripts/fetch_osm.py --course spooky-brook

Looks the course up in scripts/courses.json. Its "osm" id is the course
boundary (leisure=golf_course). The download covers a box around that boundary
with a 200 m margin, because greens and tees are sometimes mapped just
outside it (Fox Hollow's hole 16 green is). A course can give its own "bbox"
[south, west, north, east] instead.

Writes the raw Overpass response to the course's osm_raw.json
(see scripts/course_config.py). Then run scripts/build_course.py.
Uses only the Python standard library.
"""
import json
import time
import urllib.error
import urllib.parse
import urllib.request

import course_config

# The main instance, then a mirror. Both were seen failing for minutes at a time (2026-12), so keep retrying.
SERVERS = ["https://overpass-api.de/api/interpreter", "https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]
MARGIN_M = 200


def overpass(query):
    """POST a query, retrying across servers: the public instances often answer 502/504 under load."""
    data = urllib.parse.urlencode({"data": query}).encode()
    last = None
    for attempt in range(9):
        url = SERVERS[attempt % len(SERVERS)]
        try:
            req = urllib.request.Request(url, data=data, headers={"User-Agent": "golf-course-viewer"})
            with urllib.request.urlopen(req, timeout=200) as r:
                body = r.read()
            out = json.loads(body)          # an error page is HTML, so this fails and we retry
            if "elements" in out:
                return out
            last = out.get("remark")
        except (urllib.error.URLError, OSError, ValueError) as err:
            last = err
        print(f"  overpass attempt {attempt + 1} failed ({last}), retrying")
        time.sleep(15 * (attempt + 1))
    raise SystemExit(f"Overpass failed: {last}")


def main():
    c = course_config.parse_args(__doc__)
    kind, num = c["osm"].split("/")
    if c.get("bbox"):
        s, w, n, e = c["bbox"]
    else:
        b = overpass(f"[out:json][timeout:60];{kind}({num});out bb;")["elements"][0]["bounds"]
        kx, ky = course_config.metres_per_degree((b["minlat"] + b["maxlat"]) / 2)
        s, n = b["minlat"] - MARGIN_M / ky, b["maxlat"] + MARGIN_M / ky
        w, e = b["minlon"] - MARGIN_M / kx, b["maxlon"] + MARGIN_M / kx
    bbox = f"{s:.4f},{w:.4f},{n:.4f},{e:.4f}"
    q = (f'[out:json][timeout:120];({kind}({num});way["golf"]({bbox});node["golf"]({bbox});'
         f'relation["golf"]({bbox});way["natural"="water"]({bbox});relation["natural"="water"]({bbox}););out geom;')
    raw = overpass(q)
    c["raw"].parent.mkdir(parents=True, exist_ok=True)
    c["raw"].write_text(json.dumps(raw), encoding="utf-8")
    print(f"saved {c['raw'].relative_to(course_config.ROOT)}: {len(raw['elements'])} elements in {bbox}")


if __name__ == "__main__":
    main()
