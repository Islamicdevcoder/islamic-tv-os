"""Build curated scholar catalogs from public YouTube metadata (no API key).

Install yt-dlp for --all or --scholar ID. --check uses only the standard
library and never goes online. Recipes pin playlist and publisher IDs. Order
follows the recipe and then the publisher, unless the recipe reverses
or sorts a series by its lesson numbers. For a series inside a shared
playlist, "include" pins the lessons in playback order.
Only refreshes read live data, so a new lesson can change the output.
"""
import argparse
import hashlib
import json
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
RECIPES = TOOLS / "scholars"
OUT = TOOLS.parent / "app/assets/library/scholars"
BASE = "https://islamicdevcoder.github.io/islamic-tv-os/assets/library/scholars/"
CATEGORIES = {
    "quran": ("التفسير وتدبر القرآن", "Quran & Tafsir"),
    "hadith": ("الحديث وعلومه", "Hadith"),
    "seerah": ("السيرة وقصص الأنبياء والصحابة", "Seerah, Prophets & Companions"),
    "belief": ("العقيدة والإيمان", "Aqeedah & Faith"),
    "fiqh": ("الفقه والعبادات", "Fiqh & Worship"),
    "heart": ("التزكية وأعمال القلوب", "Spiritual Growth & Manners"),
    "lectures": ("الخطب والمحاضرات", "Lectures & Sermons"),
    "scholars": ("سير العلماء والسلف", "Scholars & Early Generations"),
    "books": ("الكتب وطلب العلم", "Books & Seeking Knowledge"),
    "youth": ("بناء الجيل الصاعد", "Children & Youth"),
    "family": ("الأسرة والتربية", "Marriage & Family"),
}
VIDEO = re.compile(r"[A-Za-z0-9_-]{11}")
PLAYLIST = re.compile(r"PL[A-Za-z0-9_-]{10,32}")
UNAVAILABLE = re.compile(
    r"\[?(?:(?:private|deleted|unavailable) video|video (?:unavailable|removed)"
    r"|فيديو (?:خاص|محذوف|غير متاح)|تم حذف الفيديو)\]?", re.I
)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def valid_title(title):
    return isinstance(title, str) and title.strip() and not UNAVAILABLE.fullmatch(title.strip())


def pack(value):
    # One UTF-8 line with no trailing newline keeps file hashes stable on Windows.
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()


def read_recipes():
    recipes = []
    for path in sorted(RECIPES.glob("*.json")):
        r = json.loads(path.read_bytes())
        sid = r["id"]
        require(sid == path.stem and re.fullmatch("[a-z0-9-]+", sid), f"Invalid recipe {path.name}")
        require(r["lang"] in ("ar", "en") and r["bundled"] is (sid == "huwayni"), sid)
        require(re.fullmatch("#[0-9a-fA-F]{6}", r["accent"]), sid)
        for field in ("name", "title", "specialty"):
            require(all(valid_title(r[field][lang]) for lang in ("ar", "en")), f"{sid}: {field}")
        if sid == "huwayni":
            require(r["source"] == "heweny-library.json", "Wrong legacy catalog")
        else:
            seen = set()
            for item in r["playlists"]:
                pid = item["id"]
                channel = r["channels"][item["source"]]
                require(re.fullmatch(r"UC[A-Za-z0-9_-]{22}", channel), f"{sid}: bad channel")
                require(PLAYLIST.fullmatch(pid) and pid not in seen, f"{sid}: bad playlist {pid}")
                require(item["c"] in CATEGORIES and valid_title(item["t"]), f"{sid}: {pid}")
                seen.add(pid)
            require(seen, f"{sid}: empty recipe")
        recipes.append(r)
    require(any(r["id"] == "huwayni" for r in recipes), "Missing bundled scholar")
    return sorted(recipes, key=lambda r: r["order"])


def migrate(recipe):
    doc = json.loads((OUT.parent / recipe["source"]).read_bytes())
    doc["lang"] = recipe["lang"]
    # Old n included unavailable items. Keep every saved episode and extra resource.
    for row in doc["lists"]:
        row["n"] = len(row["e"])
    return doc


def fetch(recipe, item):
    from yt_dlp import YoutubeDL

    pid = item["id"]
    owner = recipe["channels"][item["source"]]
    options = {
        "extract_flat": True, "quiet": True, "cachedir": False, "no_warnings": True,
        "socket_timeout": 25, "extractor_retries": 3,
        "extractor_args": {"youtube": {"lang": [recipe["lang"]]}},
    }
    with YoutubeDL(options) as ydl:
        data = ydl.extract_info("https://www.youtube.com/playlist?list=" + pid, download=False)
    require(data["id"] == pid and data.get("channel_id") == owner, f"{pid}: publisher or ID changed")
    episodes = []
    seen = set()
    for entry in data["entries"]:
        if not entry or not valid_title(entry.get("title")):
            continue
        if entry.get("availability") not in (None, "public", "unlisted"):
            continue
        if entry.get("live_status") in ("is_upcoming", "is_live"):
            continue
        vid = entry["id"]
        require(VIDEO.fullmatch(vid), f"{pid}: invalid video ID")
        # Co-published videos sometimes have no individual channel ID.
        require(entry.get("channel_id") in (None, owner), f"{pid}: unexpected uploader for {vid}")
        if vid not in seen:
            seen.add(vid)
            episodes.append({"id": vid, "t": " ".join(entry["title"].split())})
    require(episodes, f"{pid}: no public episodes")
    if "include" in item:
        by_id = {e["id"]: e for e in episodes}
        require(item["include"] and set(item["include"]) <= by_id.keys(),
                f"{pid}: selected lessons no longer available")
        episodes = [by_id[vid] for vid in item["include"]]
    if item.get("reverse"):
        episodes.reverse()
    if "lessonNumber" in item:
        pattern = re.compile(item["lessonNumber"])

        def lesson_number(episode):
            match = pattern.search(episode["t"])
            require(match, f"{pid}: cannot determine order for {episode['id']}")
            return int(match[1])

        episodes.sort(key=lesson_number)
    return {"id": pid, "t": item["t"], "c": item["c"], "n": len(episodes), "o": 1, "e": episodes}


def categories(recipe):
    keys = dict.fromkeys(item["c"] for item in recipe["playlists"])
    language = 0 if recipe["lang"] == "ar" else 1
    return [{"id": key, "t": CATEGORIES[key][language]} for key in keys]


def build(recipe):
    if recipe["id"] == "huwayni":
        return migrate(recipe)
    lang = recipe["lang"]
    with ThreadPoolExecutor(max_workers=3) as pool:
        lists = list(pool.map(lambda item: fetch(recipe, item), recipe["playlists"]))
    return {"v": 1, "scholar": recipe["id"], "lang": lang, "t": recipe["title"][lang],
            "cats": categories(recipe), "lists": lists}


def inspect(recipe, raw):
    sid, lang = recipe["id"], recipe["lang"]
    doc = json.loads(raw)
    require((doc["v"], doc["scholar"], doc["lang"], doc["t"]) ==
            (1, sid, lang, recipe["title"][lang]), f"{sid}: invalid header")
    lists = doc["lists"]
    topics = [c["id"] for c in doc["cats"]]
    require(len(topics) == len(set(topics)) and set(topics) <= CATEGORIES.keys(),
            f"{sid}: invalid categories")
    require(len(lists) == len({row["id"] for row in lists}), f"{sid}: duplicate playlist")
    total = 0
    for row in lists:
        pid = row["id"]
        require(PLAYLIST.fullmatch(pid) and valid_title(row["t"]), f"{sid}: invalid playlist {pid}")
        require(row["c"] in topics and row["o"] in (0, 1), f"{pid}: category or order")
        entries = row["e"]
        require(entries and len(entries) == row["n"], f"{pid}: episode count")
        require(len({e["id"] for e in entries}) == len(entries), f"{pid}: duplicate video")
        for e in entries:
            require(VIDEO.fullmatch(e["id"]) and valid_title(e["t"]), f"{pid}: invalid episode")
        total += len(entries)
    used = {row["c"] for row in lists}
    if sid == "huwayni":
        require(doc == migrate(recipe) and (len(lists), total, len(topics)) == (64, 2524, 9),
                "Legacy catalog mismatch")
        used.add("books")  # The standalone book shelf has its own category.
        for e in doc.get("videos", []):
            require(VIDEO.fullmatch(e["id"]) and valid_title(e["t"]) and e["c"] in topics,
                    "Invalid standalone video")
    else:
        require(doc["cats"] == categories(recipe), f"{sid}: category mismatch")
        for row, item in zip(lists, recipe["playlists"]):
            if "include" in item:
                require([e["id"] for e in row["e"]] == item["include"], f"{sid}: wrong selection")
        require([{k: row[k] for k in ("id", "c", "t")} for row in lists] ==
                [{k: row[k] for k in ("id", "c", "t")} for row in recipe["playlists"]],
                f"{sid}: playlists differ from recipe")
    require(used == set(topics), f"{sid}: unused category")
    meta = {k: recipe[k] for k in ("id", "lang", "name", "title", "specialty", "accent", "bundled")}
    if recipe.get("portrait"):
        p_rel = recipe["portrait"]
        require((TOOLS.parent / "app" / p_rel).is_file(), f"{sid}: missing portrait {p_rel}")
        meta["portrait"] = p_rel
        meta["portraitStyle"] = recipe.get("portraitStyle", "photo")
    featured, seen_cats = [], set()
    for row in lists:
        if len(featured) >= 2:
            break
        if row["c"] not in seen_cats and row["n"] >= 4 and row["e"]:
            seen_cats.add(row["c"])
            featured.append({"id": row["id"], "t": row["t"], "c": row["c"], "n": row["n"], "thumbVid": row["e"][0]["id"]})
    if len(featured) < 2:
        for row in lists:
            if len(featured) >= 2:
                break
            if row["e"] and not any(f["id"] == row["id"] for f in featured):
                featured.append({"id": row["id"], "t": row["t"], "c": row["c"], "n": row["n"], "thumbVid": row["e"][0]["id"]})
    meta["featured"] = featured
    meta.update(langs=[lang], topics=topics, counts={"lists": len(lists), "episodes": total},
                catalog=sid + ".json", sha256=hashlib.sha256(raw).hexdigest())
    if sid == "huwayni":
        meta.update(radio=doc["radio"], books=doc["books"])
    print(f"{sid}: {len(lists)} playlists, {total} episodes, {len(raw)} bytes", flush=True)
    return meta


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--all", action="store_true", help="Refresh all recipes")
    mode.add_argument("--scholar", metavar="ID", help="Refresh one recipe and its index entry")
    mode.add_argument("--reindex", action="store_true", help="Rebuild index.json from local catalogs only")
    mode.add_argument("--check", action="store_true", help="Check local files only")
    args = parser.parse_args()
    recipes = read_recipes()
    if args.scholar and not any(r["id"] == args.scholar for r in recipes):
        parser.error("Unknown scholar ID")
    index = OUT / "index.json"
    updates = {}
    scholars = []
    for r in recipes:
        path = OUT / (r["id"] + ".json")
        if args.all or r["id"] == args.scholar:
            updates[path] = pack(build(r))
            data = updates[path]
        else:
            data = path.read_bytes()
        scholars.append(inspect(r, data))
    manifest = {"v": 1, "remoteBase": BASE, "scholars": scholars}
    if args.check:
        raw = index.read_bytes()
        require(json.loads(raw) == manifest, "index.json: metadata, counts or SHA-256 mismatch")
        require({p.name for p in OUT.glob("*.json")} == {"index.json", *(s["catalog"] for s in scholars)},
                "Unexpected catalog files")
    else:
        raw = pack(manifest)
    require(len(raw) < 20000, "index.json exceeds size budget")
    if updates or args.reindex:
        # Validate the complete set before replacing any existing catalog.
        OUT.mkdir(parents=True, exist_ok=True)
        for path, data in updates.items():
            path.write_bytes(data)
        index.write_bytes(raw)
    print(f"OK: {len(scholars)} scholars, index.json {len(raw)} bytes")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, TypeError, OSError, ImportError) as exc:
        raise SystemExit(f"Scholar library: {exc}") from exc
