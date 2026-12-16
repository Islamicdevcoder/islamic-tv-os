package com.islamic.tv.remote;

import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.SequenceInputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

/** Same-origin HTTPS asset loader. No listening socket and no filesystem URLs. */
final class PhoneAssets {
    static final String ORIGIN = "https://appassets.androidplatform.net";
    static final String START = ORIGIN + "/index.html?demo=1";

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

    static WebResourceResponse missing() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    static WebResourceResponse open(AssetManager assets, String path) {
        if (path == null || !path.startsWith("/") || path.contains("..") || path.contains("//")
                || path.contains("\\") || path.indexOf('\0') >= 0) return missing();
        String mime;
        switch (path.substring(path.lastIndexOf('.') + 1)) {
            case "html": mime = "text/html"; break;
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
                    Collections.singletonMap("Content-Security-Policy",
                        "script-src 'self' 'unsafe-inline'; frame-src 'none'; object-src 'none'; base-uri 'none'"),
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

    // addJavascriptInterface is exposed to every frame. Enforce a frame-free
    // Studio document before any page script runs, and never follow redirects.
    static WebResourceResponse studio(String base, String guard) {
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
                        new SequenceInputStream(new ByteArrayInputStream(guard.getBytes(StandardCharsets.UTF_8)),
                                connection.getInputStream()));
            }
        } catch (IOException | SecurityException e) {
            // A non-2xx response triggers the normal offline/reconnect flow.
        }
        if (connection != null) connection.disconnect();
        return new WebResourceResponse("text/plain", "UTF-8", 502, "Bad Gateway",
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }
}
