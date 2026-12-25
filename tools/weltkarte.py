#!/usr/bin/env python3
"""
Linus World Map – Verwaltungswerkzeug.

Alle Reisedaten (Titel, Orte, Texte) und alle Fotos werden mit AES-GCM
verschlüsselt. Der Schlüssel steckt nur in den Pin-Links (#p5-<schlüssel>),
nie in diesem Repository.

Befehle:
  weltkarte.py init [--pins 12]           neuen Schlüssel + leere Karte anlegen
  weltkarte.py key <pin-link|schlüssel>   Schlüssel für diese Sitzung hinterlegen
  weltkarte.py unseal                     Karte entschlüsseln -> tools/.work/manifest.json
  weltkarte.py seal                       tools/.work/manifest.json verschlüsseln
  weltkarte.py add-trip <ordner> --title "Schottland" [--pin 5] [--gap-km 25] [--max 80]
  weltkarte.py remove-trip <id> | --demo  Reise(n) löschen (inkl. Fotos)
  weltkarte.py pins <basis-url>           alle Pin-Links ausgeben
  weltkarte.py check                      Karte prüfen
  weltkarte.py gc                         nicht mehr benutzte Fotos löschen
  weltkarte.py rekey                      neuen Schlüssel erzeugen (alle Pins neu beschreiben!)
"""
import argparse
import base64
import datetime as dt
import io
import json
import math
import os
import re
import secrets
import sys
import unicodedata
from pathlib import Path

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from PIL import Image, ImageOps

try:
    import pillow_heif  # iPhone-Fotos (HEIC)
    pillow_heif.register_heif_opener()
except Exception:  # pragma: no cover
    pass

ROOT = Path(__file__).resolve().parents[1]
WORK = ROOT / "tools" / ".work"
KEYFILE = WORK / "key"
PLAIN = WORK / "manifest.json"
ENC = ROOT / "data" / "manifest.enc"
MEDIA = ROOT / "media"
MAGIC = b"LWM1"

FULL_EDGE, FULL_Q = 1800, 80
THUMB_EDGE, THUMB_Q = 720, 74
EXTS = {".jpg", ".jpeg", ".png", ".heic", ".heif", ".webp", ".tif", ".tiff"}


# ---------------------------------------------------------------- Schlüssel

def key_from(text):
    m = re.search(r"([0-9a-f]{32})", str(text).strip().lower())
    if not m:
        sys.exit("Kein Schlüssel gefunden (32 Hex-Zeichen, steckt in jedem Pin-Link).")
    return m.group(1)


def get_key():
    raw = os.environ.get("LWM_KEY") or (KEYFILE.read_text().strip() if KEYFILE.exists() else "")
    if not raw:
        sys.exit("Kein Schlüssel hinterlegt. Zuerst: weltkarte.py key <pin-link>")
    return bytes.fromhex(key_from(raw))


def seal_bytes(key, data):
    iv = os.urandom(12)
    return MAGIC + iv + AESGCM(key).encrypt(iv, data, MAGIC)


def open_bytes(key, blob):
    if blob[:4] != MAGIC:
        raise ValueError("Unbekanntes Dateiformat")
    return AESGCM(key).decrypt(blob[4:16], blob[16:], MAGIC)


# ---------------------------------------------------------------- Manifest

def load_manifest(key, prefer_plain=True):
    if prefer_plain and PLAIN.exists():
        return json.loads(PLAIN.read_text("utf-8"))
    return json.loads(open_bytes(key, ENC.read_bytes()))


def save_manifest(key, m):
    m["updated"] = dt.date.today().isoformat()
    WORK.mkdir(parents=True, exist_ok=True)
    PLAIN.write_text(json.dumps(m, ensure_ascii=False, indent=2), "utf-8")
    ENC.parent.mkdir(parents=True, exist_ok=True)
    ENC.write_bytes(seal_bytes(key, json.dumps(m, ensure_ascii=False, separators=(",", ":")).encode()))


def slug(text):
    t = text.lower().replace("ä", "ae").replace("ö", "oe").replace("ü", "ue").replace("ß", "ss")
    t = unicodedata.normalize("NFKD", t).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", t).strip("-") or "reise"


# ---------------------------------------------------------------- Fotos

def _num(v):
    try:
        return float(v)
    except Exception:
        try:
            return v[0] / v[1] if v[1] else 0.0
        except Exception:
            return 0.0


def read_meta(im, path):
    """Aufnahmezeit und GPS aus den EXIF-Daten lesen (vor dem Entfernen)."""
    ex = im.getexif()
    when = None
    sub = ex.get_ifd(0x8769)
    stamp = sub.get(36867) or sub.get(36868) or ex.get(306)
    if stamp:
        try:
            when = dt.datetime.strptime(str(stamp).strip()[:19], "%Y:%m:%d %H:%M:%S")
        except ValueError:
            pass
    if when is None:
        when = dt.datetime.fromtimestamp(path.stat().st_mtime)
    lat = lon = None
    gps = ex.get_ifd(0x8825)
    if gps and 2 in gps and 4 in gps:
        def dms(v):
            d, m, s = (_num(x) for x in v)
            return d + m / 60 + s / 3600
        try:
            lat = dms(gps[2]) * (-1 if str(gps.get(1, "N")).strip("b'") == "S" else 1)
            lon = dms(gps[4]) * (-1 if str(gps.get(3, "E")).strip("b'") == "W" else 1)
            if abs(lat) < 1e-6 and abs(lon) < 1e-6:
                lat = lon = None
        except Exception:
            lat = lon = None
    return when, lat, lon


def _jpeg(im, edge, quality):
    im = im.copy()
    im.thumbnail((edge, edge), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=quality, progressive=True)  # ohne EXIF = ohne Standort
    return buf.getvalue(), im.size


def put_media(key, data):
    MEDIA.mkdir(parents=True, exist_ok=True)
    mid = secrets.token_hex(8)
    (MEDIA / f"{mid}.bin").write_bytes(seal_bytes(key, data))
    return mid


def add_photo(key, im):
    """Bild drehen, verkleinern, Metadaten entfernen, verschlüsselt ablegen."""
    icc = im.info.get("icc_profile")
    im = ImageOps.exif_transpose(im)
    if icc:  # z. B. iPhone Display-P3: einmal nach sRGB umrechnen, sonst wirken die Farben blass
        try:
            from PIL import ImageCms
            im = ImageCms.profileToProfile(im, ImageCms.ImageCmsProfile(io.BytesIO(icc)),
                                           ImageCms.createProfile("sRGB"), outputMode="RGB")
        except Exception:
            pass
    im = im.convert("RGB")
    full, (w, h) = _jpeg(im, FULL_EDGE, FULL_Q)
    thumb, _ = _jpeg(im, THUMB_EDGE, THUMB_Q)
    tiny = im.copy()
    tiny.thumbnail((24, 24))
    buf = io.BytesIO()
    tiny.save(buf, "JPEG", quality=55)
    return {
        "id": put_media(key, full),
        "t": put_media(key, thumb),
        "w": w,
        "h": h,
        "ph": "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode(),
    }


def hav(a, b):
    r = math.radians
    dlat, dlon = r(b[0] - a[0]), r(b[1] - a[1])
    x = math.sin(dlat / 2) ** 2 + math.cos(r(a[0])) * math.cos(r(b[0])) * math.sin(dlon / 2) ** 2
    return 12742 * math.asin(min(1, math.sqrt(x)))


def cluster(items, gap_km):
    """Fotos (nach Zeit sortiert) zu Stationen zusammenfassen."""
    stops, before = [], []
    for it in items:
        if it["lat"] is None:
            (stops[-1]["items"] if stops else before).append(it)
            continue
        p = (it["lat"], it["lon"])
        if stops and hav(stops[-1]["c"], p) <= gap_km:
            s = stops[-1]
            s["items"].append(it)
            s["g"].append(p)
            s["c"] = (sum(q[0] for q in s["g"]) / len(s["g"]), sum(q[1] for q in s["g"]) / len(s["g"]))
        else:
            stops.append({"items": [it], "g": [p], "c": p})
    if stops:
        stops[0]["items"][:0] = before
        return stops
    days = {}  # keine GPS-Daten: eine Station pro Tag, Ort muss nachgetragen werden
    for it in items:
        days.setdefault(it["when"].date(), []).append(it)
    return [{"items": v, "g": [], "c": None} for v in days.values()]


def cmd_add_trip(a):
    key = get_key()
    m = load_manifest(key)
    folder = Path(a.folder).expanduser()
    files = sorted(p for p in folder.rglob("*") if p.suffix.lower() in EXTS and not p.name.startswith("."))
    if not files:
        sys.exit(f"Keine Fotos in {folder}")
    items = []
    for p in files:
        try:
            with Image.open(p) as im:
                when, lat, lon = read_meta(im, p)
        except Exception as e:
            print(f"  übersprungen: {p.name} ({e})")
            continue
        items.append({"path": p, "when": when, "lat": lat, "lon": lon})
    items.sort(key=lambda i: i["when"])
    if a.max and len(items) > a.max:  # gleichmäßig über die Zeit verteilt auswählen
        step = len(items) / a.max
        items = [items[int(i * step)] for i in range(a.max)]
    stops = cluster(items, a.gap_km)

    names = [None] * len(stops)
    with_c = [i for i, s in enumerate(stops) if s["c"]]
    if with_c:
        try:
            import reverse_geocoder as rg
            res = rg.search([stops[i]["c"] for i in with_c], mode=1, verbose=False)
            for i, r in zip(with_c, res):
                names[i] = r
        except Exception as e:
            print(f"  Ortsnamen nicht verfügbar: {e}")

    trip_id = a.id or slug(a.title)
    if any(t["id"] == trip_id for t in m["trips"]):
        trip_id += "-" + secrets.token_hex(2)
    out_stops, ccs = [], {}
    for s, nm in zip(stops, names):
        photos = []
        for it in s["items"]:
            with Image.open(it["path"]) as im:
                photos.append(add_photo(key, im))
            print(f"  + {it['path'].name}")
        name = nm["name"] if nm else "Ort eintragen"
        if nm:
            ccs[nm["cc"]] = ccs.get(nm["cc"], 0) + len(photos)
        out_stops.append({
            "title": name,
            "place": f"{name}, {nm['admin1']}" if nm and nm.get("admin1") else name,
            "lat": round(s["c"][0], 5) if s["c"] else None,
            "lon": round(s["c"][1], 5) if s["c"] else None,
            "date": s["items"][0]["when"].date().isoformat(),
            "zoom": 11,
            "text": "",
            "photos": photos,
        })
    dates = [i["when"].date() for i in items]
    trip = {
        "id": trip_id,
        "title": a.title,
        "subtitle": a.subtitle or "",
        "country": a.country or (max(ccs, key=ccs.get) if ccs else ""),
        "start": min(dates).isoformat(),
        "end": max(dates).isoformat(),
        "pin": a.pin,
        "cover": out_stops[0]["photos"][0]["id"],
        "stops": out_stops,
    }
    if a.pin:
        for t in m["trips"]:
            if t.get("pin") == a.pin:
                print(f"  Hinweis: Pin {a.pin} war bei '{t['title']}' – jetzt bei '{a.title}'.")
                t["pin"] = None
    m["trips"].append(trip)
    m["trips"].sort(key=lambda t: t.get("start") or "", reverse=True)
    save_manifest(key, m)
    print(f"\nReise '{a.title}' angelegt (id {trip_id}), {len(out_stops)} Stationen, {len(items)} Fotos:")
    for i, s in enumerate(out_stops, 1):
        print(f"  {i:>2}. {s['date']}  {s['place']:<40} {len(s['photos']):>3} Fotos  ({s['lat']}, {s['lon']})")
    print("Titel/Texte jetzt in tools/.work/manifest.json bearbeiten, dann: weltkarte.py seal")


# ---------------------------------------------------------------- weitere Befehle

def cmd_init(a):
    if ENC.exists() and not a.force:
        sys.exit("Karte existiert schon. Mit --force überschreiben (alle Reisen sind dann weg).")
    k = secrets.token_bytes(16)
    WORK.mkdir(parents=True, exist_ok=True)
    KEYFILE.write_text(k.hex())
    m = {"v": 1, "title": "Linus World Map", "home": {"name": "Zuhause", "lat": a.home_lat, "lon": a.home_lon},
         "pinCount": a.pins, "trips": []}
    save_manifest(k, m)
    print("Neuer Schlüssel:", k.hex())


def cmd_key(a):
    WORK.mkdir(parents=True, exist_ok=True)
    k = key_from(a.value)
    open_bytes(bytes.fromhex(k), ENC.read_bytes())  # prüft, ob er passt
    KEYFILE.write_text(k)
    if PLAIN.exists():
        PLAIN.unlink()
    print("Schlüssel passt und ist hinterlegt.")


def cmd_unseal(a):
    key = get_key()
    m = load_manifest(key, prefer_plain=False)
    WORK.mkdir(parents=True, exist_ok=True)
    PLAIN.write_text(json.dumps(m, ensure_ascii=False, indent=2), "utf-8")
    print(f"Entschlüsselt nach {PLAIN.relative_to(ROOT)}")


def cmd_seal(a):
    key = get_key()
    m = json.loads(PLAIN.read_text("utf-8"))
    problems = validate(m)
    if problems:
        print("\n".join("  ! " + p for p in problems))
        sys.exit("Nicht verschlüsselt – bitte erst korrigieren.")
    save_manifest(key, m)
    print("Verschlüsselt: data/manifest.enc")


def validate(m):
    out = []
    ids = set()
    for t in m.get("trips", []):
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", t.get("id", "")):
            out.append(f"Ungültige id: {t.get('id')!r}")
        if t["id"] in ids:
            out.append(f"Doppelte id: {t['id']}")
        ids.add(t["id"])
        for i, s in enumerate(t.get("stops", []), 1):
            if s.get("lat") is None or s.get("lon") is None:
                out.append(f"{t['id']}: Station {i} hat keine Koordinaten")
            for p in s.get("photos", []):
                for k in ("id", "t"):
                    if not (MEDIA / f"{p[k]}.bin").exists():
                        out.append(f"{t['id']}: Foto fehlt ({p[k]})")
    pins = [t.get("pin") for t in m.get("trips", []) if t.get("pin")]
    if len(pins) != len(set(pins)):
        out.append("Ein Pin ist mehreren Reisen zugeordnet")
    return out


def cmd_check(a):
    m = load_manifest(get_key())
    problems = validate(m)
    print("\n".join("  ! " + p for p in problems) if problems else "Alles in Ordnung.")
    for t in m["trips"]:
        n = sum(len(s["photos"]) for s in t["stops"])
        print(f"  Pin {t.get('pin') or '-':>2}  {t['id']:<24} {len(t['stops'])} Stationen, {n} Fotos"
              + ("  (Beispiel)" if t.get("demo") else ""))


def used_media(m):
    return {p[k] for t in m["trips"] for s in t["stops"] for p in s["photos"] for k in ("id", "t")}


def cmd_gc(a):
    m = load_manifest(get_key())
    keep = used_media(m)
    gone = 0
    for f in MEDIA.glob("*.bin"):
        if f.stem not in keep:
            f.unlink()
            gone += 1
    print(f"{gone} alte Fotodateien gelöscht.")


def cmd_remove(a):
    key = get_key()
    m = load_manifest(key)
    before = len(m["trips"])
    if a.demo:
        m["trips"] = [t for t in m["trips"] if not t.get("demo")]
    else:
        m["trips"] = [t for t in m["trips"] if t["id"] != a.id]
    save_manifest(key, m)
    print(f"{before - len(m['trips'])} Reise(n) entfernt.")
    cmd_gc(a)


def cmd_pins(a):
    key = get_key()
    m = load_manifest(key)
    base = a.base.split("#")[0]
    used = {t.get("pin"): t["title"] for t in m["trips"]}
    print(f"Startseite: {base}#k-{key.hex()}")
    for n in range(1, m.get("pinCount", 12) + 1):
        print(f"Pin {n:>2}: {base}#p{n}-{key.hex()}   {used.get(n, '(frei)')}")


def cmd_rekey(a):
    old = get_key()
    m = load_manifest(old)
    new = secrets.token_bytes(16)
    for f in MEDIA.glob("*.bin"):
        f.write_bytes(seal_bytes(new, open_bytes(old, f.read_bytes())))
    KEYFILE.write_text(new.hex())
    save_manifest(new, m)
    print("Neuer Schlüssel:", new.hex(), "– jetzt alle Pins mit den neuen Links beschreiben.")


def main():
    ap = argparse.ArgumentParser(description="Linus World Map")
    sp = ap.add_subparsers(dest="cmd", required=True)
    p = sp.add_parser("init"); p.add_argument("--pins", type=int, default=12)
    p.add_argument("--home-lat", type=float, default=51.16); p.add_argument("--home-lon", type=float, default=10.45)
    p.add_argument("--force", action="store_true"); p.set_defaults(f=cmd_init)
    p = sp.add_parser("key"); p.add_argument("value"); p.set_defaults(f=cmd_key)
    sp.add_parser("unseal").set_defaults(f=cmd_unseal)
    sp.add_parser("seal").set_defaults(f=cmd_seal)
    p = sp.add_parser("add-trip"); p.add_argument("folder"); p.add_argument("--title", required=True)
    p.add_argument("--subtitle"); p.add_argument("--id"); p.add_argument("--pin", type=int)
    p.add_argument("--country"); p.add_argument("--gap-km", type=float, default=25)
    p.add_argument("--max", type=int, default=0); p.set_defaults(f=cmd_add_trip)
    p = sp.add_parser("remove-trip"); p.add_argument("id", nargs="?"); p.add_argument("--demo", action="store_true")
    p.set_defaults(f=cmd_remove)
    p = sp.add_parser("pins"); p.add_argument("base"); p.set_defaults(f=cmd_pins)
    sp.add_parser("check").set_defaults(f=cmd_check)
    sp.add_parser("gc").set_defaults(f=cmd_gc)
    sp.add_parser("rekey").set_defaults(f=cmd_rekey)
    a = ap.parse_args()
    a.f(a)


if __name__ == "__main__":
    main()
