#!/usr/bin/env python3
"""Reject new dark literals outside the three theme stylesheets and themes.js, whose main colours must match them."""
from collections import Counter
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
THEMES = {"theme.css", "theme-emerald-kiswah.css", "theme-sand-teal.css"}
ALLOW = Path(__file__).with_name("qa_theme_allowlist.txt")
LITERAL = re.compile(
    r"#[a-f\d]{3,4}\b|#[a-f\d]{6}(?:[a-f\d]{2})?\b|(?:rgb|hsl)a?\([^()]+\)|"
    r"(?<![\w-])(?:black|navy|midnightblue|darkblue|darkslateblue|darkslategr[ae]y|"
    r"darkgreen|darkred|maroon|indigo|purple|teal|darkcyan)(?![\w-])", re.I)
COMMENT = re.compile(r"/\*.*?\*/", re.S)


def dark(token):
    if token.startswith("#"):
        h = token[1:]
        if len(h) in (3, 4):
            h = "".join(c * 2 for c in h)
        rgb = bytes.fromhex(h[:6])
        return sum(v * w for v, w in zip(rgb, (.21, .72, .07))) < 105
    if "(" not in token:
        return True
    parts = re.split(r"[\s,/]+", token.split("(", 1)[1].strip(" )"))
    try:
        if token.startswith("hsl"):
            return float(parts[2].rstrip("%")) < 42
        rgb = [float(x.rstrip("%")) * (2.55 if x.endswith("%") else 1) for x in parts[:3]]
        return len(rgb) == 3 and sum(v * w for v, w in zip(rgb, (.21, .72, .07))) < 105
    except (IndexError, ValueError):
        return False  # Runtime components such as calc() and custom properties.


def observations():
    for kind in ("css", "js"):
        for path in sorted((ROOT / "app" / kind).rglob("*." + kind)):
            if path in (ROOT / "app/js/themes.js", *(ROOT / "app/css" / name for name in THEMES)):
                continue
            text = COMMENT.sub(lambda m: "\n" * m[0].count("\n"), path.read_text(encoding="utf-8"))
            for match in LITERAL.finditer(text):
                pos = match.start()
                start = text.rfind("\n", 0, pos) + 1
                token = match[0].lower()
                if not dark(token):
                    continue
                if kind == "css":
                    brace = text.rfind("{", 0, pos)
                    if brace < 0 or text.rfind("}", 0, pos) > brace:
                        continue
                    selector = text[max(text.rfind("}", 0, brace), text.rfind("{", 0, brace)) + 1:brace]
                    context = " ".join(selector.split())
                else:
                    prefix = text[start:pos].strip()
                    if prefix.startswith("//"):
                        continue
                    # Named colors also occur in translations and theme IDs.
                    if token.isalpha() and not re.search(r"color|background|style|fill|stroke|shadow|border", prefix, re.I):
                        continue
                    context = "inline"
                token = " ".join(token.split())
                key = f"{path.relative_to(ROOT).as_posix()} | {context} | {token}"
                yield key, text.count("\n", 0, pos) + 1


def theme_list():
    """app/js/themes.js names each theme's background, card and gold: the same as --navy-950, --navy-850 and --gold."""
    css = "\n".join(COMMENT.sub("", (ROOT / "app/css" / name).read_text(encoding="utf-8")) for name in sorted(THEMES))
    js = (ROOT / "app/js/themes.js").read_text(encoding="utf-8")
    default = re.search(r"DEFAULT: '([\w-]+)'", js)[1]
    wrong = 0
    for theme, colours in re.findall(r"\{ id: '([\w-]+)'.*?\n\s*(bg:.*?), swatch", js):
        selector = ":root" if theme == default else f'html[data-theme="{theme}"]'
        block = next(b for b in re.findall(re.escape(selector) + r"\s*\{([^}]*)\}", css) if "--navy-950:" in b)
        for name, token in (("bg", "--navy-950"), ("card", "--navy-850"), ("gold", "--gold")):
            ours = re.search(name + r": '(#\w{6})'", colours)[1]
            theirs = re.search(token + r":\s*(#\w{6})", block)[1]
            if ours.lower() != theirs.lower():
                print(f"app/js/themes.js: {theme} {name} is {ours}, but {token} is {theirs}")
                wrong += 1
    return wrong


def main():
    allowed = Counter()
    for line in ALLOW.read_text(encoding="utf-8").splitlines():
        if line and not line.startswith("#"):
            context, tokens = line.rsplit(" | ", 1)
            allowed.update(f"{context} | {token}" for token in tokens.split("; "))
    failed = theme_list()
    for key, line in observations():
        if allowed[key]:
            allowed[key] -= 1
        else:
            print(f"{key} (line {line}) - use a theme variable")
            failed += 1
    print(f"Theme lint: {failed} new, {sum(allowed.values())} removable exceptions")
    return int(bool(failed))


if __name__ == "__main__":
    raise SystemExit(main())
