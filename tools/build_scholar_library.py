"""Build scholar catalogs from public YouTube metadata (no API key).

Install yt-dlp for --all or --scholar ID. --check uses only the standard
library and never goes online. Each refresh appends eligible playlists
from the official channel after the pinned series. Episodes follow publisher
order unless a recipe reverses or sorts a series by lesson number. For a
series inside a shared playlist, "include" pins the lessons in playback order.
"""
import argparse
import gzip
import hashlib
import json
import re
import time
import unicodedata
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
    "clips": ("مقاطع وفتاوى قصيرة", "Short clips & fatwas"),
}
VIDEO = re.compile(r"[A-Za-z0-9_-]{11}")
# YouTube also issues 11-character suffixes, e.g. PLbTaPRF6tsYY.
PLAYLIST = re.compile(r"PL[A-Za-z0-9_-]{11,36}")
CHANNEL_URL = re.compile(r"https://www\.youtube\.com/channel/(UC[A-Za-z0-9_-]{22})/playlists")
MAX_BYTES = 2_000_000
# The Huwayni list comes from the corrected library, where many series are no YouTube playlist.
OWN_LIST = re.compile(r"[A-Za-z0-9_-]{2,128}")
# Never 11 characters, and longer than installed versions keep: they must not take it for a YouTube video.
OTHER_SOURCE = re.compile(r"huwayni-(?:soundcloud|islamway)-[A-Za-z0-9_-]{4,64}")
PROMO = re.compile(r"\b(?:shorts|promos?|trailers?)\b|برومو|تشويقة فقط")
# A family app: never auto-import vlogs, livestream dumps, travel/entertainment clips or
# political TV shows. Applies to discovered playlist titles and to their episode titles
# (pinned recipe series are curated by hand and are not filtered).
OFFTOPIC = re.compile(
    r"\bvlogs?\b|#?unplugged|skydiv|\bbbq\b|real goat|\bbaking\b|roti rolling|hot air balloon|camera ?man"
    r"|pogba|adorable cat|lockdown ideas|crackdown during lockdown|knitting|very funny"
    r"|ice cream for breakfast|night drive|fast and furious|private plane|jump in the pool|pool .?incident"
    r"|smoking\.\.\.|mini mufti|طرف[هة]? مع الشيخ", re.I)
# Extra markers that disqualify a whole discovered playlist (its episodes may be fine one by one).
OFFTOPIC_LIST = re.compile(
    r"live ?streams?\b|bridgingthegap|behind the scenes|bloopers?|^طرف مع|نبض الثورة|اسرار لم تعرف", re.I)
CONTACT = re.compile(r"\b\d{9,}\b|[\w.-]+@[\w.-]+\.\w+|wa\.me/", re.I)
UNAVAILABLE = re.compile(
    r"\[?(?:(?:private|deleted|unavailable) video|video (?:unavailable|removed)"
    r"|فيديو (?:خاص|محذوف|غير متاح)|تم حذف الفيديو)\]?", re.I
)
# Explicit subject words win over everything else, so that "قواعد في التوحيد - ورثة الأنبياء"
# is belief (not seerah), "Lessons in Fiqh - Bulugh al Maram" and "دورة فقه الحج … حديث جابر"
# are fiqh, and "تاريخ الفكر … الحديث" (modern thought) is not hadith.
STRONG = (
    ("lectures", r"العصر الحديث|تاريخ الفكر|السنن الالهية"),
    ("quran", r"تجويد|تحفة الاطفال|tajweed|\btafs[ie]e?r\b|تفسير"),
    ("belief", r"توحيد|عقيد|عقدي|aq[ei]+dah?\b|aqidah|tawh[ie]+d|نونية|سلم الوصول|كشف الشبهات"
               r"|نواقض الاسلام|القواعد الاربع"),
    ("fiqh", r"فقه|\bfiqh\b|اصول الفقه|علم الاصول|الورقات|صفة وضوء|صفة الوضوء|qurbani|udhiy"),
)
# Specific subjects take priority over generic terms such as "book".
TOPICS = {
    "hadith": (
        r"حديث|احاديث|البخاري|صحيح مسلم|الصحيحين|السنن|النووي|الاربعين|البيقونية|بلوغ المرام|رياض الصالحين"
        r"|نخبة الفكر|نزهة النظر|مصطلح|الفية العراقي"
        r"|hadeeth|hadith|bukhari|nawawi|bul(?:oo|u)gh|sahih|sunnah"),
    "quran": (
        r"قران|تفسير|تدبر|سورة|ايات|تلاوة|تجويد|المصحف|رحاب اية|جزء عم"
        r"|qur.?an|tafsi+r|tafseer|surah|tajweed|juz|verses"),
    "scholars": (
        r"سير العلماء|سير الاعلام|سير اعلام|السلف|التابعين|scholars|early generations|salaf"),
    "seerah": (
        r"السيرة|سيرة |الصحابة|الصحابيات|الانبياء|الرسل|الرسول|النبي|الخلفاء الراشد"
        r"|ام المؤمنين|امهات المؤمنين|ال البيت|سقيفة"
        r"|seerah|sirah|prophet|companions?|sahab|messenger|life of muhammad|mercy to mankind|umar bin"),
    "belief": (
        r"عقيد|عقدي|ايمان|توحيد|الشرك|الصفات|اسماء الله|الحسني|الواسطية|الطحاوية|ثلاثة الاصول"
        r"|الاصول الثلاثة|القيامة|الاخرة|aq[ei]+d|belie[fv]|faith|tawh|shirk|names of allah|beautiful names"
        r"|hereafter"),
    "family": (
        r"اسرة|اسري|زواج|زوج|تربية|الوالدين|الطلاق|family|marriage|married|parent|relationship|divorce"),
    "youth": r"اطفال|الشباب|الصغار|ناشئة|الجيل|الفتية|kids|children|youth|\bteens?\b",
    "fiqh": (
        r"فقه|احكام|فتاو|فتوي|عبادات|صلاة|الصلاه|الطهارة|الوضوء|الصوم|الصيام|الحج|العمرة|الزكاة"
        r"|المعاملات|الصائم|زاد المستقنع|دليل الطالب|مختصر المقنع|منهج السالكين"
        r"|الاضحية|الاضاحي"
        r"|fiqh|worship|prayer|salah|zakah|zakat|fasting|hajj|umrah|fatwa|halal|haram|janazah|islamic economy"),
    "heart": (
        r"تزكية|قلوب|القلب|الاخلاق|التوبة|الصبر|اداب|اذكار|الدعاء|السالكين|تائية"
        r"|heart|manners|character|spiritual|repentance|tazki|patience|supplication|fortress of the muslim"),
    "books": (
        r"كتاب|كتب|طالب العلم|طلب العلم|العلمية|منظومة|متن |العلوم|الاجرومية|الفية ابن مالك|النحو|بلاغة"
        r"|book|knowledge|student|grammar"),
}


def normalize(title):
    text = unicodedata.normalize("NFKD", title.casefold()).replace("ـ", "").replace("ى", "ي")
    return "".join(ch for ch in text if not unicodedata.combining(ch))


def noise(title, *, playlist=False):
    text = normalize(title)
    # إعلان also occurs in ordinary lesson titles (e.g. announcing a prayer).
    return (CONTACT.search(text) or PROMO.search(text) or OFFTOPIC.search(text)
            or (playlist and ("اعلان" in text or OFFTOPIC_LIST.search(text))))


def category(title):
    text = normalize(title)
    for key, pattern in STRONG:
        if re.search(pattern, text):
            return key
    return next((key for key, pattern in TOPICS.items() if re.search(pattern, text)), "lectures")


def excluded(recipe):
    """Playlist IDs a human removed from this scholar (off-topic, entertainment, news)."""
    return {item["id"] for item in recipe.get("exclude", [])}


def categorize(recipe, pid, title):
    """Per-playlist override from the recipe first, then the title rules."""
    return recipe.get("categoryOverrides", {}).get(pid) or category(title)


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
        # Late scholars: the app adds a localized «رحمه الله» after the name, so never put it in "name".
        require(r.get("deceased", False) in (True, False), f"{sid}: deceased must be true or false")
        require(not any("رحمه الله" in r["name"][lang] for lang in ("ar", "en")), f"{sid}: honorific in name")
        for field in ("name", "title", "specialty"):
            require(all(valid_title(r[field][lang]) for lang in ("ar", "en")), f"{sid}: {field}")
        if sid == "huwayni":
            require(r["source"] == "heweny-library.json", "Wrong legacy catalog")
        else:
            match = CHANNEL_URL.fullmatch(r["channelPlaylistsUrl"])
            require(match and match[1] in r["channels"].values(), f"{sid}: invalid discovery URL")
            seen = set()
            for item in r["playlists"]:
                pid = item["id"]
                channel = r["channels"][item["source"]]
                require(re.fullmatch(r"UC[A-Za-z0-9_-]{22}", channel), f"{sid}: bad channel")
                require(PLAYLIST.fullmatch(pid) and pid not in seen, f"{sid}: bad playlist {pid}")
                require(item["c"] in CATEGORIES and valid_title(item["t"]), f"{sid}: {pid}")
                seen.add(pid)
            require(seen, f"{sid}: empty recipe")
            for item in r.get("exclude", []):
                require(PLAYLIST.fullmatch(item["id"]) and item["id"] not in seen and valid_title(item["why"]),
                        f"{sid}: bad exclude entry {item.get('id')}")
            for pid, cat in r.get("categoryOverrides", {}).items():
                require(PLAYLIST.fullmatch(pid) and cat in CATEGORIES, f"{sid}: bad category override {pid}")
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


def extract(recipe, url):
    # Python equivalent of yt-dlp --flat-playlist -J. Never download media.
    from yt_dlp import YoutubeDL
    from yt_dlp.utils import DownloadError

    options = {
        "extract_flat": True, "quiet": True, "cachedir": False, "no_warnings": True,
        "socket_timeout": 25, "extractor_retries": 3,
        "extractor_args": {"youtube": {"lang": [recipe["lang"]]}},
    }
    for attempt in range(3):
        try:
            with YoutubeDL(options) as ydl:
                return ydl.extract_info(url, download=False)
        except DownloadError as exc:
            if attempt == 2:
                raise ValueError(f"Could not refresh {url}: {exc}") from exc
            time.sleep(2 ** (attempt + 1))


def discover(recipe):
    url = recipe["channelPlaylistsUrl"]
    owner = CHANNEL_URL.fullmatch(url)[1]
    source = next(k for k, v in recipe["channels"].items() if v == owner)
    data = extract(recipe, url)
    require(data["id"] == owner and data.get("channel_id") == owner and data["entries"],
            f"{recipe['id']}: wrong or empty channel")
    seen = {item["id"] for item in recipe["playlists"]} | excluded(recipe)
    extra = []
    for entry in data["entries"]:
        if not entry or not valid_title(entry.get("title")):
            continue
        pid = entry.get("id") or ""
        title = " ".join(entry["title"].split())
        if pid in seen or not PLAYLIST.fullmatch(pid) or noise(title, playlist=True):
            continue
        seen.add(pid)
        extra.append({"id": pid, "source": source, "t": title, "c": categorize(recipe, pid, title)})
    print(f"{recipe['id']}: {len(data['entries'])} on channel, {len(extra)} candidates", flush=True)
    return extra


def fetch(recipe, item, pinned):
    pid = item["id"]
    owner = recipe["channels"][item["source"]]
    data = extract(recipe, "https://www.youtube.com/playlist?list=" + pid)
    require(data["id"] == pid, f"{pid}: playlist ID changed")
    if not pinned and (not data["entries"] or data.get("channel_id") != owner):
        return None  # Channels also display saved playlists owned by others.
    require(data.get("channel_id") == owner, f"{pid}: publisher changed")
    episodes = []
    clips = 0
    seen = set()
    for entry in data["entries"]:
        if not entry or not valid_title(entry.get("title")):
            continue
        if not pinned and noise(entry["title"]):
            continue
        if entry.get("availability") not in (None, "public", "unlisted"):
            continue
        if entry.get("live_status") in ("is_upcoming", "is_live"):
            continue
        vid = entry["id"]
        require(VIDEO.fullmatch(vid), f"{pid}: invalid video ID")
        # Co-published videos sometimes have no individual channel ID.
        if entry.get("channel_id") not in (None, owner):
            require(not pinned, f"{pid}: unexpected uploader for {vid}")
            continue
        if vid not in seen:
            seen.add(vid)
            if 0 < (entry.get("duration") or 0) < 600:
                clips += 1
            episodes.append({"id": vid, "t": " ".join(entry["title"].split())})
    if not pinned and len(episodes) < 2:
        return None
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
    row = {"id": pid, "t": item["t"], "c": item["c"], "n": len(episodes), "o": 1, "e": episodes}
    if not pinned:
        row["clips"] = clips * 2 > len(episodes)
    return row


def categories(recipe, lists):
    keys = dict.fromkeys(item["c"] for item in lists)
    language = 0 if recipe["lang"] == "ar" else 1
    return [{"id": key, "t": CATEGORIES[key][language]} for key in keys]


def recent(entries, limit):
    # Flat metadata lacks reliable publication dates. Numbered series often
    # run oldest first. Keep their last lessons in the original playback order.
    if len(entries) <= limit:
        return entries
    first, last = (re.match(r"\D{0,4}(\d+)", e["t"]) for e in (entries[0], entries[-1]))
    if first and last and int(first[1]) < int(last[1]):
        return entries[-limit:]
    return entries[:limit]


def fit_catalog(doc, extra):
    # Keep every eligible playlist, and keep full lectures in preference to
    # collections of short clips. Never shorten pinned series.
    clips = {row["id"] for row in extra if row.pop("clips")}
    originals = {row["id"]: row["e"] for row in extra}
    for row in extra:
        if row["n"] >= 3000:
            row["e"] = recent(row["e"], 300)
            row["n"] = len(row["e"])

    def fits():
        raw = pack(doc)
        return len(raw) < 1_500_000 and len(gzip.compress(raw, compresslevel=6, mtime=0)) < 300_000

    if fits():
        return

    # Find the largest common allowance that fits. Preserve at least two
    # episodes per series. Fall back to limiting full series only if needed.
    for rows in ([row for row in extra if row["id"] in clips], extra):
        if not rows:
            continue
        upper = max(row["n"] for row in rows)
        lower = 2

        def apply_limit(limit):
            for row in rows:
                entries = originals[row["id"]]
                row["e"] = recent(entries, min(limit, 300) if len(entries) >= 3000 else limit)
                row["n"] = len(row["e"])

        while lower < upper:
            mid = (lower + upper + 1) // 2
            apply_limit(mid)
            if fits():
                lower = mid
            else:
                upper = mid - 1
        apply_limit(lower)
        if fits():
            break
    trimmed = sum(row["n"] < len(originals[row["id"]]) for row in extra)
    print(f"{doc['scholar']}: limited {trimmed} large series to fit catalog budget", flush=True)


def assemble(recipe, pinned, extra):
    # Give overlapping videos to the pinned lessons, then to specific series
    # before large compilations. Keep channel order for display and playback.
    used = {e["id"] for row in pinned for e in row["e"]}
    for row in sorted(extra, key=lambda row: row["n"]):
        entries = [e for e in row["e"] if e["id"] not in used]
        if len(entries) < 2:
            row["n"] = 0
            continue
        row["e"], row["n"] = entries, len(entries)
        used.update(e["id"] for e in entries)
    extra = [row for row in extra if row["n"]]
    lists = pinned + extra
    lang = recipe["lang"]
    doc = {"v": 1, "scholar": recipe["id"], "lang": lang, "t": recipe["title"][lang],
           "cats": categories(recipe, lists), "lists": lists}
    fit_catalog(doc, extra)
    return doc


def build(recipe):
    if recipe["id"] == "huwayni":
        return migrate(recipe)
    items = recipe["playlists"]
    candidates = discover(recipe)
    with ThreadPoolExecutor(max_workers=6) as pool:
        pinned = list(pool.map(lambda item: fetch(recipe, item, True), items))
        extra = []
        for i, row in enumerate(pool.map(lambda item: fetch(recipe, item, False), candidates), 1):
            if row:
                extra.append(row)
            if i % 50 == 0:
                print(f"{recipe['id']}: fetched {i}/{len(candidates)} candidates", flush=True)
    return assemble(recipe, pinned, extra)


def check_other_sources(doc):
    """The "x" part: lessons that are not on YouTube. Old versions of the app ignore it."""
    x = doc.get("x")
    if x is None:
        return
    require(x["v"] == 1, "x: version")
    base = {e["id"] for row in doc["lists"] for e in row["e"]}
    entries = [e for row in x["lists"] for e in row["e"]] + [e for add in x["add"].values() for _, e in add]
    others = [e["id"] for e in entries if "s" in e]
    require(len(others) == len(set(others)), "x: repeated lesson")
    for e in entries:
        if "s" in e:
            require(OTHER_SOURCE.fullmatch(e["id"]) and e["s"] in x["src"] and e["u"] and valid_title(e["t"]), f"x: {e['id']}")
        else:
            require(e["id"] in x["move"] and e["id"] in base, f"x: {e['id']} stands in two places")
    require(all(s["base"].startswith("https://") for s in x["src"].values()), "x: insecure source")
    require(set(x["add"]) <= {row["id"] for row in doc["lists"]}, "x: unknown list")


def inspect(recipe, raw):
    sid, lang = recipe["id"], recipe["lang"]
    require(len(raw) < MAX_BYTES, f"{sid}: {len(raw)} bytes exceeds catalog budget")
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
        require((OWN_LIST if sid == "huwayni" else PLAYLIST).fullmatch(pid) and valid_title(row["t"]),
                f"{sid}: invalid playlist {pid}")
        require(row["c"] in topics and row["o"] in (0, 1), f"{pid}: category or order")
        entries = row["e"]
        require(entries and len(entries) == row["n"], f"{pid}: episode count")
        require(len({e["id"] for e in entries}) == len(entries), f"{pid}: duplicate video")
        for e in entries:
            require(VIDEO.fullmatch(e["id"]) and valid_title(e["t"]), f"{pid}: invalid episode")
        total += len(entries)
    used = {row["c"] for row in lists}
    if sid == "huwayni":
        require(doc == migrate(recipe), "Catalog differs from its source file")
        # A lesson that belongs to two series stands in both; never twice in one, nor among singles or clips too.
        require(all(len({e["id"] for e in row["e"]}) == row["n"] for row in lists), f"{sid}: repeated video")
        series = [row for row in lists if not row["id"].startswith(("singles-", "clips-"))]
        whole = {e["id"] for row in series for e in row["e"]}
        others = [e["id"] for row in lists if row not in series for e in row["e"]]
        require(len(set(others)) == len(others) and not whole & set(others), f"{sid}: a lesson stands in two sections")
        lessons = sum(row["n"] for row in lists if row["c"] != "clips")
        # The export prints these numbers. A damaged or half-written file must not pass.
        require([len(series), lessons, total] == recipe["expected"], f"{sid}: {len(series)}, {lessons}, {total}")
        check_other_sources(doc)
        for e in doc.get("videos", []):
            require(VIDEO.fullmatch(e["id"]) and valid_title(e["t"]) and e["c"] in topics,
                    "Invalid standalone video")
    else:
        require(doc["cats"] == categories(recipe, lists), f"{sid}: category mismatch")
        pinned = len(recipe["playlists"])
        require(len({e["id"] for row in lists for e in row["e"]}) == total,
                f"{sid}: repeated video across playlists")
        require(not excluded(recipe) & {row["id"] for row in lists}, f"{sid}: excluded playlist present")
        for row in lists[pinned:]:
            require(row["n"] >= 2 and not noise(row["t"], playlist=True) and
                    row["c"] == categorize(recipe, row["id"], row["t"]) and
                    not any(noise(e["t"]) for e in row["e"]),
                    f"{sid}: invalid discovery {row['id']}")
        for row, item in zip(lists, recipe["playlists"]):
            if "include" in item:
                require([e["id"] for e in row["e"]] == item["include"], f"{sid}: wrong selection")
        require([{k: row[k] for k in ("id", "c", "t")} for row in lists[:pinned]] ==
                [{k: row[k] for k in ("id", "c", "t")} for row in recipe["playlists"]],
                f"{sid}: playlists differ from recipe")
    require(used == set(topics), f"{sid}: unused category")
    meta = {k: recipe[k] for k in ("id", "lang", "name", "title", "specialty", "accent", "bundled")}
    if recipe.get("deceased"):
        meta["deceased"] = True
    portrait = recipe["portrait"]
    require(re.fullmatch(r"assets/img/scholars/[a-z0-9-]{2,40}\.(webp|png|jpe?g)", portrait),
            f"{sid}: invalid portrait path")
    path = TOOLS.parent / "app" / portrait
    require(path.is_file() and path.stat().st_size > 0, f"{sid}: missing or empty portrait")
    meta["portrait"] = portrait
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
    counts = {"lists": len(lists), "episodes": total}
    if sid == "huwayni":  # Say how many series and whole lessons there are; clips are not lessons.
        counts = {"lists": len(series), "episodes": lessons}
    if recipe.get("revision"):
        meta["revision"] = recipe["revision"]
    meta.update(langs=[lang], topics=topics, counts=counts,
                catalog=sid + ".json", sha256=hashlib.sha256(raw).hexdigest())
    if sid == "huwayni":
        meta.update(radio=doc["radio"], books=doc["books"])
    print(f"{sid}: {len(lists)} playlists, {total} episodes, {len(raw)} bytes", flush=True)
    return meta


def refilter(recipe, raw):
    """Apply the current recipe and filtering rules to a saved catalog without going online:
    drop excluded/off-topic discovered playlists and episodes, re-categorize, keep order."""
    doc = json.loads(raw)
    items = recipe["playlists"]
    pinned, extra = doc["lists"][:len(items)], doc["lists"][len(items):]
    for row, item in zip(pinned, items):
        row["c"] = item["c"]
    kept = []
    drop = excluded(recipe)
    for row in extra:
        if row["id"] in drop or noise(row["t"], playlist=True):
            print(f"{recipe['id']}: removed playlist {row['id']} {row['t']}", flush=True)
            continue
        episodes = [e for e in row["e"] if not noise(e["t"])]
        for e in row["e"]:
            if e not in episodes:
                print(f"{recipe['id']}: removed episode {e['id']} {e['t']}", flush=True)
        if len(episodes) < 2:
            print(f"{recipe['id']}: removed playlist {row['id']} (fewer than 2 episodes left)", flush=True)
            continue
        cat = categorize(recipe, row["id"], row["t"])
        if cat != row["c"]:
            print(f"{recipe['id']}: {row['t']}: {row['c']} -> {cat}", flush=True)
        row.update(c=cat, e=episodes, n=len(episodes))
        kept.append(row)
    doc["lists"] = pinned + kept
    doc["cats"] = categories(recipe, doc["lists"])
    return pack(doc)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--all", action="store_true", help="Refresh all recipes")
    mode.add_argument("--scholar", metavar="ID", help="Refresh one recipe and its index entry")
    mode.add_argument("--reindex", action="store_true", help="Rebuild index.json from local catalogs only")
    mode.add_argument("--refilter", action="store_true",
                      help="Offline: apply exclusions, off-topic filters and category rules to the saved catalogs")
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
        elif args.refilter and r["id"] != "huwayni":
            updates[path] = refilter(r, path.read_bytes())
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
            if not path.exists() or path.read_bytes() != data:
                path.write_bytes(data)
        index.write_bytes(raw)
    print(f"OK: {len(scholars)} scholars, index.json {len(raw)} bytes")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, TypeError, OSError, ImportError) as exc:
        raise SystemExit(f"Scholar library: {exc}") from exc
