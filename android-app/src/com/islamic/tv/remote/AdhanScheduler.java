package com.islamic.tv.remote;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.json.JSONTokener;
import java.util.HashSet;
import java.util.Set;

/** Absolute prayer instants supplied by Sanctuary. A timestamp identifies one occurrence. */
final class AdhanScheduler {
    private static final String PREFS = "islamic_tv_native_adhan";
    private static final String SCHEDULE = "schedule";
    private static final String FIRED = "fired.";
    private static final String HORIZON = "lastScheduledMs";
    private static final String ARMED = "armed";
    private static final int DAYS_AHEAD = 30;
    private static final int MAX_OCCURRENCES = (DAYS_AHEAD + 1) * 5;
    static final long MAX_LATE_MS = 15 * 60_000L;
    private static final String REMINDED = "renewalReminded";
    private static final long REMIND_BEFORE_MS = 4 * 86_400_000L, REMIND_AGAIN_MS = 20 * 3_600_000L;

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static boolean exact(Context context) {
        try {
            AlarmManager manager = context.getSystemService(AlarmManager.class);
            return manager != null && (Build.VERSION.SDK_INT < 31 || manager.canScheduleExactAlarms());
        } catch (RuntimeException unavailable) {
            return false;
        }
    }

    private static PendingIntent alarm(Context context, long time, int flags) {
        Intent intent = new Intent(context, AdhanAlarmReceiver.class)
                .setData(Uri.parse("islamic-tv:adhan/" + time)).putExtra("timeMs", time);
        return PendingIntent.getBroadcast(context, 0, intent, flags | PendingIntent.FLAG_IMMUTABLE);
    }

    private static boolean arm(Context context, AlarmManager manager, long time) {
        try {
            // Android delivers a past RTC trigger immediately. Keep its original
            // identity so claim() can enforce the grace window after reboot.
            if (time < System.currentTimeMillis() - MAX_LATE_MS) return false;
            PendingIntent pending = alarm(context, time, PendingIntent.FLAG_UPDATE_CURRENT);
            if (exact(context)) {
                try {
                    manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, time, pending);
                    return true;
                } catch (RuntimeException denied) {
                    // Special access can change between the capability check and the call.
                }
            }
            manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, time, pending);
            return true;
        } catch (RuntimeException unavailable) {
            // Keep the saved schedule for the next boot, permission change or refresh.
            return false;
        }
    }

    private static JSONArray stored(SharedPreferences prefs) {
        try { return new JSONArray(prefs.getString(SCHEDULE, "[]")); }
        catch (JSONException malformed) { return new JSONArray(); }
    }

    static synchronized void rearm(Context context) {
        replace(context, stored(prefs(context)), null, true);
    }

    static synchronized boolean schedule(Context context, String json) {
        if (json == null || json.length() > 1024 * 1024) return false;
        try {
            Object value = new JSONTokener(json).nextValue();
            if (!(value instanceof JSONArray) && !(value instanceof JSONObject)) return false;
            JSONObject policy = value instanceof JSONObject ? (JSONObject) value : null;
            if (policy != null && !policy.optBoolean("enabled", true)) {
                return replace(context, new JSONArray(), policy, false);
            }
            JSONArray items = policy == null ? (JSONArray) value : policy.getJSONArray("items");
            for (int i = 0; i < items.length(); ++i) {
                JSONObject item = items.getJSONObject(i);
                long time = item.getLong("timeMs");
                if (time <= 0) return false;
                String prayer = item.optString("prayer", item.optString("key"));
                item.put("prayer", prayer);
                if (!prayer.isEmpty() && item.optString("occurrenceId").isEmpty()) {
                    item.put("occurrenceId", prayer + ":" + time);
                }
            }
            return replace(context, items, policy, false);
        } catch (JSONException | RuntimeException malformed) {
            return false;
        }
    }

    private static boolean allowed(JSONObject policy, String prayer) {
        if (policy == null) return true;
        JSONObject prayers = policy.optJSONObject("prayers");
        return policy.optBoolean("enabled", true) && (prayers == null || prayers.optBoolean(prayer, true));
    }

    private static boolean replace(Context context, JSONArray items, JSONObject policy, boolean rearm) {
        AlarmManager manager = context.getSystemService(AlarmManager.class);
        if (manager == null) return false;
        SharedPreferences prefs = prefs(context);
        JSONArray previous = stored(prefs);
        JSONArray upcoming = new JSONArray();
        Set<Long> times = new HashSet<>();
        long now = System.currentTimeMillis();
        long horizon = 0;
        Set<String> included = new HashSet<>();
        for (int i = 0; i < items.length(); ++i) {
            JSONObject item = items.optJSONObject(i);
            if (item == null) continue;
            long time = item.optLong("timeMs", 0);
            String prayer = item.optString("prayer");
            if (!allowed(policy, prayer)) continue;
            included.add(prayer);
            if (time > now && !prefs.contains(FIRED + time) && times.add(time)) {
                upcoming.put(item);
                horizon = Math.max(horizon, time);
            }
        }
        // A refresh may omit past instants. Keep already-due broadcasts
        // claimable without postponing them or reviving disabled/fired prayers.
        for (int i = 0; i < previous.length(); ++i) {
            JSONObject old = previous.optJSONObject(i);
            if (old == null) continue;
            long time = old.optLong("timeMs");
            String prayer = old.optString("prayer");
            boolean eligible = policy == null ? included.contains(prayer) : allowed(policy, prayer);
            JSONObject due = policy == null ? null : policy.optJSONObject("duePrayers");
            if (due != null && !due.optBoolean(prayer, true)) continue;
            if (eligible && time <= now && now - time <= MAX_LATE_MS
                    && !prefs.contains(FIRED + time) && times.add(time)) {
                upcoming.put(old);
                horizon = Math.max(horizon, time);
            }
        }
        // Stay below Android's per-UID alarm limit without silently truncating a valid schedule.
        if (times.size() > MAX_OCCURRENCES) return false;
        SharedPreferences.Editor edit = prefs.edit().putString(SCHEDULE, upcoming.toString())
                .putLong(HORIZON, horizon).putBoolean(ARMED, false);
        for (String key : prefs.getAll().keySet()) {
            if (key.startsWith(FIRED) && prefs.getLong(key, 0) < now - DAYS_AHEAD * 86_400_000L) edit.remove(key);
        }
        if (!edit.commit()) return false;
        for (int i = 0; i < previous.length(); ++i) {
            JSONObject old = previous.optJSONObject(i);
            // AlarmManager replaces matching PendingIntents. Cancel only removed times.
            if (old == null || times.contains(old.optLong("timeMs"))) continue;
            try {
                PendingIntent pending = alarm(context, old.optLong("timeMs"), PendingIntent.FLAG_NO_CREATE);
                if (pending != null) {
                    manager.cancel(pending);
                    pending.cancel();
                }
            } catch (RuntimeException ignored) {
                // The receiver also checks the current list before delivering.
            }
        }
        boolean armed = true;
        for (long time : times) {
            if (rearm || time > now) armed &= arm(context, manager, time);
        }
        prefs.edit().putBoolean(ARMED, armed).apply();
        if (horizon - now > REMIND_BEFORE_MS) AdhanPlaybackService.cancelRenewal(context);
        return armed;
    }

    /** Only the open app can add alarms. Asked at each Adhan: are the last days near, and was nothing said today? */
    static boolean renewalDue(long horizon, long now, long reminded) {
        return horizon - now <= REMIND_BEFORE_MS && now - reminded >= REMIND_AGAIN_MS;
    }

    static synchronized void remindRenewal(Context context) {
        SharedPreferences prefs = prefs(context);
        long now = System.currentTimeMillis();
        if (!renewalDue(prefs.getLong(HORIZON, 0), now, prefs.getLong(REMINDED, 0))) return;
        prefs.edit().putLong(REMINDED, now).apply();
        AdhanPlaybackService.showRenewal(context);
    }

    static boolean notificationsAllowed(Context context) {
        try {
            if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) return false;
            NotificationManager manager = context.getSystemService(NotificationManager.class);
            if (manager == null || !manager.areNotificationsEnabled()) return false;
            NotificationChannel channel = manager.getNotificationChannel(AdhanPlaybackService.CHANNEL);
            return channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE;
        } catch (RuntimeException unavailable) { return false; }
    }

    static synchronized String status(Context context) {
        SharedPreferences prefs = prefs(context);
        long horizon = prefs.getLong(HORIZON, 0);
        long now = System.currentTimeMillis();
        boolean exact = exact(context), notifications = notificationsAllowed(context);
        boolean armed = prefs.getBoolean(ARMED, false);
        try {
            return new JSONObject().put("lastScheduledMs", horizon)
                    .put("needsRefresh", !armed || horizon <= now + 2 * 86_400_000L)
                    .put("canPostNotifications", notifications).put("canScheduleExactAlarms", exact)
                    .put("reliableDelivery", armed && horizon > now && notifications && exact).toString();
        } catch (JSONException invalid) { return "{}"; }
    }

    static synchronized JSONObject claim(Context context, long time) {
        SharedPreferences prefs = prefs(context);
        long now = System.currentTimeMillis();
        if (time <= 0 || now - time > MAX_LATE_MS || prefs.contains(FIRED + time)) return null;
        JSONArray list = stored(prefs);
        for (int i = 0; i < list.length(); ++i) {
            JSONObject item = list.optJSONObject(i);
            if (item == null || item.optLong("timeMs") != time) continue;
            if (now < time) {
                arm(context, context.getSystemService(AlarmManager.class), time);
                return null;
            }
            return prefs.edit().putLong(FIRED + time, time).commit() ? item : null;
        }
        return null;
    }
}
