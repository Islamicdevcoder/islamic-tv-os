package com.islamic.tv.sanctuary;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URI;
import java.security.MessageDigest;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.net.ssl.HttpsURLConnection;

/** GitHub release rules and bounded transfers, independent of Android. */
final class OtaRelease {
    static final String APK = "Islamic-TV-AndroidTV.apk";
    static final String SUMS = "SHA256SUMS.txt";
    static final int MAX_APK = 15 * 1024 * 1024;
    private static final String NUMBER = "(0|[1-9][0-9]*)";
    // Only stable releases qualify. Build metadata does not affect precedence.
    private static final Pattern VERSION = Pattern.compile("[vV]?" + NUMBER + "\\." + NUMBER
            + "\\." + NUMBER + "(?:\\+[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*)?");
    private static final Pattern CHECKSUM = Pattern.compile(
            "([0-9a-fA-F]{64})[ \\t]+\\*?" + Pattern.quote(APK) + "[ \\t]*");

    final String tag;
    final URI apk;
    final URI sums;

    OtaRelease(String tag, String apk, String sums) throws IOException {
        this.tag = tag;
        this.apk = trusted(URI.create(apk));
        this.sums = trusted(URI.create(sums));
    }

    static boolean newer(String tag, String installed) {
        if (tag == null || installed == null) return false;
        Matcher a = VERSION.matcher(tag);
        Matcher b = VERSION.matcher(installed);
        if (!a.matches() || !b.matches()) return false;
        for (int i = 1; i <= 3; i++) {
            String x = a.group(i), y = b.group(i);
            if (x.length() != y.length()) return x.length() > y.length();
            if (!x.equals(y)) return x.compareTo(y) > 0;
        }
        return false;
    }

    String version() {
        return tag.replaceFirst("^[vV]", "");
    }

    static URI trusted(URI uri) throws IOException {
        String host = uri.getHost();
        if (!"https".equalsIgnoreCase(uri.getScheme()) || host == null
                || !(host.equalsIgnoreCase(uri.getRawAuthority())
                    || (host + ":443").equalsIgnoreCase(uri.getRawAuthority()))
                || !("github.com".equalsIgnoreCase(host) || "api.github.com".equalsIgnoreCase(host)
                    || "objects.githubusercontent.com".equalsIgnoreCase(host)
                    || "release-assets.githubusercontent.com".equalsIgnoreCase(host))) {
            throw new IOException("Untrusted release URL");
        }
        return uri;
    }

    static byte[] expectedDigest(String sums) throws IOException {
        byte[] result = null;
        for (String line : sums.split("\\r?\\n")) {
            Matcher match = CHECKSUM.matcher(line);
            if (!match.matches()) continue;
            if (result != null) throw new IOException("Ambiguous checksum");
            String hex = match.group(1);
            result = new byte[32];
            for (int i = 0; i < result.length; i++) {
                result[i] = (byte) Integer.parseInt(hex.substring(i * 2, i * 2 + 2), 16);
            }
        }
        if (result == null) throw new IOException("Missing checksum");
        return result;
    }

    static String text(URI uri, int limit) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        download(uri, bytes, limit, null);
        return bytes.toString("UTF-8");
    }

    static void download(URI uri, OutputStream out, int limit, MessageDigest digest) throws IOException {
        for (int hops = 0; hops <= 5; hops++) {
            HttpsURLConnection conn = (HttpsURLConnection) trusted(uri).toURL().openConnection();
            try {
                conn.setInstanceFollowRedirects(false);
                conn.setUseCaches(false);
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(10000);
                conn.setRequestProperty("User-Agent", "IslamicTV-AndroidTV-OTA");
                conn.setRequestProperty("Accept-Encoding", "identity");
                int status = conn.getResponseCode();
                if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                    String location = conn.getHeaderField("Location");
                    if (location == null) throw new IOException("Missing redirect");
                    uri = uri.resolve(location);
                    continue;
                }
                if (status != 200) throw new IOException("Release unavailable");
                int length = conn.getContentLength();
                if (length > limit) throw new IOException("Download too large");
                try (InputStream in = conn.getInputStream()) {
                    copy(in, out, limit, length, digest);
                }
                return;
            } finally {
                conn.disconnect();
            }
        }
        throw new IOException("Too many redirects");
    }

    static void copy(InputStream in, OutputStream out, int limit, int length, MessageDigest digest)
            throws IOException {
        byte[] buf = new byte[16384];
        int total = 0;
        for (int n; (n = in.read(buf)) != -1;) {
            total += n;
            if (total > limit || Thread.currentThread().isInterrupted()) {
                throw new IOException("Download aborted");
            }
            if (digest != null) digest.update(buf, 0, n);
            out.write(buf, 0, n);
        }
        if (total == 0 || (length >= 0 && total != length)) {
            throw new IOException("Incomplete download");
        }
    }
}
