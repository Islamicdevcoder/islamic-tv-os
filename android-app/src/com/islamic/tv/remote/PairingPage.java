package com.islamic.tv.remote;

import java.util.function.IntFunction;

/**
 * The "choose your TV" and "connecting" pages. Colours and fonts are the app's own style sheets (PhoneAssets.pairingStyle),
 * words are the string resources. No Android classes here, so the pages can also be rendered on a PC.
 */
final class PairingPage {
    static boolean rtl(String lang) { return lang.matches("ar|ur|fa"); }

    static String esc(String text) {
        return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("'", "&#39;").replace("\"", "&quot;");
    }

    /** A single-quoted JavaScript string that is also safe inside a script element. */
    static String js(String text) {
        return "'" + text.replace("\\", "\\\\").replace("'", "\\'").replace("\n", "\\n").replace("<", "\\x3c") + "'";
    }

    private static String head(IntFunction<String> words, String theme, String css) {
        String lang = words.apply(R.string.lang);
        return "<!doctype html><html lang='" + lang + "' dir='" + (rtl(lang) ? "rtl" : "ltr") + "' data-theme='" + theme + "'><head><meta charset='utf-8'>"
            + "<meta name='viewport' content='width=device-width,initial-scale=1'>"
            + "<meta http-equiv='Content-Security-Policy' content=\"default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self'; media-src blob:; base-uri 'none'\">"
            + "<link rel='stylesheet' href='/css/fonts.css'><link rel='stylesheet' href='/css/theme.css'>"
            + "<link rel='stylesheet' href='/css/theme-sand-teal.css'><link rel='stylesheet' href='/css/theme-emerald-kiswah.css'>"
            + "<style>html,body{height:auto;overflow:visible;background:var(--navy-950)}"
            + "body{min-height:100vh;display:flex;align-items:center;justify-content:center;color:var(--alabaster);font-family:var(--f-ui)}"
            + ".spin{border:3px solid var(--gold-line);border-top-color:var(--gold);border-radius:50%;animation:s .8s linear infinite}@keyframes s{to{transform:rotate(360deg)}}"
            + css + "</style></head>";
    }

    static String connecting(IntFunction<String> words, String theme) {
        return head(words, theme, "body{flex-direction:column}.spin{width:38px;height:38px;margin-bottom:14px}p{font-size:15px;color:var(--alabaster-70)}")
            + "<body><div class='spin'></div><p>" + esc(words.apply(R.string.connecting_tv)) + "</p></body></html>";
    }

    /** A TV without a known MAC can still be reached directly, even on a different subnet. */
    static String savedTv(IntFunction<String> words, String name, String ip, String mac) {
        return "<div class='tv-row' data-ip='" + esc(ip) + "'><div class='tv-meta'><b><bdi>" + esc(name)
            + "</bdi></b><small><bdi dir='ltr'>" + esc(ip) + "</bdi></small></div><button class='wake-btn' data-mac='" + esc(mac) + "'>"
            + esc(words.apply(mac.isEmpty() ? R.string.retry : R.string.wake_connect)) + "</button></div>";
    }

    static String search(IntFunction<String> words, String theme, String message, String savedTvs, String addressField, boolean watch) {
        IntFunction<String> html = id -> esc(words.apply(id));
        IntFunction<String> js = id -> js(words.apply(id));
        return head(words, theme, "body{padding:16px}"
            + ".card{width:100%;max-width:390px;background:var(--sand-card,var(--navy-850));border:1px solid var(--gold-line);border-radius:12px;padding:18px;text-align:center;overflow-wrap:anywhere}"
            + "h1{margin:0 0 8px;font-size:22px;line-height:1.4;color:var(--gold-hi)}p{margin:0 0 14px;font-size:14px;color:var(--alabaster-70);line-height:1.6}"
            + ".watch{display:inline-flex;align-items:center;padding:6px 14px;border-radius:20px;background:var(--gold-wash);border:1px solid var(--gold-line);font-size:12px;line-height:1.5;color:var(--gold-hi);margin-bottom:16px}"
            + ".dot{flex:none;width:8px;height:8px;border-radius:50%;background:var(--emerald-hi);margin-inline-end:8px;animation:p 1.6s infinite}@keyframes p{0%,100%{opacity:1}50%{opacity:.3}}"
            + ".tv-row{display:flex;align-items:center;justify-content:space-between;background:var(--navy-900);border:1px solid var(--gold-line);border-radius:12px;padding:12px 14px;margin-bottom:10px;text-align:start}"
            + ".tv-meta{min-width:0;display:flex;flex-direction:column;gap:2px}.tv-meta b{font-size:15px;line-height:1.45}.tv-meta small{font-size:13px;text-align:start;color:var(--alabaster-70)}"
            + "input{width:100%;padding:13px;border-radius:12px;border:1px solid var(--gold-line-strong);background:var(--navy-900);color:var(--alabaster);font:16px var(--f-ui);text-align:center;direction:ltr;margin-bottom:10px;user-select:text;-webkit-user-select:text}"
            + "input::placeholder{color:var(--alabaster-50)}"
            + "button{width:100%;min-height:48px;padding:10px 16px;border-radius:999px;background:var(--gold-grad);color:var(--navy-900);font:700 15px/1.4 var(--f-ui);text-align:center;margin-bottom:10px}"
            + "button:disabled{opacity:.7}button:focus-visible,input:focus-visible,summary:focus-visible{outline:2px solid var(--gold-hi);outline-offset:2px}"
            + "#qr{background:var(--gold-wash);color:var(--gold-hi);border:1px solid var(--gold-line)}"
            + ".wake-btn{width:auto;flex:none;max-width:52%;margin:0;margin-inline-start:10px;padding:9px 12px;font-size:14px}"
            + ".found{display:flex;align-items:center;background:var(--navy-900);color:var(--alabaster);border:1px solid var(--gold-line-strong);border-radius:12px;padding:14px;text-align:start;font-weight:400}"
            + ".found svg{width:30px;height:30px;flex:none;stroke:var(--gold);fill:none;stroke-width:1.7;margin-inline-end:12px}.found span{flex:1;min-width:0}.found b{display:block;font-size:16px}.found[aria-disabled]{cursor:default}.found .ip{font-size:12px;display:inline-block;color:var(--alabaster-70);margin:0 6px}.found small{display:block;font-size:13px;color:var(--alabaster-70)}.found:active{background:var(--navy-700)}"
            + ".look{display:flex;align-items:center;justify-content:center;min-height:44px;font-size:14px;color:var(--alabaster-70)}.spin{flex:none;width:18px;height:18px;border-width:2px;margin-inline-end:10px}"
            + ".tips{list-style:disc;margin:6px 0 14px;padding:0;padding-inline-start:18px;text-align:start;font-size:13.5px;line-height:1.8;color:var(--alabaster-70)}"
            + ".manual{margin-top:8px}.manual summary{cursor:pointer;font-size:14px;padding:12px 0;min-height:48px;color:var(--gold-hi)}.manual label{display:block;font-size:14px;text-align:start;margin:2px 0 6px}.m-in{margin-top:4px}"
            + "#camera{width:100%;aspect-ratio:1;object-fit:cover;border-radius:12px;margin-bottom:10px}")
            + "<body><main class='card'>"
            + "<h1>" + html.apply(R.string.choose_tv) + "</h1><p role='status' id='st'" + (message.isEmpty() ? " hidden" : "") + ">" + esc(message) + "</p>"
            + "<div id='tvs' aria-live='polite'></div><div class='look' id='look' role='status'><span class='spin'></span><span id='lt'>" + html.apply(R.string.searching) + "</span></div>"
            + "<div class='watch' id='watch'" + (watch ? "" : " hidden") + "><span class='dot'></span><span id='wt'>" + html.apply(R.string.auto_watch) + "</span></div>"
            + savedTvs
            + "<details class='manual' id='other'><summary>" + html.apply(R.string.other_ways) + "</summary><div class='m-in'>"
            + "<ul class='tips'><li>" + html.apply(R.string.tip_on) + "</li><li>" + html.apply(R.string.tip_wifi) + "</li><li>" + html.apply(R.string.tip_vpn) + "</li></ul>"
            + "<video id='camera' autoplay muted playsinline hidden></video>"
            // pair.js switches this button between its two labels and reports a blocked camera.
            + "<button id='qr' data-scan='" + html.apply(R.string.scan_qr) + "' data-close='" + html.apply(R.string.close_camera)
            + "' data-failed='" + html.apply(R.string.camera_failed) + "'>" + html.apply(R.string.scan_qr) + "</button>"
            + "<script defer src='/jsQR.js'></script><script defer src='/pair.js'></script>"
            + "<label for='ip'>" + html.apply(R.string.tv_address) + "</label>"
            + addressField
            + "<button id='connect'>" + html.apply(R.string.pair_tv) + "</button>"
            + "</div></details></main><script>window.pairWords={"
            + "named:" + js.apply(R.string.tv_named) + ",blocked:" + js.apply(R.string.tv_blocked)
            + ",paired:" + js.apply(R.string.tv_paired) + ",tap:" + js.apply(R.string.tv_tap)
            + ",standby:" + js.apply(R.string.tv_standby) + ",connecting:" + js.apply(R.string.connecting)
            + ",more:" + js.apply(R.string.searching_more) + ",done:" + js.apply(R.string.search_done)
            + ",none:" + js.apply(R.string.search_none) + ",wake:" + js.apply(R.string.wake_connect)
            + ",waking:" + js.apply(R.string.waking) + ",sent:" + js.apply(R.string.wake_sent)
            + ",failed:" + js.apply(R.string.wake_failed) + ",retry:" + js.apply(R.string.retry)
            + "};</script></body></html>";
    }
}
