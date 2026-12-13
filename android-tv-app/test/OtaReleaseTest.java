package com.islamic.tv.sanctuary;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.URL;
import java.net.URLConnection;
import java.net.URLStreamHandler;
import java.security.MessageDigest;
import java.security.cert.Certificate;
import javax.net.ssl.HttpsURLConnection;

/** Run on a host JVM. The HTTPS handler below never opens a socket. */
public final class OtaReleaseTest {
    private static final String SHA = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
    private static final URI START = URI.create("https://github.com/0");
    private static int checks;

    private interface Attempt { void run() throws IOException; }

    private static void rejects(Attempt attempt) throws IOException {
        try {
            attempt.run();
            throw new AssertionError("Expected rejection at check " + checks);
        } catch (IOException expected) {
            checks++;
        }
    }

    private static void check(boolean ok) {
        if (!ok) throw new AssertionError("Failed check " + checks);
        checks++;
    }

    public static void main(String[] args) throws Exception {
        for (String tag : new String[]{"v5.2.1", "5.10.0", "6.0.0+build.1", "v10.0.0"}) {
            check(OtaRelease.newer(tag, "5.2.0"));
        }
        for (String tag : new String[]{"v5.1.99", "v5.2.0", "5.2.0+1", "v5.3.0-rc.1",
                "5.03.0", "5.2", "6.0.0.1", "v6.0.0 junk"}) {
            check(!OtaRelease.newer(tag, "5.2.0"));
        }
        for (String host : new String[]{"github.com", "api.github.com:443", "objects.githubusercontent.com",
                "release-assets.githubusercontent.com"}) {
            URI uri = URI.create("https://" + host + "/a?token=a%2Fb");
            check(OtaRelease.trusted(uri).equals(uri));
        }
        for (String url : new String[]{"http://github.com/", "https://github.com.evil.example/",
                "https://evil.example@github.com/", "https://github.com@evil.example/",
                "https://github.com:444/", "https://github.com./", "file:///example"}) {
            rejects(() -> OtaRelease.trusted(URI.create(url)));
        }

        String line = SHA + "  " + OtaRelease.APK;
        byte[] expected = OtaRelease.expectedDigest(SHA + "  Other.apk\r\n" + line + "\r\n");
        check(MessageDigest.isEqual(expected, OtaRelease.expectedDigest(SHA.toUpperCase() + " *" + OtaRelease.APK)));
        rejects(() -> OtaRelease.expectedDigest(line + ".bak"));
        rejects(() -> OtaRelease.expectedDigest(line.substring(1)));
        rejects(() -> OtaRelease.expectedDigest("z" + line.substring(1)));
        rejects(() -> OtaRelease.expectedDigest(line + "\n" + line));
        rejects(() -> OtaRelease.expectedDigest(SHA + "  folder/" + OtaRelease.APK));

        URL.setURLStreamHandlerFactory(protocol -> !"https".equals(protocol) ? null : new URLStreamHandler() {
            @Override protected URLConnection openConnection(URL url) { return new Fixture(url); }
        });
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        OtaRelease.download(START, out, 3, digest);
        check(out.toString("UTF-8").equals("abc"));
        check(MessageDigest.isEqual(expected, digest.digest()));
        check(!MessageDigest.isEqual(expected, digest.digest(new byte[]{1})));
        rejects(() -> OtaRelease.text(START, 2));
        rejects(() -> OtaRelease.text(START.resolve("/-1"), 3));
        rejects(() -> OtaRelease.text(START.resolve("/foreign"), 3));
        rejects(() -> OtaRelease.copy(new ByteArrayInputStream(new byte[]{1}), out, 2, 2, null));
        System.out.println("Passed " + checks + " OTA checks");
    }

    private static final class Fixture extends HttpsURLConnection {
        Fixture(URL url) { super(url); }
        @Override public int getResponseCode() {
            if (!"github.com".equals(url.getHost()) || getInstanceFollowRedirects()
                    || getConnectTimeout() != 10000 || getReadTimeout() != 10000
                    || !"IslamicTV-AndroidTV-OTA".equals(getRequestProperty("User-Agent"))) {
                throw new AssertionError("Unexpected request");
            }
            return url.getPath().equals("/5") ? 200 : 302;
        }
        @Override public String getHeaderField(String key) {
            if (url.getPath().equals("/foreign")) return "//evil.example/apk";
            return "/" + (Integer.parseInt(url.getPath().substring(1)) + 1);
        }
        @Override public int getContentLength() { return -1; }
        @Override public ByteArrayInputStream getInputStream() {
            return new ByteArrayInputStream(new byte[]{97, 98, 99});
        }
        @Override public String getCipherSuite() { return null; }
        @Override public Certificate[] getLocalCertificates() { return null; }
        @Override public Certificate[] getServerCertificates() { return null; }
        @Override public void connect() {}
        @Override public void disconnect() {}
        @Override public boolean usingProxy() { return false; }
    }
}
