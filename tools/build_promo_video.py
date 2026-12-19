"""Build the 35 s 1920x1080 landscape promo video for Islamic TV OS.

Requires FFmpeg with libx264/aac, Pillow, numpy, opencv-python, fonttools and
uharfbuzz. Reuses the Amiri Bold + uharfbuzz outline shaping and architectural
aesthetic from build_vertical_reel.py.
"""
import argparse
import math
from pathlib import Path
import subprocess

import cv2
from fontTools.pens.basePen import BasePen
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps
import uharfbuzz as hb


ROOT = Path(__file__).resolve().parents[1]
SHOTS_DIR = ROOT / "dist/store-kit/screenshots"
AUDIO_CLIP = ROOT / "showcase-video/assets/audio/husary_fatihah_clip.mp3"
APP_ICON = ROOT / "server/mobile-assets/app-icon-512.png"
OUTPUT = ROOT / "dist/store-kit/Islamic-TV-OS-Promo-1080p.mp4"

W, H, FPS = 1920, 1080, 30
SCENE_DUR = 6.0
END_DUR = 5.0
DURATION = int(SCENE_DUR * 5 + END_DUR)  # 35 s
FADE = 0.50

GOLD, CREAM, MUTED = "#E2C17A", "#FFF5DC", "#C8D6D1"
cv2.setNumThreads(4)

SLIDES = [
    ("01-newtab-dark-en.png", "Prayer Times & Daily Reminders", 52, 12),
    ("02-newtab-dark-ar.png", "الواجهة الإسلامية · أوقات الصلاة والأذكار", 66, -12),
    ("03-mushaf-ar.png", "Complete Mushaf & Recitations", 52, 12),
    ("04-scholars-hub.png", "Curated Scholar Libraries", 52, -12),
    ("05-andalus-sand-light.png", "5 Themes · 15 Languages · Zero Tracking", 48, 10),
]


def font_file(*names):
    for name in names:
        try:
            return ImageFont.truetype(name, 20).path
        except OSError:
            continue
    raise RuntimeError("Install a font from " + ", ".join(names))


SERIF = font_file("georgia.ttf", "DejaVuSerif.ttf")
SANS = font_file("seguisb.ttf", "DejaVuSans.ttf")
ARABIC = hb.Font(hb.Face(Path(font_file(
    "Amiri-Bold.ttf", "NotoNaskhArabic-Bold.ttf", "DejaVuSans.ttf"
)).read_bytes()))


class Outline(BasePen):
    """Flatten shaped font outlines into a supersampled coverage mask."""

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
            self._lineTo(tuple(
                (1 - t) ** 2 * a + 2 * t * (1 - t) * b + t * t * c
                for a, b, c in zip(start, control, end)
            ))

    def _curveToOne(self, c1, c2, end):
        start = self.paths[-1][-1]
        for i in range(1, 15):
            t = i / 14
            self._lineTo(tuple(
                (1 - t) ** 3 * a + 3 * t * (1 - t) ** 2 * b
                + 3 * t * t * (1 - t) * c + t ** 3 * d
                for a, b, c, d in zip(start, c1, c2, end)
            ))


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
            glyphs.append([
                np.asarray(path) * [1, -1] + [x + p.x_offset, -p.y_offset]
                for path in pen.paths
            ])
        x += p.x_advance
    all_pts = np.vstack([path for group in glyphs for path in group])
    lo, hi = all_pts.min(axis=0), all_pts.max(axis=0)
    scale = min(size / ARABIC.face.upem, limit / (hi[0] - lo[0]))
    w, h = np.ceil((hi - lo) * scale).astype(int) + 2
    pixels = np.zeros((h * 4, w * 4), np.uint8)
    for group in glyphs:
        cv2.fillPoly(
            pixels,
            [np.rint((path - lo) * scale * 4 + 4).astype(np.int32) for path in group],
            255,
        )
    return Image.fromarray(cv2.resize(pixels, (int(w), int(h)), interpolation=cv2.INTER_AREA))


def english_mask(text, size, limit, font, spacing):
    face = ImageFont.truetype(font, size * 3)
    track = spacing * 3
    length = face.getlength(text) + len(text) * track
    mask = Image.new("L", (int(length + size * 3), size * 6))
    draw = ImageDraw.Draw(mask)
    if track:
        x = size
        for ch in text:
            draw.text((x, size * 3), ch, font=face, anchor="ls", fill=255)
            x += face.getlength(ch) + track
    else:
        draw.text((size, size * 3), text, font=face, anchor="ls", fill=255)
    mask = mask.crop(mask.getbbox())
    w = min(limit, round(mask.width / 3))
    return mask.resize((w, round(w * mask.height / mask.width)), Image.Resampling.LANCZOS)


def label(canvas, text, y, size, color=CREAM, limit=1600, font=SANS, spacing=0, x=W // 2, shadow=False):
    arabic = any(0x0600 <= ord(ch) <= 0x06FF for ch in text)
    mask = (
        arabic_mask(text, size, limit) if arabic
        else english_mask(text, size, limit, font, spacing)
    )
    xy = (x - mask.width // 2, y - mask.height // 2)
    if arabic:
        fade = np.linspace([255, 242, 196], [223, 181, 100], mask.height)
        color = Image.fromarray(fade.astype(np.uint8)[:, None]).resize(mask.size)
        drop = ImageOps.expand(mask, 16).filter(ImageFilter.GaussianBlur(6))
        canvas.paste("#04141B", (xy[0] - 16, xy[1] - 12), drop)
    elif shadow:
        drop = ImageOps.expand(mask, 14).filter(ImageFilter.GaussianBlur(5))
        canvas.paste("#04141B", (xy[0] - 14, xy[1] - 10), drop)
    canvas.paste(color, xy, mask)


def star(x, y, r, ratio=0.54):
    return [
        (x + math.sin(i * math.pi / 8) * r * (ratio if i % 2 else 1),
         y + math.cos(i * math.pi / 8) * r * (ratio if i % 2 else 1))
        for i in range(16)
    ]


def backdrop(include_header=True):
    """Build the 1920x1080 Islamic architectural landscape backdrop."""
    yy, xx = np.ogrid[:H, :W]
    radial = ((xx - W / 2) / 980) ** 2 + ((yy - H * 0.52) / 620) ** 2
    glow = np.exp(-radial * 1.15)
    top_glow = np.exp(-(((xx - W / 2) / 640) ** 2 + ((yy - 80) / 260) ** 2) * 1.4)

    arr = np.zeros((H, W, 3), dtype=float)
    arr += np.array([5.0, 20.0, 27.0])
    arr += glow[..., None] * [10.0, 38.0, 42.0]
    arr += top_glow[..., None] * [22.0, 18.0, 7.0]

    # Subtle 8-point star geometric lattice rendered at 2x and downsampled.
    pattern = Image.new("L", (W * 2, H * 2))
    pen = ImageDraw.Draw(pattern)
    step = 240
    for cy in range(0, H * 2 + step, step):
        for cx in range(0, W * 2 + step, step):
            for angle in (0, math.pi / 4):
                pts = [
                    (cx + 126 * math.sin(angle + i * math.pi / 2),
                     cy + 126 * math.cos(angle + i * math.pi / 2))
                    for i in range(4)
                ]
                pen.polygon(pts, outline=255, width=2)
            pen.polygon(star(cx, cy, 68, 0.765), outline=210, width=2)
            pen.polygon(star(cx + step // 2, cy + step // 2, 52, 0.765), outline=235, width=2)
    pat = np.asarray(pattern.resize((W, H), Image.Resampling.LANCZOS))[:, :, None] / 255.0
    edge_mask = np.clip(radial * 0.85, 0.16, 1.0)[..., None]
    arr += pat * edge_mask * [24.0, 21.0, 11.0]

    # Subtle grain to prevent 8-bit YUV banding.
    arr += np.random.default_rng(7).normal(0, 0.75, (H, W, 1))
    canvas = Image.fromarray(np.uint8(np.clip(arr, 0, 255)))

    # Delicate double-hairline gold architectural frame + corner stars.
    orn = Image.new("RGBA", (W * 2, H * 2), (0, 0, 0, 0))
    pen = ImageDraw.Draw(orn)
    pen.rounded_rectangle((46, 46, W * 2 - 46, H * 2 - 46), 36, outline=(226, 193, 122, 95), width=3)
    pen.rounded_rectangle((64, 64, W * 2 - 64, H * 2 - 64), 26, outline=(226, 193, 122, 48), width=2)
    for cx in (96, W * 2 - 96):
        for cy in (96, H * 2 - 96):
            pen.polygon(star(cx, cy, 20, 0.65), outline=(226, 193, 122, 175), width=2)
            pen.polygon(star(cx, cy, 9), fill=(226, 193, 122, 200))

    if include_header:
        # Fine gold rules flanking the top wordmark.
        for a, b in [(640, 770), (1150, 1280)]:
            pen.line((a * 2, 108, b * 2, 108), fill=(226, 193, 122, 150), width=2)
            tip = b if a < W // 2 else a
            pen.polygon(star(tip * 2, 108, 10, 0.72), fill=(226, 193, 122, 220))

    canvas = Image.alpha_composite(
        canvas.convert("RGBA"),
        orn.resize((W, H), Image.Resampling.LANCZOS),
    ).convert("RGB")

    if include_header:
        label(canvas, "ISLAMIC TV OS", 54, 21, GOLD, 360, SANS, spacing=7)
    return canvas


def add_skyline(base):
    """Add a subtle distant mosque skyline and soft water glimmer along the bottom."""
    rng = np.random.default_rng(14)
    horizon = 995
    layer = Image.new("RGBA", (W * 2, 340), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for level, color in enumerate(["#14373C", "#0C2730", "#061A23"]):
        offset = level * 22
        for x in range(-10, W * 2, 68):
            y = int(rng.integers(228, 282)) + offset
            d.rectangle((x, y, x + 76, 339), fill=color)
            if rng.random() < 0.35:
                d.pieslice((x, y - 24, x + 76, y + 24), 180, 360, fill=color)
        for center, width in [(260, 88), (940, 114), (1920, 146), (2900, 114), (3580, 92)]:
            cx = center + int(rng.integers(-80, 80))
            cy = 236 + offset
            r = width - 24 * level
            if level == 1 and center == 1920:
                cx, r, cy = 1920, 140, 240
            d.rectangle((cx - r, cy, cx + r, 339), fill=color)
            d.pieslice((cx - r, cy - r, cx + r, cy + r), 180, 360, fill=color)
            d.line((cx, cy - r + 4, cx, cy - r - 24), fill=color, width=4)
            if level == 1:
                for direction in (-1, 1):
                    mx, my = cx + direction * (r + 36), cy - r - 38
                    d.rectangle((mx - 8, my, mx + 8, 339), fill=color)
                    d.polygon([(mx - 10, my), (mx, my - 56), (mx + 10, my)], fill=color)
                    for dy in (22, 68):
                        d.rectangle((mx - 13, my + dy, mx + 13, my + dy + 7), fill=color)
                        d.rectangle((mx - 3, my + dy - 13, mx + 3, my + dy - 3), fill=GOLD)
            for j in range(cx - r + 14, cx + r - 10, 26):
                if rng.random() > 0.55:
                    d.rounded_rectangle((j, cy + 12, j + 6, cy + 26), 3, fill="#AE9565")
    top = horizon - 170
    base.paste(
        Image.alpha_composite(
            base.crop((0, top, W, horizon)).convert("RGBA"),
            layer.resize((W, 170), Image.Resampling.LANCZOS),
        ).convert("RGB"),
        (0, top),
    )
    water_h = H - horizon
    water = np.asarray(base)[horizon - water_h:horizon][::-1].copy()
    for i in range(len(water)):
        water[i] = np.roll(water[i], int(rng.normal(0, 1 + i * 0.14)), axis=0)
    reflection = cv2.GaussianBlur(water, (15, 3), 4)
    factor = np.linspace(0.65, 0.0, len(water))[:, None, None]
    base.paste(Image.fromarray(np.uint8(reflection * factor + [5, 17, 25] * (1 - factor))), (0, horizon))
    return base


def device(source, width, style="display"):
    """Render a champagne-gold beveled display or app icon with soft shadow."""
    is_icon = style == "icon"
    w = width * 2
    h = round(width * 2 * source.height / source.width)
    border = 18 if is_icon else 16
    r = 96 if is_icon else 24
    a, b = w + 2 * border, h + 2 * border
    bezel = Image.new("RGBA", (a, b), (0, 0, 0, 0))
    pen = ImageDraw.Draw(bezel)

    metal = np.column_stack([
        np.interp(np.linspace(0, 1, b), [0, 0.04, 0.2, 0.52, 0.86, 0.96, 1], ch)
        for ch in zip(
            (255, 241, 187), (144, 118, 82), (231, 202, 148),
            (108, 94, 76), (211, 181, 125), (248, 224, 177), (96, 76, 52)
        )
    ])
    mask = Image.new("L", (a, b))
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, a - 1, b - 1), r + border, 255)
    bezel.paste(Image.fromarray(np.uint8(metal[:, None])).resize((a, b)), (0, 0), mask)

    inset = 5
    pen.rounded_rectangle(
        (inset, inset, a - 1 - inset, b - 1 - inset),
        r + border - inset,
        fill="#05090C",
        outline="#3A3C36",
        width=2,
    )
    inner = Image.new("L", (w, h))
    ImageDraw.Draw(inner).rounded_rectangle((0, 0, w - 1, h - 1), r, fill=255)
    bezel.paste(source.resize((w, h), Image.Resampling.LANCZOS), (border, border), inner)

    # Downsample to 1.15x target so motion stays crisp without shimmering.
    ow, oh = (round(n * 0.575) for n in bezel.size)
    bezel = bezel.resize((ow, oh), Image.Resampling.LANCZOS)
    pad = 68
    padded = ImageOps.expand(bezel, pad)
    shade = Image.new("RGBA", padded.size, (0, 4, 9, 0))
    shade.paste((0, 4, 9, 195), (pad, pad + 22, pad + ow, pad + 22 + oh), bezel.getchannel("A"))
    shade = shade.filter(ImageFilter.GaussianBlur(22))
    shade.alpha_composite(padded)
    return np.asarray(shade.convert("RGBa"))


def place(frame, layer, cx, cy, scale):
    """Composite a premultiplied-alpha layer with subpixel affine precision."""
    h, w = layer.shape[:2]
    scale /= 1.15
    x, y = cx - w * scale / 2, cy - h * scale / 2
    left, top = max(0, int(x)), max(0, int(y))
    right, bottom = min(W, math.ceil(x + w * scale)), min(H, math.ceil(y + h * scale))
    if right <= left or bottom <= top:
        return
    dest = frame[top:bottom, left:right]
    affine = np.array([[scale, 0, x - left], [0, scale, y - top]])
    art = cv2.warpAffine(layer, affine, dest.shape[1::-1], flags=cv2.INTER_LINEAR)
    inv = cv2.cvtColor(255 - art[:, :, 3], cv2.COLOR_GRAY2RGB)
    cv2.multiply(dest, inv, dst=dest, scale=1 / 255)
    cv2.add(dest, cv2.cvtColor(art, cv2.COLOR_RGBA2RGB), dst=dest)


def draw_dots(canvas, active_index):
    """Draw 5 subtle slide indicator dots near the bottom margin."""
    overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)
    widths = [30 if i == active_index else 9 for i in range(len(SLIDES))]
    gap = 12
    total = sum(widths) + gap * (len(widths) - 1)
    x = (W - total) // 2
    y = 1038
    for i, w in enumerate(widths):
        fill = (226, 193, 122, 235) if i == active_index else (226, 193, 122, 95)
        d.rounded_rectangle((x, y - 4, x + w, y + 4), 4, fill=fill)
        x += w + gap
    return Image.alpha_composite(canvas.convert("RGBA"), overlay).convert("RGB")


class PromoFilm:
    def __init__(self):
        base = backdrop(include_header=True)
        self.scenes = []
        self.layers = []

        for idx, (fname, caption, fsize, drift) in enumerate(SLIDES):
            bg = draw_dots(base.copy(), idx)
            label(bg, caption, 138, fsize, CREAM, limit=1620, font=SERIF, shadow=True)
            self.scenes.append(np.asarray(bg))
            with Image.open(SHOTS_DIR / fname) as im:
                shot = im.convert("RGB")
            self.layers.append((device(shot, 1184, "display"), W / 2, 616, drift, 0.036))

        # End card (last 5 s: 30-35 s)
        end = add_skyline(backdrop(include_header=False))
        label(end, "Islamic TV OS", 435, 86, CREAM, limit=1400, font=SERIF, shadow=True)
        label(end, "Free · Open Source · TV, Phone, Desktop & Browser", 535, 36, GOLD, limit=1620, font=SANS)

        draw = ImageDraw.Draw(end)
        draw.rounded_rectangle((460, 615, 1460, 755), 28, fill="#E9CD8F", outline="#FFF1C7", width=3)
        label(end, "LIVE DEMO & DOWNLOADS", 652, 21, "#4A3A1C", limit=920, font=SANS, spacing=6)
        label(end, "islamicdevcoder.github.io/islamic-tv-os", 710, 38, "#071A22", limit=940, font=SANS)
        label(end, "github.com/Islamicdevcoder/islamic-tv-os", 826, 28, MUTED, limit=1200, font=SANS)
        self.scenes.append(np.asarray(end))

        with Image.open(APP_ICON) as im:
            icon = im.convert("RGB")
        self.layers.append((device(icon, 184, "icon"), W / 2, 240, 0, 0.05))

        self.dust = np.random.default_rng(10).random((85, 4))
        self.starts = [i * SCENE_DUR for i in range(len(SLIDES))] + [len(SLIDES) * SCENE_DUR]
        self.durs = [SCENE_DUR] * len(SLIDES) + [END_DUR]

    def render_scene(self, idx, time):
        frame = self.scenes[idx].copy()
        dur = self.durs[idx]
        t = np.clip((time - self.starts[idx] + FADE / 2) / (dur + FADE), 0.0, 1.0)
        travel = 0.5 - math.cos(math.pi * t) / 2
        phase = travel - 0.5
        art, cx, cy, dx, zoom = self.layers[idx]
        dy = 12 if idx == len(SLIDES) else 18
        place(frame, art, cx + phase * dx, cy - phase * dy, 1.0 + zoom * phase)
        return frame

    def frame(self, i):
        time = i / FPS
        if time < self.starts[-1]:
            idx = min(len(SLIDES) - 1, int(time // SCENE_DUR))
        else:
            idx = len(SLIDES)

        frame = self.render_scene(idx, time)

        # Smooth cosine crossfade across scene boundaries.
        if idx < len(SLIDES):
            boundary = self.starts[idx + 1]
            t = (time - (boundary - FADE / 2)) / FADE
            if 0.0 < t < 1.0:
                mix = (1.0 - math.cos(math.pi * t)) / 2.0
                frame = cv2.addWeighted(frame, 1.0 - mix, self.render_scene(idx + 1, time), mix, 0)
        if idx > 0:
            boundary = self.starts[idx]
            t = (time - (boundary - FADE / 2)) / FADE
            if 0.0 < t < 1.0:
                mix = (1.0 - math.cos(math.pi * t)) / 2.0
                frame = cv2.addWeighted(self.render_scene(idx - 1, time), 1.0 - mix, frame, mix, 0)

        # Floating golden dust motes outside the central display region.
        for x, y, speed, phase in self.dust:
            cx = round(x * W + 10 * math.sin(time * 0.45 + phase * 6))
            cy = round((y * H - time * (7 + speed * 10)) % H)
            if 330 < cx < W - 330 and 210 < cy < 1005:
                continue
            intensity = (0.5 + 0.5 * math.cos(time * 1.4 + phase * 6)) * min(1.0, (H - cy) / 80, cy / 80)
            color = tuple(round(k + c * intensity) for k, c in ((9, 222), (31, 161), (39, 68)))
            cv2.circle(frame, (cx, cy), 1 + int(speed > 0.76), color, -1, cv2.LINE_AA)

        # Gentle fade-in at start and fade-out at end.
        if time < 0.45:
            alpha = time / 0.45
            frame = np.uint8(frame * alpha + np.array([5, 20, 27]) * (1.0 - alpha))
        elif time > DURATION - 0.60:
            alpha = max(0.0, (DURATION - time) / 0.60)
            frame = np.uint8(frame * alpha + np.array([5, 20, 27]) * (1.0 - alpha))

        return frame


def audio_args(audio=None):
    """Use a supplied soundtrack, the original two-clip mix, or a silent AAC track."""
    if audio is not None:
        return ["-i", str(audio), "-map", "0:v", "-map", "1:a:0", "-af", "apad"]
    if not AUDIO_CLIP.is_file():
        print("Default promo clip unavailable. Encoding silence.")
        return ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-map", "0:v", "-map", "1:a:0"]
    graph = (
        "[1:a]aresample=48000,aformat=channel_layouts=stereo,asplit=2[c1][c2];"
        "[c1]adelay=500:all=1[a1];"
        "[c2]adelay=17600:all=1[a2];"
        "[a1][a2]amix=inputs=2:duration=longest:normalize=0,"
        f"apad=whole_dur={DURATION},atrim=duration={DURATION},"
        f"volume=-6dB,afade=t=in:st=0.5:d=0.6,afade=t=out:st={DURATION - 2.2}:d=2.2[a]"
    )
    return ["-i", str(AUDIO_CLIP), "-filter_complex", graph, "-map", "0:v", "-map", "[a]"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--audio", type=Path, help="Soundtrack to trim or pad to the film duration")
    args = parser.parse_args()
    if args.audio is not None and not args.audio.is_file():
        parser.error(f"Audio file not found: {args.audio}")
    film = PromoFilm()
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        "ffmpeg", "-hide_banner", "-loglevel", "warning", "-y",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
        "-i", "pipe:0",
        *audio_args(args.audio),
        "-vf", "scale=out_color_matrix=bt709,format=yuv420p",
        "-c:v", "libx264", "-preset", "medium", "-profile:v", "high", "-level:v", "4.1",
        "-crf", "17", "-maxrate", "5000k", "-bufsize", "8000k", "-g", "60",
        "-colorspace", "bt709", "-color_trc", "bt709", "-color_primaries", "bt709",
        "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
        "-movflags", "+faststart", "-t", str(DURATION),
        str(OUTPUT),
    ]
    with subprocess.Popen(cmd, stdin=subprocess.PIPE) as encoder:
        for i in range(FPS * DURATION):
            encoder.stdin.write(film.frame(i).tobytes())
            if (i + 1) % (FPS * 5) == 0:
                print(f"Rendered {(i + 1) // FPS}s / {DURATION}s", flush=True)
        encoder.stdin.close()
        if encoder.wait():
            raise RuntimeError("FFmpeg encoding failed")
    print(f"Built {OUTPUT} ({OUTPUT.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
