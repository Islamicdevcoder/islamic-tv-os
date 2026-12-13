"""Build the 30 s Islamic TV OS portrait film without intermediate media files.

Requires FFmpeg with libx264, Pillow, numpy, opencv-python, fonttools and
uharfbuzz. Uses installed Amiri Bold, Georgia and Segoe UI (or DejaVu).
Optional --mobile-dir points at the mobile QA captures. Without private
artwork, the tracked gallery supplies the screens. Al-Husary verses absent
from showcase-video are read from the app's EveryAyah source over HTTPS.
"""
import argparse
import json
import math
from pathlib import Path
import re
import subprocess

import cv2
from fontTools.pens.basePen import BasePen
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps
import uharfbuzz as hb


ROOT = Path(__file__).resolve().parents[1]
GALLERY = ROOT / "docs/gallery"
SHARED = ROOT / "showcase-shared-assets/tv"
AUDIO = ROOT / "showcase-video/assets/audio"
OUTPUT = ROOT / "dist/Islamic-TV-OS-Reel-30s.mp4"
W, H, FPS, DURATION = 1080, 1920, 30, 30
GOLD, CREAM = "#E2C17A", "#FFF5DC"
cv2.setNumThreads(4)


def font_file(*names):
    for name in names:
        try:
            return ImageFont.truetype(name, 20).path
        except OSError:
            continue
    raise RuntimeError("Install a font from " + ", ".join(names))


SERIF = font_file("georgia.ttf", "DejaVuSerif.ttf")
SANS = font_file("seguisb.ttf", "DejaVuSans.ttf")
ARABIC = hb.Font(hb.Face(Path(font_file("Amiri-Bold.ttf", "NotoNaskhArabic-Bold.ttf",
                                       "DejaVuSans.ttf")).read_bytes()))


class Outline(BasePen):
    """Flatten the shaped font outlines into a supersampled coverage mask."""

    def __init__(self):
        super().__init__(None)
        self.paths = []

    def _moveTo(self, pt):
        self.paths.append([pt])

    def _lineTo(self, pt):
        self.paths[-1].append(pt)

    def _qCurveToOne(self, control, end):
        start = self.paths[-1][-1]
        for i in range(1, 11):
            t = i / 10
            self._lineTo(tuple((1-t)**2*a + 2*t*(1-t)*b + t*t*c
                               for a, b, c in zip(start, control, end)))

    def _curveToOne(self, c1, c2, end):
        start = self.paths[-1][-1]
        for i in range(1, 15):
            t = i / 14
            self._lineTo(tuple((1-t)**3*a + 3*t*(1-t)**2*b + 3*t*t*(1-t)*c + t**3*d
                               for a, b, c, d in zip(start, c1, c2, end)))


def arabic_mask(text, size, limit):
    buf = hb.Buffer()
    buf.add_str(text)
    buf.guess_segment_properties()
    hb.shape(ARABIC, buf)
    glyphs, x = [], 0
    for info, p in zip(buf.glyph_infos, buf.glyph_positions):
        if not info.codepoint:
            raise ValueError("Arabic font missing glyph in " + text)
        pen = Outline()
        ARABIC.draw_glyph_with_pen(info.codepoint, pen)
        if pen.paths:
            glyphs.append([np.asarray(path) * [1, -1] + [x+p.x_offset, -p.y_offset]
                           for path in pen.paths])
        x += p.x_advance
    all_pts = np.vstack([path for group in glyphs for path in group])
    lo, hi = all_pts.min(axis=0), all_pts.max(axis=0)
    scale = min(size / ARABIC.face.upem, limit / (hi[0]-lo[0]))
    w, h = np.ceil((hi-lo)*scale).astype(int) + 2
    pixels = np.zeros((h*4, w*4), np.uint8)
    for group in glyphs:
        cv2.fillPoly(pixels, [np.rint((path-lo)*scale*4+4).astype(np.int32)
                              for path in group], 255)
    return Image.fromarray(cv2.resize(pixels, (int(w), int(h)), interpolation=cv2.INTER_AREA))


def english_mask(text, size, limit, font, spacing):
    face = ImageFont.truetype(font, size*3)
    track = spacing * 3
    length = face.getlength(text) + len(text)*track
    mask = Image.new("L", (int(length+size*3), size*6))
    draw = ImageDraw.Draw(mask)
    if track:
        x = size
        for ch in text:
            draw.text((x, size*3), ch, font=face, anchor="ls", fill=255)
            x += face.getlength(ch)+track
    else:
        draw.text((size, size*3), text, font=face, anchor="ls", fill=255)
    mask = mask.crop(mask.getbbox())
    w = min(limit, round(mask.width/3))
    return mask.resize((w, round(w*mask.height/mask.width)), Image.Resampling.LANCZOS)


def label(canvas, text, y, size, color=CREAM, limit=888, font=SANS, spacing=0, x=540):
    arabic = ord(text[0]) > 0x600
    mask = (arabic_mask(text, size, limit) if arabic else
            english_mask(text, size, limit, font, spacing))
    xy = (x-mask.width//2, y-mask.height//2)
    if arabic:
        fade = np.linspace([255, 242, 196], [223, 181, 100], mask.height)
        color = Image.fromarray(fade.astype(np.uint8)[:, None]).resize(mask.size)
        shadow = ImageOps.expand(mask, 18).filter(ImageFilter.GaussianBlur(7))
        canvas.paste("#04141B", (xy[0]-18, xy[1]-13), shadow)
    canvas.paste(color, xy, mask)


def star(x, y, r, ratio=0.54):
    return [(x+math.sin(i*math.pi/8)*r*(ratio if i%2 else 1),
             y+math.cos(i*math.pi/8)*r*(ratio if i%2 else 1)) for i in range(16)]


def architecture():
    # A continuous, symmetric pointed arch, with the geometric screen outside it.
    y, x = np.ogrid[:H, :W]
    radius = ((x-540)/546)**2 + ((y-870)/990)**2
    glow = np.exp(-radius*1.2)
    outside = np.array([7, 26, 34]) + glow[..., None]*[9, 39, 42]
    inside = np.array([5, 21, 30]) + glow[..., None]*[9, 23, 24]
    inside += np.exp(-((y-1150)/410)**2)[..., None]*[1, 26, 23]
    inside += np.exp(-((y-1505)/145)**2)[..., None]*[28, 20, 7]
    pattern = Image.new("L", (W*2, H*2))
    pen = ImageDraw.Draw(pattern)
    for cy in range(0, H*2+260, 256):
        for cx in range(0, W*2+256, 256):
            for angle in (0, math.pi/4):
                pts = [(cx+138*math.sin(angle+i*math.pi/2),
                        cy+138*math.cos(angle+i*math.pi/2)) for i in range(4)]
                pen.polygon(pts, outline=255, width=2)
            pen.polygon(star(cx, cy, 74, .765), outline=212, width=2)
            pen.polygon(star(cx+128, cy+128, 56, .765), outline=245, width=2)
    pat = np.asarray(pattern.resize((W, H), Image.Resampling.LANCZOS))[:, :, None]/255
    outside += pat*[29, 25, 13]
    inside += pat*[9, 9, 4]*np.clip(radius[..., None], 0, 1)
    arch = Image.new("L", (W*2, H*2))
    def contour(inset):
        t = np.linspace(0, 1, 260)
        xx = (540-inset)*(1-(1-t)**2)
        yy = 52+inset+368*t+120*t**4
        right = [(round((540+a)*2), round(b*2)) for a, b in zip(xx, yy)]
        right.append((2*(W-inset), H*2))
        return [(W*2-a, b) for a, b in right[::-1]]+right
    ImageDraw.Draw(arch).polygon(contour(40), fill=255)
    alpha = np.asarray(arch.resize((W, H)))[:, :, None]/255
    arr = inside*alpha + outside*(1-alpha)
    arch.paste(0, (0, 0, W*2, H*2))
    pen = ImageDraw.Draw(arch)
    for inset, value, weight in [(18, 80, 2), (29, 100, 2), (40, 230, 5),
                                  (48, 142, 2), (64, 68, 2)]:
        pen.line(contour(inset), fill=value, width=weight, joint="curve")
    rail = np.asarray(arch.resize((W, H), Image.Resampling.LANCZOS)).astype(float)/255
    rail *= np.clip(1.03-y/1670, 0, 1)
    arr += (rail + cv2.GaussianBlur(rail, (0, 0), 9)*1.6)[..., None]*[248, 197, 109]
    # A little stable grain keeps the gradients clean after the YUV conversion.
    arr += np.random.default_rng(7).normal(0, 0.84, (H, W, 1))
    canvas = Image.fromarray(np.uint8(np.clip(arr, 0, 255)))
    ornament = Image.new("RGBA", (W*2, H*2))
    pen = ImageDraw.Draw(ornament)
    for offset, length in [(64, 174), (125, 111)]:
        for cx in [offset, W-offset]:
            pen.line((2*cx, 0, 2*cx, 2*length), (226, 193, 122, 135), 2)
            pen.polygon(star(cx*2, length*2, 25, .75), outline=GOLD, width=2)
            pen.polygon(star(cx*2, length*2, 13), fill=GOLD)
    # Crescent and star above the wordmark.
    pen.ellipse((1014, 326, 1146, 458), fill=GOLD)
    pen.ellipse((1040, 305, 1157, 422), fill=(0, 0, 0, 0))
    pen.polygon(star(1113, 365, 19), fill=CREAM)
    for a, b in [(204, 316), (764, 876)]:
        pen.line((2*a, 552, 2*b, 552), fill=(226, 193, 122, 160), width=2)
        end = b if a < 540 else a
        pen.polygon(star(end*2, 552, 12, .75), fill=GOLD)
    canvas.paste(Image.alpha_composite(canvas.convert("RGBA"),
                                       ornament.resize((W, H), Image.Resampling.LANCZOS)))
    label(canvas, "ISLAMIC TV OS", 275, 33, GOLD, 390, SANS, 9)
    return canvas


def skyline(base):
    # Receding domes, minarets and a glimmer of reflected light on the water.
    rng = np.random.default_rng(14)
    horizon = 1640
    layer = Image.new("RGBA", (W*2, 600))
    d = ImageDraw.Draw(layer)
    for level, color in enumerate(["#173C40", "#0D2A32", "#071C25"]):
        offset = level*32
        for x in range(-5, W*2, 54):
            y = int(rng.integers(424, 498))+offset
            d.rectangle((x, y, x+60, 599), fill=color)
            if rng.random() < .35:
                d.pieslice((x, y-30, x+60, y+30), 180, 360, fill=color)
        for center, width in [(170, 99), (640, 124), (1080, 160), (1490, 88), (1950, 113)]:
            cx, cy = center+int(rng.integers(-120, 120)), 437+offset
            r = width - 32*level
            if level == 1 and center == 1080:
                cx, r, cy = 1080, 162, 438
            d.rectangle((cx-r, cy, cx+r, 599), fill=color)
            d.pieslice((cx-r, cy-r, cx+r, cy+r), 180, 360, fill=color)
            d.line((cx, cy-r+4, cx, cy-r-29), fill=color, width=4)
            d.ellipse((cx-5, cy-r-21, cx+5, cy-r-11), fill=color)
            if level == 1:
                for direction in [-1, 1]:
                    mx, my = cx+direction*(r+40), cy-r-49
                    d.rectangle((mx-10, my, mx+10, 599), fill=color)
                    d.polygon([(mx-12, my), (mx, my-72), (mx+12, my)], fill=color)
                    for dy in (28, 87):
                        d.rectangle((mx-17, my+dy, mx+17, my+dy+9), fill=color)
                        d.rectangle((mx-4, my+dy-17, mx+4, my+dy-4), fill=GOLD)
            for j in range(cx-r+12, cx+r, 24):
                if rng.random() > .5:
                    d.rounded_rectangle((j, cy+12, j+7, cy+30), 3, fill="#AE9565")
    top = horizon-300
    base.paste(Image.alpha_composite(base.crop((0, top, W, horizon)).convert("RGBA"),
                                     layer.resize((W, 300), Image.Resampling.LANCZOS)), (0, top))
    water = np.asarray(base)[horizon-280:horizon][::-1].copy()
    for i in range(len(water)):
        water[i] = np.roll(water[i], int(rng.normal(0, 1+i*.14)), axis=0)
    reflection = cv2.GaussianBlur(water, (15, 3), 4)
    factor = np.linspace(.8, 0, len(water))[:, None, None]
    base.paste(Image.fromarray(np.uint8(reflection*factor+[5, 17, 25]*(1-factor))), (0, horizon))
    return base


def screens(folder):
    def load(name, backup):
        if name and name.is_file():
            with Image.open(name) as im:
                return im.convert("RGB")
        return backup

    def gallery(n, box):
        with Image.open(next(GALLERY.glob(f"{n:02d}-*.webp"))) as im:
            return im.crop(box).convert("RGB")

    def mobile(name, backup):
        return load(folder/name if folder else None, backup)

    home = mobile("16_desktop_1920x1080_dark_ar.png",
                  load(SHARED/"tv_home_v45.png", gallery(1, (114, 42, 1166, 630))))
    spread = load(SHARED/"tv_mushaf_spread.png", None)
    # The gallery is pre-composited. Isolate the original screen in each panel.
    page = spread.crop((960, 105, 1507, 964)) if spread else gallery(2, (482, 137, 725, 519))
    return dict(
        home=home,
        arch=home.crop(tuple(round(v*n) for v, n in zip((.675, .085, .977, .898), home.size*2))),
        board=mobile("15_masjid_390_ar.png", gallery(4, (49, 68, 704, 441))),
        mushaf=page,
        reading=mobile("11_reading_mode_390_ar.png", gallery(3, (488, 258, 1226, 665))),
        dark=mobile("01_home_390_dark_ar.png", gallery(6, (63, 65, 325, 634))),
        sand=mobile("03_home_360_sand_ar.png", gallery(6, (956, 65, 1214, 634))),
    )


def device(source, width, style="phone"):
    # Render the bevel at double size. The returned image includes its own shadow.
    tv, phone = style in ("tv", "monitor"), style == "phone"
    w, h = width*2, round(width*2*source.height/source.width)
    border = 22 if phone else (20 if tv else 9)
    r = 74 if phone else (24 if tv else 12)
    if style == "icon":
        r = 132
    a, b = w+2*border, h+2*border
    bezel = Image.new("RGBA", (a, b+(104 if tv else 0)))
    pen = ImageDraw.Draw(bezel)
    if style == "tv":
        for side in [-1, 1]:
            x = a/2+side*a*.324
            pen.polygon([(x-13, b), (x+13, b), (x+85, b+75),
                         (x+62, b+75), (x, b+14), (x-62, b+75), (x-85, b+75)],
                        "#060A10")
            pen.line((x-82, b+74, x-9, b, x+9, b, x+82, b+74), fill="#D9BD8D", width=4)
    if style == "monitor":
        pen.polygon([(a*.44, b), (a*.56, b), (a*.585, b+90), (a*.415, b+90)], "#777364")
        pen.rounded_rectangle((a*.36, b+84, a*.64, b+95), 5, fill="#D5CEB6")
    metal = np.column_stack([np.interp(np.linspace(0, 1, b),
                             [0, .032, .18, .52, .87, .96, 1], channel)
                             for channel in zip((255, 241, 187), (134, 108, 74), (231, 202, 148),
                                                (100, 88, 72), (211, 181, 125), (248, 224, 177),
                                                (88, 69, 47))])
    mask = Image.new("L", (a, b))
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, a-1, b-1), r+border, 255)
    bezel.paste(Image.fromarray(np.uint8(metal[:, None])).resize((a, b)), (0, 0), mask)
    inset = 7 if phone or tv else 4
    pen.rounded_rectangle((inset, inset, a-1-inset, b-1-inset), r+border-inset,
                          fill="#05090C", outline="#313536", width=2)
    mask = Image.new("L", (w, h))
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w-1, h-1), r, fill=255)
    bezel.paste(source.resize((w, h), Image.Resampling.LANCZOS), (border, border), mask)
    if tv:
        pen.line((a/2-22, b-10, a/2+22, b-10), fill=CREAM, width=3)
    # Downsample before resampling in motion to keep the fine screen text stable.
    ow, oh = (round(n*.575) for n in bezel.size)
    bezel = bezel.resize((ow, oh), Image.Resampling.LANCZOS)
    padded = ImageOps.expand(bezel, 76)
    shade = Image.new("RGBA", padded.size, (0, 4, 9, 0))
    shade.paste((0, 4, 9, 190), (76, 100, 76+ow, 100+oh), bezel.getchannel("A"))
    shade = shade.filter(ImageFilter.GaussianBlur(23))
    shade.alpha_composite(padded)
    return np.asarray(shade.convert("RGBa"))


def place(frame, layer, cx, cy, scale):
    # Subpixel motion in premultiplied alpha, clipped to this layer's viewport.
    h, w = layer.shape[:2]
    scale /= 1.15
    x, y = cx-w*scale/2, cy-h*scale/2
    left, top = max(0, int(x)), max(0, int(y))
    dest = frame[top:math.ceil(y+h*scale), left:math.ceil(x+w*scale)]
    affine = np.array([[scale, 0, x-left], [0, scale, y-top]])
    art = cv2.warpAffine(layer, affine, dest.shape[1::-1], flags=cv2.INTER_LINEAR)
    inv = cv2.cvtColor(255-art[:, :, 3], cv2.COLOR_GRAY2RGB)
    cv2.multiply(dest, inv, dst=dest, scale=1/255)
    cv2.add(dest, cv2.cvtColor(art, cv2.COLOR_RGBA2RGB), dst=dest)


def titles(base):
    shots = [base.copy() for _ in range(5)]
    label(shots[0], "الواجهة الإسلامية", 458, 154, limit=780)
    label(shots[0], "Turn Any Screen Into a Calm", 602, 52, font=SERIF)
    label(shots[0], "Islamic Sanctuary", 670, 52, font=SERIF)
    for shot, first, second, en in [
        (shots[1], "مواقيت الصلاة والأذان", "بدون إنترنت",
         "100% Offline Prayer Times · 263 Cities · 15 Languages"),
        (shots[2], "مصحف المدينة المنورة", "ومكتبة شرعية موثّقة",
         "604-Page Synced Mushaf · Authentic Tafsir & Library"),
    ]:
        label(shot, first, 391, 95, limit=754)
        label(shot, second, 526, 95, limit=800)
        label(shot, en, 642, 37)
    label(shots[3], "على التلفاز والهاتف والكمبيوتر", 436, 92, limit=796)
    label(shots[3], "LG TV · Android TV · Phone · Desktop · Live Wallpaper", 555, 37)
    end = shots[4]
    label(end, "مجاني ومفتوح المصدر بالكامل", 835, 92, limit=879)
    label(end, "Free · Open Source · Zero Ads · Zero Tracking", 966, 41)
    draw = ImageDraw.Draw(end)
    draw.rounded_rectangle((99, 1082, 981, 1236), 32, fill="#E9CD8F", outline="#FFF1C7", width=3)
    label(end, "LIVE DEMO", 1125, 26, "#4A3A1C", spacing=6)
    label(end, "islamicdevcoder.github.io/islamic-tv-os", 1186, 42, "#071A22", 819)
    label(end, "SOURCE CODE", 1314, 24, GOLD, spacing=5)
    label(end, "github.com/Islamicdevcoder/islamic-tv-os", 1364, 35)
    return [np.asarray(im) for im in shots]


class Film:
    def __init__(self, folder=None):
        self.shots = titles(skyline(architecture()))
        art = screens(folder)
        self.devices = [[] for _ in range(5)]

        def add(beat, key, width, style, x, y, drift, zoom=.045):
            self.devices[beat].append((device(art[key], width, style), x, y, drift, zoom))

        add(0, "home", 906, "tv", 540, 1092, 0, .069)
        if art["board"].width < art["board"].height:
            add(1, "arch", 424, "card", 321, 1104, 14)
            add(1, "board", 338, "phone", 783, 1104, -12, .063)
        else:
            add(1, "arch", 294, "card", 540, 911, 0)
            add(1, "board", 546, "tv", 540, 1352, 0)
        if art["reading"].width < art["reading"].height:
            add(2, "reading", 342, "card", 281, 1109, 10, .025)
            add(2, "mushaf", 474, "card", 731, 1109, -10, .057)
        else:
            add(2, "mushaf", 326, "card", 540, 952, 0)
            add(2, "reading", 496, "card", 540, 1395, 0)
        add(3, "home", 805, "monitor", 540, 890, 0, .025)
        add(3, "sand", 257, "phone", 298, 1266, 37, .072)
        add(3, "dark", 257, "phone", 782, 1266, -37, .072)
        icon = Image.open(ROOT/"server/mobile-assets/app-icon-512.png").convert("RGB")
        art["logo"] = icon
        add(4, "logo", 332, "icon", 540, 546, 0, .063)
        self.dust = np.random.default_rng(10).random((100, 4))

    def scene(self, index, time):
        frame = self.shots[index].copy()
        t = np.clip((time-index*6+.25)/6.5, 0, 1)
        travel = .5-math.cos(math.pi*t)/2
        for art, x, y, dx, zoom in self.devices[index]:
            phase = travel-.5
            place(frame, art, x+phase*dx, y-phase*(18 if index == 4 else 34),
                  1+zoom*phase)
        return frame

    def frame(self, i):
        time = i / FPS
        index = max(0, int((time-.25)//6))
        frame = self.scene(index, time)
        t = (time-6*(index+1)+.25)*2
        if t > 0 and index < 4:
            mix = (1-math.cos(math.pi*t))/2
            frame = cv2.addWeighted(frame, 1-mix, self.scene(index+1, time), mix, 0)
        for x, y, speed, phase in self.dust:
            cx = round(x*W + 9*math.sin(time*.42+phase*6))
            cy = round((y*1560-time*(6+speed*9)) % 1560)
            if 75 < cx < 1005 and 130 < cy < 1560:
                continue
            intensity = (.5+.5*math.cos(time*1.4+phase*6))*min(1, (1560-cy)/90, cy/70)
            color = tuple(round(k+c*intensity) for k, c in ((9, 222), (31, 161), (39, 68)))
            cv2.circle(frame, (cx, cy), 1+int(speed>.77), color, -1, cv2.LINE_AA)
        return frame


def recitation():
    """Preserve the five full verses and their natural pitch. No backing track."""
    args, segments = [], []
    for verse, pause in enumerate([640, 260, 410, 540, 380], 1):
        path = AUDIO/f"fatihah_{verse}.mp3"
        if not path.is_file():
            path = f"https://everyayah.com/data/Husary_128kbps/00100{verse}.mp3"
            args.extend(["-rw_timeout", "15000000"])
        args.extend(["-i", str(path)])
        segments.append(f"[{verse}:a]aresample=48000,aformat=channel_layouts=stereo,"
                        f"adelay={pause}:all=1[a{verse}]")
    concat = "".join(f"[a{i}]" for i in range(1, 6))
    graph = ";".join(segments) + ";" + concat + (
        "concat=n=5:v=0:a=1,apad=whole_dur=30,atrim=duration=30,"
        "afade=in:st=0.60:d=0.10,afade=out:st=29.55:d=0.45,"
        "loudnorm=I=-15.4:TP=-1.7:LRA=10")
    # Keep input indices identical between analysis and video encoding.
    result = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-f", "lavfi",
                             "-i", "color=s=16x16:d=1", *args, "-filter_complex",
                             graph+":print_format=json[a]", "-map", "[a]", "-f", "null", "-"],
                            check=True, stderr=subprocess.PIPE, text=True)
    stats = json.loads(re.search(r'\{[^{}]*"input_i"[^{}]*\}', result.stderr).group())
    print("Recitation analysis", stats, flush=True)
    graph += (f":measured_I={stats['input_i']}:measured_LRA={stats['input_lra']}"
              f":measured_TP={stats['input_tp']}:measured_thresh={stats['input_thresh']}"
              f":offset={stats['target_offset']}:linear=true,aresample=48000[a]")
    return args + ["-filter_complex", graph, "-map", "0:v", "-map", "[a]"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mobile-dir", type=Path, help="Directory of Arabic mobile QA PNGs")
    options = parser.parse_args()
    sound = recitation()
    film = Film(options.mobile_dir)
    OUTPUT.parent.mkdir(exist_ok=True)
    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "warning", "-y",
           "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
           "-i", "pipe:0", *sound, "-vf", "scale=out_color_matrix=bt709,format=yuv420p",
           "-c:v", "libx264", "-preset", "medium", "-profile:v", "high", "-level:v", "4.1",
           "-crf", "16", "-maxrate", "3250k", "-bufsize", "4300k", "-g", "60",
           "-colorspace", "bt709", "-color_trc", "bt709", "-color_primaries", "bt709",
           "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
           "-movflags", "+faststart", "-t", str(DURATION), str(OUTPUT)]
    with subprocess.Popen(cmd, stdin=subprocess.PIPE) as encoder:
        for i in range(FPS*DURATION):
            encoder.stdin.write(film.frame(i).tobytes())
            if (i+1) % (FPS*6) == 0:
                print(f"Rendered {(i+1)//FPS} seconds", flush=True)
        encoder.stdin.close()
        if encoder.wait():
            raise RuntimeError("FFmpeg encoding failed")
    print(OUTPUT, OUTPUT.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
