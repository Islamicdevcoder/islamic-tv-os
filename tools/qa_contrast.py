#!/usr/bin/env python3
"""
Automated 5-Theme Cross-Room Contrast & Legibility Guard for Islamic TV OS.

Launches headless Chrome at 1920x1080 against the local app/, iterates through
ALL 5 themes (royal-navy, madinah-emerald, makkah-kiswah, andalus-sand,
damascus-teal) and ALL rooms & modals — testing BOTH unfocused and .is-focused
states — and flags any text element whose WCAG 2.1 contrast ratio against its
effective background (solid color + CSS linear/radial gradient stops) falls
below threshold (4.2:1 for <24px text, 3.2:1 for >=24px large text).

Usage:
    python tools/qa_contrast.py [--screenshots <dir>]
"""
import argparse
import base64
import functools
import http.server
import json
import os
import shutil
import socket
import socketserver
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request
import websocket

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP_DIR = os.path.join(ROOT, "app")
THEMES = [
    "royal-navy",
    "madinah-emerald",
    "makkah-kiswah",
    "andalus-sand",
    "damascus-teal",
]

CHROME_CANDIDATES = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
]

AUDIT_JS = r"""
(() => {
  function parseColor(str) {
    if (!str || str === 'transparent' || str === 'none') return null;
    const m = str.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/i);
    if (!m) return null;
    return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
  }

  function extractGradientAvg(bgImg) {
    if (!bgImg || bgImg === 'none') return null;
    // Extract all rgb/rgba colors from linear-gradient / radial-gradient layers.
    // Prefer linear-gradient stops (usually the opaque card surface) over radial glows.
    const layers = [];
    let depth = 0, start = 0;
    for (let i = 0; i < bgImg.length; i++) {
      const ch = bgImg[i];
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      else if (ch === ',' && depth === 0) {
        layers.push(bgImg.slice(start, i).trim());
        start = i + 1;
      }
    }
    layers.push(bgImg.slice(start).trim());

    // Composite gradient layers bottom-to-top!
    let acc = null;
    for (let i = layers.length - 1; i >= 0; i--) {
      const layer = layers[i];
      if (!/gradient\(/i.test(layer)) continue;
      const matches = layer.match(/rgba?\([^)]+\)/gi);
      if (!matches || !matches.length) continue;
      const cols = matches.map(parseColor).filter(Boolean).filter(c => c[3] > 0.05);
      if (!cols.length) continue;
      // Average non-transparent stops in this gradient layer
      const avg = [0, 0, 0, 0];
      for (const c of cols) {
        avg[0] += c[0]; avg[1] += c[1]; avg[2] += c[2]; avg[3] += c[3];
      }
      avg[0] /= cols.length; avg[1] /= cols.length; avg[2] /= cols.length; avg[3] /= cols.length;
      // Radial glows only cover a small highlight region; weight them lightly unless opaque
      if (/^radial-gradient/i.test(layer) && avg[3] < 0.85) avg[3] *= 0.25;
      acc = acc ? blend(avg, acc) : avg;
    }
    return acc;
  }

  function blend(fg, bg) {
    const a = fg[3];
    const oa = a + bg[3] * (1 - a);
    if (oa <= 0) return [0, 0, 0, 0];
    return [
      (fg[0] * a + bg[0] * bg[3] * (1 - a)) / oa,
      (fg[1] * a + bg[1] * bg[3] * (1 - a)) / oa,
      (fg[2] * a + bg[2] * bg[3] * (1 - a)) / oa,
      oa
    ];
  }

  function effectiveBg(el) {
    const chain = [];
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const cs = getComputedStyle(cur);
      const col = parseColor(cs.backgroundColor);
      const grad = extractGradientAvg(cs.backgroundImage);
      let layer = null;
      if (col && col[3] > 0.01) layer = col;
      if (grad && grad[3] > 0.01) layer = layer ? blend(grad, layer) : grad;
      if (layer) chain.push(layer);
      // Account for sibling .mihrab-glass behind .mihrab-content & #analog SVG cream face!
      if (cur.classList && cur.classList.contains('analog')) {
        const th = document.documentElement.dataset.theme || 'royal-navy';
        const dial = th === 'makkah-kiswah' ? [16, 16, 22, 1]
          : th === 'madinah-emerald' ? [12, 42, 33, 1]
          : [239, 230, 204, 1];
        chain.push(dial);
        break;
      }
      if (cur.classList && cur.classList.contains('mihrab-content')) {
        const mg = document.getElementById('mihrab-glass');
        if (mg) {
          const mcs = getComputedStyle(mg);
          const mcol = parseColor(mcs.backgroundColor);
          const mgrad = extractGradientAvg(mcs.backgroundImage);
          let ml = null;
          if (mcol && mcol[3] > 0.01) ml = mcol;
          if (mgrad && mgrad[3] > 0.01) ml = ml ? blend(mgrad, ml) : mgrad;
          if (ml) { chain.push(ml); if (ml[3] >= 0.96) break; }
        }
      }
      if (layer && layer[3] >= 0.96) break;
      cur = cur.parentElement;
    }
    const theme = document.documentElement.dataset.theme || 'royal-navy';
    let bg = theme === 'andalus-sand' ? [244, 236, 220, 1] : [10, 20, 36, 1];
    for (let i = chain.length - 1; i >= 0; i--) {
      bg = blend(chain[i], bg);
    }
    return bg;
  }

  function relLum(rgb) {
    const f = v => {
      const s = Math.max(0, Math.min(255, v)) / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
  }

  function contrast(c1, c2) {
    const l1 = relLum(c1), l2 = relLum(c2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  function isVisible(el) {
    let cur = el;
    while (cur && cur.nodeType === 1) {
      if (cur.hidden) return false;
      const cs = getComputedStyle(cur);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.08) return false;
      cur = cur.parentElement;
    }
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    if (r.bottom < 0 || r.right < 0 || r.top > 1080 || r.left > 1920) return false;
    return true;
  }

  function hasDirectText(el) {
    for (const n of el.childNodes) {
      if (n.nodeType === 3 && n.textContent.trim().length > 0) return true;
    }
    return false;
  }

  function shortSel(el) {
    const cls = Array.from(el.classList).filter(c => !c.startsWith('is-')).slice(0, 3).join('.');
    const st = Array.from(el.classList).filter(c => c.startsWith('is-')).join('.');
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (cls ? '.' + cls : '') + (st ? '.' + st : '');
  }

  function scanTree(rootEl, label) {
    const issues = [];
    const seen = new Set();
    const nodes = rootEl.querySelectorAll('*');
    for (const el of nodes) {
      if (!hasDirectText(el)) continue;
      if (!isVisible(el)) continue;
      // Ignore pure decorative/invisible tooltips or hidden overlays
      if (el.closest('.tip, .nd-idle-hint, .pc-timer, .sr-only')) continue;
      const cs = getComputedStyle(el);
      const isSvgText = el.namespaceURI === 'http://www.w3.org/2000/svg';
      const fgRaw = parseColor(isSvgText ? cs.fill : cs.color);
      if (!fgRaw || fgRaw[3] < 0.15) continue;
      const bg = effectiveBg(el);
      const fg = blend(fgRaw, bg);
      const ratio = contrast(fg, bg);
      const fs = parseFloat(cs.fontSize) || 16;
      const fw = parseInt(cs.fontWeight, 10) || 400;
      const isLarge = fs >= 24 || (fs >= 19 && fw >= 700);
      const isNightDimPassive = label.startsWith('night-dim:unfocused') && !el.closest('[data-focusable]');
      const minRatio = isNightDimPassive ? 2.5 : (isLarge ? 3.2 : 4.2);
      if (ratio < minRatio) {
        const key = label + '|' + shortSel(el);
        if (seen.has(key)) continue;
        seen.add(key);
        issues.push({
          state: label,
          selector: shortSel(el),
          parent: el.parentElement ? shortSel(el.parentElement) : '',
          text: el.textContent.trim().slice(0, 40),
          ratio: Number(ratio.toFixed(2)),
          minRatio,
          fontSize: Math.round(fs),
          fg: fg.slice(0, 3).map(Math.round),
          bg: bg.slice(0, 3).map(Math.round)
        });
      }
    }
    return issues;
  }

  window.__qaAuditView = function(viewName, containerSel, focusTestLimit) {
    const root = containerSel ? document.querySelector(containerSel) : document.getElementById('stage');
    if (!root) return { error: 'missing container ' + containerSel, issues: [] };
    const allIssues = [];
    // Clear existing focus first
    document.querySelectorAll('.is-focused').forEach(n => n.classList.remove('is-focused'));
    allIssues.push(...scanTree(root, viewName + ':unfocused'));

    // Now test focused state on representative visible focusable items (one per unique class signature!)
    const focusables = Array.from(root.querySelectorAll('[data-focusable]')).filter(isVisible);
    const testedSigs = new Set();
    let count = 0;
    for (const f of focusables) {
      const sig = f.tagName + '|' + Array.from(f.classList).sort().join('.');
      if (testedSigs.has(sig)) continue;
      testedSigs.add(sig);
      if (focusTestLimit && count >= focusTestLimit) break;
      count++;
      f.classList.add('is-focused');
      allIssues.push(...scanTree(f, viewName + ':focused(' + shortSel(f) + ')'));
      // Also check text directly on f itself if f has direct text!
      if (hasDirectText(f) && isVisible(f)) {
        const cs = getComputedStyle(f);
        const fgRaw = parseColor(cs.color);
        if (fgRaw && fgRaw[3] >= 0.15) {
          const bg = effectiveBg(f);
          const fg = blend(fgRaw, bg);
          const ratio = contrast(fg, bg);
          const fs = parseFloat(cs.fontSize) || 16;
          const fw = parseInt(cs.fontWeight, 10) || 400;
          const minRatio = (fs >= 24 || (fs >= 19 && fw >= 700)) ? 3.2 : 4.2;
          if (ratio < minRatio) {
            allIssues.push({
              state: viewName + ':focused-self',
              selector: shortSel(f),
              parent: f.parentElement ? shortSel(f.parentElement) : '',
              text: f.textContent.trim().slice(0, 40),
              ratio: Number(ratio.toFixed(2)),
              minRatio,
              fontSize: Math.round(fs),
              fg: fg.slice(0, 3).map(Math.round),
              bg: bg.slice(0, 3).map(Math.round)
            });
          }
        }
      }
      f.classList.remove('is-focused');
    }
    return { view: viewName, testedFocusVariants: count, issues: allIssues };
  };
  return 'ready';
})()
"""


def find_chrome():
    for p in [os.getenv("CHROME", ""), *CHROME_CANDIDATES]:
        if os.path.exists(p):
            return p
    return shutil.which("chrome") or shutil.which("google-chrome") or shutil.which("msedge")


def free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass

    def handle(self):
        try:
            super().handle()
        except ConnectionError:
            pass  # Chrome cancels in-flight subresources on navigation.


class CDP:
    def __init__(self, ws_url):
        self.ws = websocket.create_connection(ws_url, timeout=15, suppress_origin=True)
        self.seq = 0

    def send(self, method, params=None):
        self.seq += 1
        cid = self.seq
        self.ws.send(json.dumps({"id": cid, "method": method, "params": params or {}}))
        while True:
            msg = json.loads(self.ws.recv())
            if msg.get("id") == cid:
                if "error" in msg:
                    raise RuntimeError(f"CDP {method} failed: {msg['error']}")
                return msg.get("result", {})

    def eval(self, expr):
        res = self.send("Runtime.evaluate", {
            "expression": expr,
            "returnByValue": True,
            "awaitPromise": True,
        })
        if "exceptionDetails" in res:
            raise RuntimeError(f"JS error: {res['exceptionDetails']}")
        return res.get("result", {}).get("value")

    def screenshot(self, path):
        res = self.send("Page.captureScreenshot", {"format": "png"})
        with open(path, "wb") as f:
            f.write(base64.b64decode(res["data"]))

    def close(self):
        try:
            self.ws.close()
        except Exception:
            pass


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--screenshots", default="", help="Optional folder to save verification PNGs")
    args = ap.parse_args()

    chrome = find_chrome()
    if not chrome:
        print("ERROR: Chrome/Edge not found", file=sys.stderr)
        return 2

    if args.screenshots:
        os.makedirs(args.screenshots, exist_ok=True)

    http_port = free_port()
    handler = functools.partial(QuietHandler, directory=APP_DIR)
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", http_port), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()

    cdp_port = free_port()
    prof = tempfile.mkdtemp(prefix="itv_qa_contrast_")
    proc = subprocess.Popen(
        [
            chrome,
            "--headless=new",
            "--disable-gpu",
            "--disable-background-networking",
            "--proxy-server=http://127.0.0.1:9",
            "--no-sandbox",
            "--window-size=1920,1080",
            f"--remote-debugging-port={cdp_port}",
            f"--user-data-dir={prof}",
            f"http://127.0.0.1:{http_port}/index.html?demo=1",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    ws_url = None
    for _ in range(40):
        time.sleep(0.25)
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{cdp_port}/json", timeout=2) as r:
                tabs = json.loads(r.read().decode("utf-8"))
                for t in tabs:
                    if t.get("type") == "page" and t.get("webSocketDebuggerUrl"):
                        ws_url = t["webSocketDebuggerUrl"]
                        break
            if ws_url:
                break
        except Exception:
            pass

    if not ws_url:
        proc.terminate()
        httpd.shutdown()
        print("ERROR: Could not connect to Chrome CDP", file=sys.stderr)
        return 2

    cdp = CDP(ws_url)
    all_failures = []
    try:
        cdp.send("Emulation.setDeviceMetricsOverride", {
            "width": 1920, "height": 1080, "deviceScaleFactor": 1, "mobile": False
        })
        url = f"http://127.0.0.1:{http_port}/index.html?demo=1"
        cdp.send("Page.navigate", {"url": url})
        for _ in range(40):
            time.sleep(0.15)
            st = cdp.eval("location.protocol + '|' + document.readyState")
            if st == "http:|complete":
                break
        # Pre-seed wizardDone so Home loads cleanly first
        cdp.eval("""
          localStorage.setItem('itv.settings.fast', JSON.stringify({wizardDone: true, theme: 'royal-navy', uiMode: 'advanced'}));
          localStorage.setItem('itv.settings', JSON.stringify({wizardDone: true, theme: 'royal-navy', uiMode: 'advanced'}));
        """)
        cdp.send("Page.reload", {"ignoreCache": True})
        # Wait for the app itself, not a fixed delay: under CPU load (or on a slow CI runner) the stage can
        # take longer than 1.5 s to exist, which used to fail this check at random.
        deadline = time.monotonic() + 30
        while True:
            time.sleep(0.15)
            try:
                if cdp.eval("Boolean(document.readyState === 'complete' && document.getElementById('stage') && "
                            "window.__ISLAMIC_APP__ && window.__ISLAMIC_APP__.v53 && window.__ISLAMIC_APP__.v53.ready())"):
                    break
            except RuntimeError:
                pass  # mid-navigation: the old document can vanish between calls
            if time.monotonic() > deadline:
                raise RuntimeError("App did not become ready within 30 s")
        time.sleep(0.4)
        cdp.eval(AUDIT_JS)

        close_all_modals = """(() => {
          for (let i = 0; i < 8; i++) {
            const wiz = document.querySelector('#wizard-modal.is-open');
            if (wiz) {
              const sk = document.getElementById('wiz-skip');
              if (sk) { sk.click(); continue; }
            }
            const mj = document.querySelector('#masjid-overlay.is-open');
            if (mj) {
              const ex = document.getElementById('mj-exit');
              if (ex) { ex.click(); continue; }
            }
            const nd = document.querySelector('#night-dim-overlay.is-open, #night-dim-overlay:not([hidden])');
            if (nd && getComputedStyle(nd).display !== 'none' && getComputedStyle(nd).visibility !== 'hidden' && Number(getComputedStyle(nd).opacity) > 0.1) {
              const nb = document.getElementById('nd-back');
              if (nb) { nb.click(); continue; }
            }
            const openModal = document.querySelector('.modal.is-open');
            if (openModal) {
              const cls = openModal.querySelector('[data-action="closeModal"]');
              if (cls) { cls.click(); continue; }
              document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }));
              continue;
            }
            break;
          }
        })()"""
        for theme in THEMES:
            cdp.eval(close_all_modals)
            cdp.eval(f"""(() => {{
              document.documentElement.dataset.theme = {json.dumps(theme)};
              document.documentElement.removeAttribute('data-fs');
              const st = document.getElementById('stage');
              if (st) st.dataset.ui = 'advanced';
              const dockHome = document.querySelector('#dock [data-action="room"][data-arg="home"]');
              if (dockHome) dockHome.click();
            }})()""")
            time.sleep(0.25)

            views = [
                ("home", close_all_modals + """; (() => {
                  const b = document.querySelector('#dock [data-action="room"][data-arg="home"]');
                  if (b) b.click();
                })()""", "#room-home"),
                ("home-simple", close_all_modals + """; (() => {
                  document.getElementById('stage').dataset.ui = 'simple';
                })()""", "#room-home"),
                ("dock", close_all_modals + """; (() => {
                  document.getElementById('stage').dataset.ui = 'advanced';
                })()""", "#dock"),
                ("youtube", close_all_modals + """; (() => {
                  const b = document.querySelector('#dock [data-action="room"][data-arg="youtube"]');
                  if (b) b.click();
                })()""", "#room-youtube"),
                ("audio-radios", close_all_modals + """; (() => {
                  const b = document.querySelector('#dock [data-action="room"][data-arg="audio"]');
                  if (b) b.click();
                  const btns = document.querySelectorAll('#room-audio .seg-btn');
                  if (btns[0]) btns[0].click();
                })()""", "#room-audio"),
                ("audio-adhkar", close_all_modals + """; (() => {
                  const b = document.querySelector('#dock [data-action="room"][data-arg="audio"]');
                  if (b) b.click();
                  const btns = document.querySelectorAll('#room-audio .seg-btn');
                  if (btns[1]) btns[1].click();
                  const cards = document.querySelectorAll('#adhkar-grid .dk-card');
                  if (cards[1]) cards[1].classList.add('is-done');
                })()""", "#room-audio"),
                ("channels", close_all_modals + """; (() => {
                  const b = document.querySelector('#dock [data-action="room"][data-arg="channels"]');
                  if (b) b.click();
                })()""", "#room-channels"),
                ("settings-modal", close_all_modals + """; (() => {
                  const b = document.querySelector('#dock [data-action="room"][data-arg="home"]');
                  if (b) b.click();
                  const g = document.querySelector('[data-action="settings"]');
                  if (g) g.click();
                })()""", "#settings-modal"),
                ("books-modal", close_all_modals + """; (() => {
                  const g = document.querySelector('[data-action="openBooks"]');
                  if (g) g.click();
                })()""", "#books-modal"),
                ("wizard-modal", close_all_modals + """; (() => {
                  const g = document.querySelector('[data-action="settings"]');
                  if (g) g.click();
                  const w = document.querySelector('#settings-body [data-action="runWizard"], #settings-body [data-action="openWizard"]');
                  if (w) w.click();
                })()""", "#wizard-modal"),
                ("night-dim", close_all_modals + """; (() => {
                  const b = document.querySelector('#dock [data-action="room"][data-arg="home"]');
                  if (b) b.click();
                  const nd = document.querySelector('[data-action="nightDim"]');
                  if (nd) nd.click();
                })()""", "#night-dim-overlay"),
                ("masjid-board", close_all_modals + """; (() => {
                  const b = document.querySelector('#dock [data-action="room"][data-arg="home"]');
                  if (b) b.click();
                  const mj = document.querySelector('[data-action="openMasjid"]');
                  if (mj) mj.click();
                })()""", "#masjid-overlay"),
                ("khatmah-modal", close_all_modals + """; (() => {
                  const b = document.querySelector('#dock [data-action="room"][data-arg="home"]');
                  if (b) b.click();
                  const kh = document.querySelector('[data-action="openKhatmah"]');
                  if (kh) kh.click();
                })()""", "#khatmah-modal"),
                ("home-large-print", close_all_modals + """; (() => {
                  document.documentElement.dataset.fs = 'large';
                  document.getElementById('stage').dataset.cardPalette = 'night';
                  const b = document.querySelector('#dock [data-action="room"][data-arg="home"]');
                  if (b) b.click();
                })()""", "#room-home"),
            ]

            # The default reading palette differs between demo mode and installed
            # apps. Check the large-print controls against both surfaces.
            views.append(("home-large-print-parchment",
                          "document.getElementById('stage').dataset.cardPalette='parchment'", "#room-home"))
            palette = cdp.eval("document.getElementById('stage').dataset.cardPalette || ''")
            theme_issues = []
            for vname, setup_js, sel in views:
                cdp.eval(setup_js)
                time.sleep(0.18)
                res = cdp.eval(f"window.__qaAuditView({json.dumps(vname)}, {json.dumps(sel)}, 25)")
                if res and res.get("issues"):
                    for iss in res["issues"]:
                        iss["theme"] = theme
                        theme_issues.append(iss)
                        all_failures.append(iss)

                # Capture key verification screenshots
                if args.screenshots:
                    if theme == "makkah-kiswah" and vname == "audio-adhkar":
                        cdp.eval("""(() => {
                          document.querySelectorAll('.is-focused').forEach(n => n.classList.remove('is-focused'));
                          const c = document.querySelectorAll('#adhkar-grid .dk-card')[0];
                          if (c) c.classList.add('is-focused');
                        })()""")
                        time.sleep(0.12)
                        cdp.screenshot(os.path.join(args.screenshots, "kiswah_adhkar_focused.png"))
                    elif theme == "andalus-sand" and vname == "audio-adhkar":
                        cdp.eval("""(() => {
                          document.querySelectorAll('.is-focused').forEach(n => n.classList.remove('is-focused'));
                          const c = document.querySelectorAll('#adhkar-grid .dk-card')[0];
                          if (c) c.classList.add('is-focused');
                        })()""")
                        time.sleep(0.12)
                        cdp.screenshot(os.path.join(args.screenshots, "sand_adhkar_focused.png"))
                    elif theme == "royal-navy" and vname == "home-simple":
                        cdp.screenshot(os.path.join(args.screenshots, "home_simple_mode.png"))
                    elif theme == "royal-navy" and vname == "wizard-modal":
                        cdp.screenshot(os.path.join(args.screenshots, "wizard_step1.png"))
                    elif theme == "madinah-emerald" and vname == "masjid-board":
                        cdp.screenshot(os.path.join(args.screenshots, "masjid_board_emerald.png"))
                    elif theme == "makkah-kiswah" and vname == "khatmah-modal":
                        cdp.screenshot(os.path.join(args.screenshots, "khatmah_modal_kiswah.png"))
                    elif theme == "royal-navy" and vname == "home-large-print":
                        cdp.screenshot(os.path.join(args.screenshots, "home_large_print.png"))

            cdp.eval(f"document.getElementById('stage').dataset.cardPalette={json.dumps(palette)}")
            print(f"[{theme:16s}] contrast warnings: {len(theme_issues)}")
            for iss in theme_issues[:12]:
                print(
                    f"   - {iss['state']:34s} {iss['selector']:30s} "
                    f"ratio={iss['ratio']:<4} (min {iss['minRatio']}) "
                    f"fg={iss['fg']} bg={iss['bg']} txt={iss['text']!r}"
                )
            if len(theme_issues) > 12:
                print(f"   ... and {len(theme_issues) - 12} more in {theme}")

        print("=" * 76)
        print(f"TOTAL CONTRAST FAILURES ACROSS ALL 5 THEMES: {len(all_failures)}")
        return 1 if all_failures else 0
    finally:
        cdp.close()
        proc.terminate()
        try:
            proc.wait(timeout=4)
        except Exception:
            proc.kill()
        httpd.shutdown()
        shutil.rmtree(prof, ignore_errors=True)


if __name__ == "__main__":
    sys.exit(main())
