#!/usr/bin/env python3
"""Write the newest lessons of the app's YouTube channels to one small JSON file.

Only a rooted LG TV has a companion that can read YouTube's channel feeds. Every other edition reads this file,
which .github/workflows/latest-videos.yml publishes on the "latest-videos" branch every few hours.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import re
import urllib.request
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
PUBLISHED = "https://raw.githubusercontent.com/Islamicdevcoder/islamic-tv-os/latest-videos/latest.json"
FEED = "https://www.youtube.com/feeds/videos.xml?channel_id="
NS = {"a": "http://www.w3.org/2005/Atom", "yt": "http://www.youtube.com/xml/schemas/2015"}
VIDEO = re.compile(r"[\w-]{11}", re.ASCII)
# A channel that broadcasts all day lists its broadcast as a new video. It belongs in Live.
BROADCAST = re.compile("البث المباشر لقناة")


def download(url):
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0", "Cache-Control": "no-cache"})
    with urllib.request.urlopen(request, timeout=20) as response:
        return response.read(4 * 1024 * 1024)


def channels():
    """The channels the app lists, in its order."""
    source = (ROOT / "app/js/data.js").read_text(encoding="utf-8")
    return list(dict.fromkeys(re.findall(r'"channelId": "(UC[\w-]{22})"', source)))


def audio_policy():
    source = (ROOT / "server/companion.js").read_text(encoding="utf-8")
    return re.compile(re.search(r"const BLOCKED_AUDIO_RE = /(.+)/i;", source)[1], re.I)


def parse(feed, channel, blocked):
    """Lessons, newest first. Shorts are left out unless the channel has nothing else."""
    lessons, shorts = [], []
    for entry in ET.fromstring(feed).findall("a:entry", NS):
        text = lambda name: (entry.findtext(name, "", NS) or "").strip()
        link = entry.find("a:link", NS)
        row = {"id": text("yt:videoId"), "title": " ".join(text("a:title").split())[:200],
               "channelId": channel, "published": text("a:published")}
        if VIDEO.fullmatch(row["id"]) and row["title"] and row["published"] and not blocked.search(row["title"]) \
                and not BROADCAST.search(row["title"]):
            (shorts if link is not None and "/shorts/" in link.get("href", "") else lessons).append(row)
    return sorted(lessons or shorts, key=lambda row: row["published"], reverse=True)


def round_robin(lists):
    """One video of each channel in turn, like the companion, so a busy channel does not fill the page."""
    return [rows[i] for i in range(max(map(len, lists), default=0)) for rows in lists if i < len(rows)]


def build(previous, fetch=download):
    blocked = audio_policy()

    def one(channel):
        try:
            return parse(fetch(FEED + channel), channel, blocked), ""
        except Exception as error:  # one channel that does not answer keeps the videos it had
            return [row for row in previous if row["channelId"] == channel], f"{channel}: {error}"

    with ThreadPoolExecutor(4) as pool:
        results = list(pool.map(one, channels()))
    return round_robin([rows for rows, _ in results]), [error for _, error in results if error]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path)
    out = parser.parse_args().out
    try:
        previous = json.loads(download(PUBLISHED))["videos"]
    except Exception as error:
        print(f"No earlier list: {error}")
        previous = []
    videos, errors = build(previous)
    for error in errors:
        print(f"::warning::{error}")
    if not videos:
        raise SystemExit("No channel answered")
    changed = videos != previous
    if changed:
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps({"v": 1, "videos": videos}, ensure_ascii=False, separators=(",", ":")) + "\n",
                       encoding="utf-8", newline="\n")
    print(f"{len(videos)} videos from {len(channels()) - len(errors)} channels" + ("" if changed else ", nothing new"))


if __name__ == "__main__":
    main()
