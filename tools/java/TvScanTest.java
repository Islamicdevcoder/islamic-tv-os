package com.islamic.tv.remote;

import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;

/** Plain JVM checks for TvScan. With an address argument it also searches that /24 for real TVs (read-only). */
public final class TvScanTest {
    private static void check(boolean ok, String what) { if (!ok) throw new AssertionError(what); }
    private static byte[] ip(int a, int b, int c, int d) { return new byte[]{(byte) a, (byte) b, (byte) c, (byte) d}; }

    public static void main(String[] args) throws Exception {
        List<String> home = TvScan.hosts(ip(10, 20, 30, 33), 24);
        check(home.size() == 253 && home.contains("10.20.30." + "1") && home.contains("10.20.30." + "254"), "/24: " + home.size());
        check(!home.contains("10.20.30." + "33") && !home.contains("10.20.30." + "0") && !home.contains("10.20.30." + "255"), "own, network and broadcast addresses");
        List<String> wide = TvScan.hosts(ip(192, 168, 5, 10), 22);
        check(wide.size() == 1021 && wide.get(0).startsWith("192.168.5.") && wide.contains("192.168.7." + "254"), "/22, own /24 first: " + wide.size());
        check(new HashSet<>(wide).size() == wide.size(), "duplicates");
        check(TvScan.hosts(ip(10, 0, 2, 16), 8).size() == 253, "a /8 is cut to the phone's /24");
        check(TvScan.hosts(ip(192, 168, 43, 1), 24).contains("192.168.43." + "200"), "hotspot");
        check(TvScan.hosts(ip(100, 85, 1, 2), 32).isEmpty() && TvScan.hosts(ip(8, 8, 8, 8), 24).isEmpty(), "a VPN or public address is not home");

        // A TV that needs 0.5 s to accept, as measured on a sleeping one, among addresses that never answer.
        Set<String> found = ConcurrentHashMap.newKeySet();
        long t0 = System.nanoTime();
        TvScan.run(home, a -> {
            try { Thread.sleep(a.endsWith(".23") || a.endsWith(".26") ? 500 : TvScan.CONNECT_MS); } catch (InterruptedException e) { return; }
            if (a.endsWith(".23") || a.endsWith(".26")) found.add(a);
        }, () -> false);
        long ms = (System.nanoTime() - t0) / 1000000;
        check(found.size() == 2, "both slow TVs: " + found);
        check(ms < 6000, "whole network in " + ms + " ms");
        AtomicBoolean stop = new AtomicBoolean();
        t0 = System.nanoTime();
        TvScan.run(home, a -> { stop.set(true); try { Thread.sleep(5000); } catch (InterruptedException e) { /* cancelled */ } }, stop::get);
        check((System.nanoTime() - t0) / 1000000 < 1500, "cancel stops at once");

        if (args.length > 0) {
            String[] p = args[0].split("\\.");
            long start = System.nanoTime();
            TvScan.run(TvScan.hosts(ip(Integer.parseInt(p[0]), Integer.parseInt(p[1]), Integer.parseInt(p[2]), Integer.parseInt(p[3])), 24), a -> {
                try {
                    HttpURLConnection c = (HttpURLConnection) new URL("http://" + a + ":8085/api/health").openConnection();
                    c.setConnectTimeout(TvScan.CONNECT_MS); c.setReadTimeout(TvScan.READ_MS);
                    if (c.getResponseCode() == 200) System.out.println("found ." + a.substring(a.lastIndexOf('.') + 1) + " after " + (System.nanoTime() - start) / 1000000 + " ms");
                } catch (Exception none) { /* no TV there */ }
            }, () -> false);
            System.out.println("searched in " + (System.nanoTime() - start) / 1000000 + " ms");
        }
        System.out.println("TvScan: PASS");
    }
}
