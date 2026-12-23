package com.islamic.tv.remote;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;

/** Which addresses to try on the home network, and trying them all at once. No Android classes, so it runs in a test. */
final class TvScan {
    /** A sleeping LG TV on Wi-Fi was measured answering after 0.5 s, so a quick timeout misses it every time. */
    static final int CONNECT_MS = 1500;
    static final int READ_MS = 2500;
    static final int THREADS = 96;
    private static final int MAX_HOSTS = 1022;

    private TvScan() {}

    static boolean privateV4(byte[] a) {
        if (a == null || a.length != 4) return false;
        int x = a[0] & 0xff, y = a[1] & 0xff;
        return x == 10 || (x == 172 && y >= 16 && y <= 31) || (x == 192 && y == 168);
    }

    /** Every other host in the phone's own subnet, the phone's /24 first. Very large subnets are cut to that /24. */
    static List<String> hosts(byte[] own, int prefixLength) {
        List<String> out = new ArrayList<>();
        if (!privateV4(own)) return out;
        int prefix = prefixLength < 22 || prefixLength > 30 ? 24 : prefixLength;
        int me = ((own[0] & 0xff) << 24) | ((own[1] & 0xff) << 16) | ((own[2] & 0xff) << 8) | (own[3] & 0xff);
        int mask = -1 << (32 - prefix), first = (me & mask) + 1, count = Math.min(MAX_HOSTS, (1 << (32 - prefix)) - 2);
        for (int pass = 0; pass < 2; pass++) {
            for (int i = 0; i < count; i++) {
                int ip = first + i;
                if (ip != me && ((ip >>> 8) == (me >>> 8)) == (pass == 0)) out.add(text(ip));
            }
        }
        return out;
    }

    private static String text(int ip) {
        return (ip >>> 24) + "." + ((ip >>> 16) & 0xff) + "." + ((ip >>> 8) & 0xff) + "." + (ip & 0xff);
    }

    /** Runs {@code probe} for every address in parallel and returns when all have been tried, or on cancel. */
    static void run(List<String> ips, Consumer<String> probe, BooleanSupplier cancelled) {
        if (ips.isEmpty()) return;
        ExecutorService threads = Executors.newFixedThreadPool(Math.min(THREADS, ips.size()));
        try {
            for (String ip : ips) threads.execute(() -> { if (!cancelled.getAsBoolean()) probe.accept(ip); });
            threads.shutdown();
            while (!cancelled.getAsBoolean() && !threads.awaitTermination(200, TimeUnit.MILLISECONDS)) { /* keep waiting */ }
        } catch (InterruptedException stop) {
            Thread.currentThread().interrupt();
        } finally {
            threads.shutdownNow();
        }
    }
}
