#!/usr/bin/env python3
"""Build the seven download and sharing images in Royal Navy.

Optionally pass a backdrop image (defaults to app/assets/img/get/bg-dark.webp).
Requires a standalone build, the store kit prerequisites, and internet access
for the live Mushaf and Tafsir. Only the final assets are written.
"""
import argparse
import base64
import io
import json
import time
import urllib.parse
from pathlib import Path

from PIL import Image, ImageFilter

from build_store_kit import ROOT, SITE, QuietHandler, browser, prepare_screenshot

GET = ROOT / "app/assets/img/get"
DOCS = ROOT / "docs"
THEME = "royal-navy"


class VisualsHandler(QuietHandler):
    """Apply the extension marker only for newtab=1 captures so weather stays off by default."""

    def do_GET(self):
        parts = urllib.parse.urlsplit(self.path)
        if parts.path == "/js/extension-platform.js":
            body = b"window.__ISLAMIC_TV_PLATFORM__ = 'extension';\n"
            self.send_response(200)
            self.send_header("Content-Type", "application/javascript; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if parts.path == "/index.html" and "newtab=1" in parts.query:
            html = (SITE / "index.html").read_bytes().replace(
                b"<html ", b'<html data-mode="newtab" ', 1)
            html = html.replace(
                b"<script ", b'<script src="js/extension-platform.js"></script>\n  <script ', 1)
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(html)))
            self.end_headers()
            self.wfile.write(html)
            return
        return super().do_GET()


def uri(data, mime="image/png"):
    return f"data:{mime};base64," + base64.b64encode(data).decode()


def png(image):
    buf = io.BytesIO()
    image.save(buf, format="PNG", compress_level=2)
    return uri(buf.getvalue())


def viewport(client, w, h, scale):
    client.send("Emulation.setDeviceMetricsOverride", {
        "width": w, "height": h, "deviceScaleFactor": scale, "mobile": w == 390})


def wait_for(client, condition, timeout=30):
    deadline = time.monotonic() + timeout
    while not client.eval(condition):
        if time.monotonic() > deadline:
            raise RuntimeError(f"Timed out waiting for {condition}")
        time.sleep(.15)


def snapshot(client):
    data = client.send("Page.captureScreenshot", {"format": "png"})["data"]
    return Image.open(io.BytesIO(base64.b64decode(data))).convert("RGB")


def screens(client, base):
    # Select a short verse from the bundled book using the app's own controls.
    verses = json.loads((SITE / "assets/library/ayah.json").read_text(encoding="utf-8-sig"))
    client.send("Page.addScriptToEvaluateOnNewDocument", {"source": """
        if (location.href.startsWith(%s)) {
            for (const key of ['itv.settings.fast','islamic-tv.settings','itv.settings']) {
                const saved = JSON.parse(localStorage.getItem(key));
                saved.cardFilter = 'ayah';
                localStorage.setItem(key, JSON.stringify(saved));
            }
        }
    """ % json.dumps(base)})
    result = {}
    for key, width, height, scale, query in [
        ("tv", 1920, 1080, 1, "demo=1&lang=ar"),
        ("web", 1280, 720, 1, "newtab=1&lang=en"),
        ("mobile", 390, 844, 2, "demo=1&lang=en"),
        ("book", 1920, 1080, 1, "demo=1&lang=ar#mushaf"),
    ]:
        viewport(client, width, height, scale)
        url = f"{base}?theme={THEME}&{query}"
        client.send("Page.navigate", {"url": url})
        wait_for(client, f"location.href === {json.dumps(url)} && document.readyState === 'complete' "
                 "&& !!window.__ISLAMIC_APP__ && !!document.querySelector('#pc-text')?.innerText")
        if key == "web":
            # Verify extension privacy default: weather is hidden and zero open-meteo requests fired.
            if client.eval("""document.documentElement.dataset.mode !== 'newtab' ||
                    performance.getEntriesByType('resource').some(r => r.name.includes('open-meteo.com'))"""):
                raise RuntimeError("New Tab privacy default failed for card-browser capture.")
        if key == "book":
            wait_for(client, "document.querySelectorAll('#room-mushaf.is-active img.is-ready').length === 2")
            client.eval("document.querySelector('#m-tafsir-btn').click()")
            wait_for(client, """document.querySelector(
                '#tafsir-panel:not(.is-closed) #tf-text:not(.is-loading)')?.innerText.length > 90""")
        else:
            target = "lib-ayah-1" if key == "mobile" else "lib-ayah-66"
            index = next(i for i, item in enumerate(verses) if item["id"] == target)
            wait_for(client, """(() => {
                const text = document.querySelector('#pc-count').textContent;
                return Number(text.split('/')[1].replace(/[٠-٩]/g, c => c.charCodeAt(0) - 1632)) === %d;
            })()""" % len(verses))
            client.eval("""(() => {
                const pos = document.querySelector('#pc-count').textContent.split('/')[0];
                const offset = %d - Number(pos.replace(/[٠-٩]/g, c => c.charCodeAt(0) - 1632));
                const button = document.querySelector(offset > 0 ? '[data-action=cardNext]' : '[data-action=cardPrev]');
                for (let i = 0; i < Math.abs(offset); i++) button.click();
            })()""" % (index + 1))
            wait_for(client, "document.querySelector('#pc-text').textContent.includes("
                     + json.dumps(verses[index]["text"]) + ")")
        client.eval("document.fonts.ready.then(() => true)")
        time.sleep(1.2)
        prepare_screenshot(client)
        if key == "mobile":
            # Fade the scrolling feed just before the fixed bottom navigation.
            client.eval("""(() => {
                const strip = document.querySelector('#home-strip');
                const nav = document.querySelector('#pn-tabs') || document.querySelector('#dock');
                if (!strip || !nav) return;
                const top = nav.getBoundingClientRect().top;
                const edge = top - strip.getBoundingClientRect().top;
                strip.style.maskImage = 'linear-gradient(black, transparent ' + Math.max(0, edge) + 'px)';
            })()""")
        shot = snapshot(client)
        if shot.size != (width * scale, height * scale):
            raise ValueError(f"Unexpected {key} viewport {shot.size}")
        result[key] = png(shot)
        print(f"Captured {key} at {width}x{height} @{scale}x", flush=True)
    gallery = Image.open(DOCS / "gallery/06-android-remote.webp")
    result["remote"] = png(gallery.crop((360, 75, 622, 645)))
    return result


STYLE = """
*{margin:0;box-sizing:border-box}
body{overflow:hidden;background:#08111f;color:#fff;font-family:'Segoe UI',sans-serif}
div,img,svg,section{position:absolute}
.stage,.haze,.floor{inset:0}
.stage{background-size:158% 100%;background-repeat:no-repeat;background-position:center;filter:brightness(1.33)}
.phones .stage{background-size:100% 100%}
.haze{background:
 radial-gradient(ellipse at 50% 88%,#2b518a33,transparent 45%),
 radial-gradient(ellipse at 50% 10%,#e5c56b44,transparent 52%),
 linear-gradient(0deg,#050b1578,transparent 35%),
 radial-gradient(ellipse at center,transparent 55%,#050b1580)}
.hero .haze{background:
 linear-gradient(90deg,#08111f,transparent 13% 87%,#08111f),
 linear-gradient(#08111f,transparent 10% 86%,#08111f),
 radial-gradient(ellipse at 50% 88%,#2b518a38,transparent 50%),
 radial-gradient(ellipse at 50% 10%,#e5c56b4e,transparent 55%)}
.floor{top:77%;background:radial-gradient(ellipse 48% 30% at 50% 40%,#d4af372e,transparent 98%)}
.scene{width:1440px;height:900px;transform-origin:top left}
.unit{transform-origin:0 0}
.shadow{height:5%;left:-10%;width:120%;bottom:-1.6%;background:#000c;border-radius:50%;filter:blur(13px)}
.metal{background:linear-gradient(110deg,#544e3c,#ffe4ab 4%,#8b877e 9%,#2a3035 17%,#818887 35%,#ffe4b5 52%,#60635f 70%,#2a3033 84%,#b1b4af 96%,#665c45)}
.glass{overflow:hidden;background:#050b15}
.glass img{inset:0;width:100%;height:100%}
.glass:after{content:'';position:absolute;inset:0;pointer-events:none;background:
 linear-gradient(121deg,#fff2,transparent 21%,#ffffff08 36%,transparent 36.1%),
 linear-gradient(153deg,transparent 60%,#86c7ff07)}
.tv{width:1000px;height:630px}
.tv .bias{inset:0 0 10%;border-radius:19px;box-shadow:0 -13px 76px #e5c56b52,0 0 130px #d4af3724,0 20px 90px #1a345c70}
.tv .shadow{left:18%;width:64%;bottom:-1%;height:4%;filter:blur(9px)}
.stem{left:38%;width:24%;top:90%;height:9%;background:linear-gradient(#020304 18%,#242729 75%,#4f5352)}
.foot{bottom:4px;left:26%;width:48%;height:21px;clip-path:polygon(10% 0,90% 0,100% 77%,100% 100%,0 100%,0 77%);
 background:linear-gradient(#222,#5a6062 72%,#bbb7a8 77%,#292b2c 82%,#080a0b)}
.panel{width:100%;height:574px;border-radius:10px;box-shadow:0 -2px 2px #ffe0a888,0 13px 22px #0009,0 2px 2px #000}
.panel:before,.lid:before,.case:before{content:'';position:absolute;inset:2px;border-radius:inherit;background:#07090b}
.panel .glass{inset:7px 7px 12px;border-radius:4px}
.panel:after{content:'';position:absolute;bottom:3px;left:1%;width:98%;height:7px;background:
 radial-gradient(ellipse 3px 2px at 50% 50%,#fffde0 40%,transparent),
 linear-gradient(90deg,#181d20,#373733,#40403b,#242829,#15191a)}
.laptop{width:700px;height:435px}
.lid{width:100%;height:418px;border-radius:19px 19px 5px 5px;box-shadow:0 -1px 2px #ffeac799,3px 12px 33px #000b}
.lid .glass{inset:13px 10px 22px;border-radius:7px 7px 1px 1px}
.lid:after{content:'';position:absolute;left:347px;top:4px;width:6px;height:6px;border-radius:100%;background:radial-gradient(closest-side,#273e51,#05080d);box-shadow:0 0 0 1px #222}
.hinge{top:407px;height:9px;width:96%;left:2%;background:linear-gradient(#070809,#292b2c,#060608)}
.deck{top:415px;left:-9%;width:118%;height:20px;border-radius:2px 2px 42px 42px / 2px 2px 16px 16px;
 background:linear-gradient(0deg,#070a0cf5,#14161675 36%,transparent 40%,#ffffff26 82%,#fff8),
 linear-gradient(90deg,#646463,#dde0dc 1%,#8c8e8e 2%,#363b3d 8%,#83878a 25%,#a2a6a8 45%,#828689 65%,#34393c 89%,#868b8d 98%,#e6e1d9 99%,#4f5153);
 box-shadow:0 4px 4px #000a}
.deck:after{content:'';position:absolute;left:42%;width:16%;height:8px;border-radius:0 0 14px 14px;background:linear-gradient(90deg,#16191b,#65696b 8%,#707375 92%,#16191b);box-shadow:0 1px 1px #fff8}
.phone{width:220px;height:460px}
.case{inset:0;border-radius:36px;box-shadow:0 0 1px 1px #080a09,0 14px 30px #000b,inset 1px 0 1px #ffe8b0;
 background:linear-gradient(165deg,#71644a,#fff0c5 6%,#575453 11%,#b9b09e 28%,#383d40 53%,#99978b 75%,#f0debd 90%,#494c4c 96%,#111)}
.case:before{inset:3px;border-radius:34px}
.phone .glass{inset:7px;border-radius:30px}
.key{right:-2px;top:119px;width:4px;height:54px;border-radius:3px;background:linear-gradient(#dbc49c,#3f4040,#c3b49a)}
.key.vol{left:-2px;top:89px;height:62px}
.phone .shadow{height:3%;bottom:-1.3%;filter:blur(6px)}
.phone .glass:after{background:linear-gradient(115deg,#fff1,transparent 28%,#ffffff08 47%,transparent 47.2%)}
"""


def unit(kind, key, x, y, scale=1, angle=""):
    frames = {
        "tv": '<div class="bias"></div><div class="stem"></div><div class="foot"></div><div class="panel metal">',
        "laptop": '<div class="lid metal">',
        "phone": '<div class="key"></div><div class="key vol"></div><div class="case">',
    }
    base = '<div class="hinge"></div><div class="deck"></div>' if kind == "laptop" else ""
    return f"""<div class="unit {kind}" style="left:{x}px;top:{y}px;transform:scale({scale}) {angle}">
        <div class="shadow"></div>{frames[kind]}
        <div class="glass"><img data-key="{key}"></div></div>{base}</div>"""


def trio(x=0, y=0, scale=1):
    return (f'<section class="scene" style="left:{x}px;top:{y}px;transform:scale({scale})">'
            + unit("tv", "tv", 220, 87)
            + unit("laptop", "book", 126, 509, .775)
            + unit("phone", "mobile", 1170, 424, .91) + "</section>")


# A machined side edge and directional pad remain visible at thumbnail scale.
REMOTE = """
<svg width="57" height="193" viewBox="0 0 57 193"
 style="left:811px;top:304px;transform:rotate(13deg);filter:drop-shadow(4px 8px 7px #000d)">
 <defs>
  <linearGradient id="body"><stop stop-color="#101012"/><stop offset=".1" stop-color="#46494c"/>
   <stop offset=".3" stop-color="#2d3033"/><stop offset=".85" stop-color="#17191b"/><stop offset="1" stop-color="#07090c"/></linearGradient>
  <linearGradient id="pad" x2="0" y2="1"><stop stop-color="#44494b"/><stop offset="1" stop-color="#15171b"/></linearGradient>
 </defs>
 <rect x="2" y="1" width="52" height="190" rx="20" fill="url(#body)" stroke="#898372"/>
 <rect x="6" y="3" width="46" height="185" rx="19" fill="#17191c" stroke="#45484a"/>
 <circle cx="19" cy="19" r="7" fill="#302932"/>
 <path d="M19 15v4m-2-2a3.3 3.3 0 1 0 4 0" fill="none" stroke="#ff7c6c"/>
 <circle cx="38" cy="19" r="6" fill="url(#pad)"/>
 <circle cx="29" cy="54" r="20" fill="url(#pad)" stroke="#080909"/>
 <circle cx="29" cy="54" r="11" fill="#1b1f21" stroke="#cab482"/>
 <path d="M27 39l2-2 2 2m-4 30 2 2 2-2M14 52l-2 2 2 2m30-4 2 2-2 2" fill="none" stroke="#eae5d6"/>
 <g fill="url(#pad)" stroke="#0a0a0a">
  <circle cx="16" cy="86" r="6"/><circle cx="29" cy="86" r="6"/><circle cx="42" cy="86" r="6"/>
  <rect x="13" y="99" width="12" height="36" rx="6"/><rect x="33" y="99" width="12" height="36" rx="6"/>
 </g>
 <path d="M16 107h6m-3-3v6m-3 17h6m14-19 3-3 3 3m-6 17 3 3 3-3" stroke="#bbb9b4" fill="none"/>
 <path d="M15 148h4" stroke="#c15a50"/><path d="M23 148h4" stroke="#58ac7e"/>
 <path d="M31 148h4" stroke="#d6b868"/><path d="M39 148h4" stroke="#588dc4"/>
</svg>
"""

BROWSER = """
<div style="left:117px;top:41px;width:726px;height:458px;background:#0f1c31;border-radius:15px;
 overflow:hidden;border:1px solid #b8a77e;box-shadow:0 26px 42px #000b,0 -8px 50px #e5c56b38">
 <svg width="724" height="50">
  <rect width="724" height="50" fill="#0c1728"/>
  <circle cx="17" cy="14" r="4" fill="#ea8276"/><circle cx="31" cy="14" r="4" fill="#edbc66"/>
  <circle cx="45" cy="14" r="4" fill="#6abd89"/>
  <path fill="#1b2e4a" d="M0 25h58q5 0 5-6V11q0-7 7-7h122q7 0 7 7v8q0 6 6 6h519v25H0Z"/>
  <g stroke="#e5c56b" fill="none" transform="translate(79 15)">
   <rect x="-4" y="-4" width="8" height="8"/><rect x="-4" y="-4" width="8" height="8" transform="rotate(45)"/>
  </g>
  <rect x="69" y="29" width="612" height="17" rx="9" fill="#08111f"/>
  <g stroke="#c5c7cc" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.2" fill="none">
   <path d="M183 12l5 5m0-5-5 5m31-2h8m-4-4v8M18 34l-4 4 4 4m-4-4h8m13-4 4 4-4 4m-4-4h8m20-1a4 4 0 1 0 0 3m0-6v3h-3"/>
   <path d="M82 36v-1a2 2 0 0 1 4 0v1m-5 0h6v5h-6zM668 33l1.4 3 3.5.4-2.6 2.3.7 3.3-3-1.7-3 1.7.7-3.3-2.6-2.3 3.5-.4Z"/>
  </g>
  <circle cx="696" cy="38" r="6" fill="#46628a"/>
  <path d="M712 34v8" stroke="#c5c7cc" stroke-width="2" stroke-dasharray="1.6 1.6"/>
 </svg>
 <img data-key="web" style="top:50px;width:724px;height:407.25px">
</div>
"""

BANNER = """
.banner .stage{background-position:100% 0;background-size:68% 100%;background-color:#08111f;filter:none}
.banner .floor{left:37%;top:71%}
.banner .haze{background:
 linear-gradient(90deg,#08111f 0%,#0c1728 32%,#0c1728cc 40%,transparent 60%),
 radial-gradient(ellipse 30% 60% at 72% 70%,#1a345c50,transparent),
 radial-gradient(ellipse 32% 50% at 68% 0%,#e5c56b38,transparent)}
.copy{position:absolute;left:41px;top:0;width:600px;height:100%;display:flex;
 flex-direction:column;align-items:center;justify-content:center;white-space:nowrap;
 background:radial-gradient(ellipse at 50% 32%,#1a345c44,transparent 67%)}
.social .copy{width:487px;left:48px}
.seal{position:relative;width:153px;height:153px;border-radius:50%;border:1.6px solid #e5c56b;
 box-shadow:0 0 0 5px #0f1c31,0 0 0 6px #d4af376e,0 0 62px #d4af3726}
.seal img{width:100%;height:100%;border-radius:50%}
.seal:after,.seal:before{content:'';position:absolute;width:135px;height:1px;top:50%;
 background:linear-gradient(90deg,#f0dc9c99,transparent);left:115%}
.seal:before{left:auto;right:115%;transform:rotate(180deg)}
.social .seal{width:129px;height:129px}
h1{font:normal 88px/1.16 Georgia,serif;letter-spacing:-3px;color:#f4f1e8;margin:27px 0 2px;
 text-shadow:0 3px 12px #0004}
h1 span{color:#e5c56b}
.social h1{font-size:74px;margin-top:24px}
h2{font:700 43px/1.6 Amiri;color:#f0dc9c}
.social h2{font-size:37px}
.rule{position:relative;margin:16px 0 23px;width:330px;height:18px;
 background:linear-gradient(90deg,transparent,#d4af37 43%,transparent 43% 57%,#d4af37 57%,transparent) center/100% 1px no-repeat}
.rule:after,.rule:before{position:absolute;content:'';width:12px;height:12px;border:1px solid #e5c56b;left:158px;top:2px}
.rule:before{transform:rotate(45deg)}
p{font-size:21px;font-weight:500;color:#f4f1e8}
.social p{font-size:20px}
.tags{position:relative;display:flex;justify-content:center;gap:10px;margin-top:27px}
.tags span{padding:9px 15px 10px;font-size:16px;font-weight:600;line-height:1.2;
 color:#f0dc9c;background:linear-gradient(160deg,#d4af3718,#f0dc9c08);
 border:1px solid #d4af3766;border-radius:32px}
.social .tags{display:grid;grid-template-columns:auto auto;margin-top:24px;text-align:center}
.social .tags span{font-size:17px;padding:9px 20px}
"""


def copy_block(social):
    if social:
        tagline = "Every Screen in Your Home · 100% Offline & Local"
        tags = ["TV · PC · Browser · Phone", "604-Page Mushaf", "Ramadan & Scholars", "Zero Ads · MIT"]
    else:
        tagline = "Prayer Times · 604-Page Mushaf · Ramadan · Scholar Library"
        tags = ["100% Free & MIT", "Zero Ads & Tracking", "15 Languages · Offline"]
    return f"""<section class="copy">
        <div class="seal"><img data-key="icon"></div>
        <h1>Islamic TV <span>OS</span></h1>
        <h2 lang="ar" dir="rtl">الواجهة الإسلامية لكل شاشات بيتك</h2>
        <div class="rule"></div><p>{tagline}</p>
        <div class="tags">{''.join(f'<span>{t}</span>' for t in tags)}</div>
    </section>"""


def designs():
    yield GET / "hero-ecosystem.webp", (1440, 900), 130000, "hero", trio()
    yield GET / "card-tv.webp", (960, 540), 65000, "", unit("tv", "tv", 135, 55, .69) + REMOTE
    yield GET / "card-desktop.webp", (960, 540), 65000, "", unit("laptop", "book", 150, 59, 660 / 700)
    yield GET / "card-browser.webp", (960, 540), 65000, "", BROWSER
    phones = unit("phone", "mobile", 243, 47, .97, "perspective(1900px) rotateY(10deg)")
    phones += unit("phone", "remote", 500, 47, .97, "perspective(1900px) rotateY(-10deg)")
    yield GET / "card-phone.webp", (960, 540), 65000, "phones", phones
    yield DOCS / "hero-banner.webp", (1600, 720), 150000, "banner", copy_block(False) + trio(604, 46, .69)
    yield DOCS / "social-preview.png", (1280, 640), 450000, "banner social", copy_block(True) + trio(503, 75, .53)


def render(client, assets, size, style, layout):
    viewport(client, *size, 2)
    font = uri((SITE / "assets/fonts/Amiri-700-arabic.woff2").read_bytes(), "font/woff2")
    html = f"""<!DOCTYPE html><meta charset="utf-8"><style>
        @font-face{{font-family:Amiri;src:url({font});font-weight:700}}
        {STYLE}{BANNER}</style><body class="{style}">
        <div class="stage"></div><div class="haze"></div><div class="floor"></div>{layout}</body>"""
    frame = client.send("Page.getFrameTree")["frameTree"]["frame"]["id"]
    client.send("Page.setDocumentContent", {"frameId": frame, "html": html})
    client.eval("document.querySelector('.stage').style.backgroundImage = 'url(' + "
                + json.dumps(assets["backdrop"]) + " + ')'; true")
    for key in client.eval("Array.from(document.images, i => i.dataset.key)"):
        client.eval(f"""document.querySelector('[data-key="{key}"]').src={json.dumps(assets[key])}; true""")
    client.eval("""(async () => {
        await Promise.all(Array.from(document.images, img => img.decode()));
        await document.fonts.ready;
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        return true;
    })()""")
    if "banner" in style:
        if not client.eval("""document.fonts.check('700 38px Amiri', 'الواجهة') &&
            [...document.querySelectorAll('h1,h2,p,.tags,.seal,.unit')].every(el => {
                const r = el.getBoundingClientRect();
                return r.left >= 48 && r.right <= innerWidth - 48 &&
                       r.top >= 48 && r.bottom <= innerHeight - 48;
            })"""):
            raise ValueError(f"Check font or margins in {style}")
    return snapshot(client).resize(size, Image.Resampling.LANCZOS)


def encode(image, path, limit):
    image = image.filter(ImageFilter.UnsharpMask(radius=.75, percent=40, threshold=3))
    if path.suffix == ".png":
        # Preserve RGB for the gold spotlight. A 256-color palette bands here.
        for step in (3, 4, 5):
            buf = io.BytesIO()
            rgb = image.point(lambda v: min(255, round(v / step) * step))
            rgb.save(buf, format="PNG", optimize=True)
            data = buf.getvalue()
            if len(data) <= limit:
                break
    else:
        low, high, data = 50, 96, None
        while low <= high:
            q = (low + high) // 2
            buf = io.BytesIO()
            image.save(buf, format="WEBP", quality=q, method=6)
            if buf.tell() <= limit:
                data = buf.getvalue()
                low = q + 1
            else:
                high = q - 1
    if not data or len(data) > limit or Image.open(io.BytesIO(data)).size != image.size:
        raise ValueError(f"Check size budget for {path}")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    print(f"{path.name}: {image.size}, {len(data):,} bytes", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("backdrop", nargs="?", type=Path, default=GET / "bg-dark.webp")
    args = parser.parse_args()
    if not (SITE / "appinfo.json").is_file() or SITE.name != "standalone":
        raise RuntimeError("Build dist/standalone before capturing visuals")
    mime = {".webp": "image/webp", ".png": "image/png"}.get(args.backdrop.suffix.lower(), "image/jpeg")
    with browser(VisualsHandler) as (client, base):
        assets = screens(client, base)
        assets["backdrop"] = uri(args.backdrop.read_bytes(), mime)
        assets["icon"] = uri((ROOT / "server/mobile-assets/app-icon-512.png").read_bytes())
        client.send("Page.navigate", {"url": "about:blank"})
        wait_for(client, "location.href === 'about:blank'")
        for path, size, limit, style, layout in designs():
            encode(render(client, assets, size, style, layout), path, limit)


if __name__ == "__main__":
    main()
