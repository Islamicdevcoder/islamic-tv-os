package com.islamic.tv.remote;

import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashMap;
import java.util.Locale;

/** Same-origin HTTPS asset loader. No listening socket and no filesystem URLs. */
final class PhoneAssets {
    static final String ORIGIN = "https://appassets.androidplatform.net";
    static final String START = ORIGIN + "/index.html";

    // The official YouTube API runs only in this separately intercepted origin.
    static final String PLAYER = "https://com.islamic.tv.remote";
    private static final String POLICY = "script-src 'self'; frame-src " + PLAYER
            + "; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";

    // Called only for the top-level GET. Subresource fetches must never receive a token,
    // including same-origin requests from a document navigated inside a child frame.
    static WebResourceResponse index(AssetManager assets, String token) {
        try (java.util.Scanner scan = new java.util.Scanner(assets.open("www/index.html"), "UTF-8")) {
            String html = scan.useDelimiter("\\A").next();
            String boot = "<script src=\"js/preboot.js\"></script>";
            if (!html.contains(boot)) return missing();
            String bridge = "<script src=\"phone.js\" data-bridge=\"" + token + "\"></script>";
            return document(html.replace(boot, bridge + boot), POLICY);
        } catch (IOException | java.util.NoSuchElementException invalid) {
            return missing();
        }
    }

    static WebResourceResponse player(AssetManager assets, Uri uri) {
        if ((PLAYER + "/phone.js").equals(uri.toString())) return open(assets, "/phone.js");
        if (!(PLAYER + "/embed").equals(uri.toString())) return missing();
        return document("<!doctype html><meta charset=utf-8>"
                + "<style>body,iframe{margin:0;border:0;width:100%;height:100vh;display:block}</style>"
                + "<div id=player></div><script src=\"/phone.js\"></script>",
                "script-src 'self' https://www.youtube.com https://s.ytimg.com; "
                + "frame-src https://www.youtube.com https://www.youtube-nocookie.com; "
                + "frame-ancestors " + ORIGIN + "; object-src 'none'; base-uri 'none'");
    }

    private static WebResourceResponse document(String html, String policy) {
        HashMap<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-store");
        headers.put("Content-Security-Policy", policy);
        headers.put("X-Content-Type-Options", "nosniff");
        return new WebResourceResponse("text/html", "UTF-8", 200, "OK", headers,
                new ByteArrayInputStream(html.getBytes(StandardCharsets.UTF_8)));
    }

    static boolean local(Uri url) {
        return url != null && "https".equals(url.getScheme())
                && "appassets.androidplatform.net".equals(url.getEncodedAuthority());
    }

    // A fixed, intercepted HTTPS origin allows camera access in the pairing
    // page. Never cache this page; it contains the user's local TV list.
    static WebResourceResponse pairing(String html) {
        return new WebResourceResponse("text/html", "UTF-8", 200, "OK",
                Collections.singletonMap("Cache-Control", "no-store"),
                new ByteArrayInputStream(html.getBytes(StandardCharsets.UTF_8)));
    }

    /** The app's own fonts and theme colours, the only style files the pairing pages may load. */
    static boolean pairingStyle(String path) {
        return path != null && path.matches("/css/(fonts|theme|theme-sand-teal|theme-emerald-kiswah)\\.css|/assets/fonts/[A-Za-z0-9-]+\\.woff2");
    }

    static WebResourceResponse missing() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    static WebResourceResponse open(AssetManager assets, String path) {
        if (path == null || !path.startsWith("/") || path.contains("..") || path.contains("//")
                || path.contains("\\") || path.indexOf('\0') >= 0) return missing();
        int dot = path.lastIndexOf('.');
        if (dot < 0) return missing();
        String mime;
        switch (path.substring(dot + 1).toLowerCase(Locale.ROOT)) {
            case "js": mime = "application/javascript"; break;
            case "json": mime = "application/json"; break;
            case "txt": mime = "text/plain"; break;
            case "css": mime = "text/css"; break;
            case "woff2": mime = "font/woff2"; break;
            case "webp": mime = "image/webp"; break;
            case "png": mime = "image/png"; break;
            case "svg": mime = "image/svg+xml"; break;
            case "ogg": mime = "audio/ogg"; break;
            default: return missing();
        }
        try {
            InputStream input = assets.open("www" + path);
            String charset = mime.startsWith("text/") || mime.startsWith("application/") ? "UTF-8" : null;
            return new WebResourceResponse(mime, charset, 200, "OK",
                    Collections.singletonMap("Content-Security-Policy", POLICY),
                    input);
        } catch (IOException missing) {
            return missing();
        }
    }

    static String studioGuard(AssetManager assets) {
        try (java.util.Scanner scan = new java.util.Scanner(assets.open("www/studio-storage.js"), "UTF-8")) {
            return "<!doctype html><script>" + scan.useDelimiter("\\A").next() + "</script>";
        } catch (IOException | java.util.NoSuchElementException missing) {
            throw new IllegalStateException("Missing Studio storage guard", missing);
        }
    }

    // The 6.1 Studio fleet is private to its script. Upgrade its existing peer
    // health check in memory, without injecting any PIN into the document/URL.
    // Newer companions that restore peers themselves need no compatibility code.
    static String restorePeerPins(String page) {
        String marker = "if (paired) {\n        tvStateCache[tv.id] = st;";
        if (page.contains("getSavedPinForHost")
                || !page.contains("async function pingTv(tv, quiet)") || !page.contains(marker)) return page;
        return page.replace("ab.getSavedPin(tv.deviceId)", "ab.getSavedPinForHost(absBase(tv),tv.deviceId)")
                .replace("ab.saveDevicePin(deviceId, pin)", "ab.saveDevicePinForHost(absBase(tv),deviceId,pin)")
                .replace(marker,
                "if (!paired && tv !== activeTv() && Number(tv.port) === 8085 && st.deviceId && "
                + "tv._checkedPinId !== st.deviceId && window.AndroidBridge) {"
                + "const candidate=String(AndroidBridge.getSavedPinForHost(base,st.deviceId)||'');"
                + "if (/^[0-9]{4}$/.test(candidate)) {"
                + "let verified;try{verified=await getState({...tv,pin:candidate},2500)}"
                + "catch(e){if(e.auth&&base===absBase(tv))tv._checkedPinId=st.deviceId;throw e;}"
                + "if(base!==absBase(tv)||gen!==activeTvGen||pin!==pinOf(tv)||tv===activeTv()"
                + "||verified.tv.deviceId!==st.deviceId)return;"
                + "tv.deviceId=st.deviceId;tv.pin=candidate;tv._checkedPinId=st.deviceId;"
                + "tvStateCache[tv.id]=verified;rememberMac(tv,verified);"
                + "}} " + marker);
    }

    private static InputStream studioPage(HttpURLConnection connection, String guard) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (InputStream stream = connection.getInputStream()) {
            byte[] chunk = new byte[16384];
            int n;
            while ((n = stream.read(chunk)) != -1) {
                if (bytes.size() + n > 4 * 1024 * 1024) throw new IOException("Oversized Studio document");
                bytes.write(chunk, 0, n);
            }
        } finally { connection.disconnect(); }
        String page = bytes.toString("UTF-8").replace("\r\n", "\n");
        return new ByteArrayInputStream((guard + restorePeerPins(page)).getBytes(StandardCharsets.UTF_8));
    }

    // addJavascriptInterface is exposed to every frame. Enforce a frame-free
    // Studio document before any page script runs, and never follow redirects.
    static WebResourceResponse studio(String base, String guard, boolean selectOrigin) {
        // A picker tap or a QR code selects this TV even if its Studio last controlled a peer.
        if (selectOrigin) guard += TvTarget.SELECT_ORIGIN;
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(base + "/customize").openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(3000);
            connection.setReadTimeout(5000);
            if (connection.getResponseCode() == 200) {
                return new WebResourceResponse("text/html", "UTF-8", 200, "OK",
                        Collections.singletonMap("Content-Security-Policy",
                            "frame-src 'none'; object-src 'none'; script-src 'self' 'unsafe-inline'; base-uri 'none'"),
                        studioPage(connection, guard));
            }
        } catch (IOException | SecurityException e) {
            // A non-2xx response triggers the normal offline/reconnect flow.
        }
        if (connection != null) connection.disconnect();
        return new WebResourceResponse("text/plain", "UTF-8", 502, "Bad Gateway",
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }
}
