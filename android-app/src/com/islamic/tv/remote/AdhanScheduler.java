package com.islamic.tv.remote;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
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
    private static final int DAYS_AHEAD = 14;
    private static final int MAX_OCCURRENCES = (DAYS_AHEAD + 1) * 5;
    static final long MAX_LATE_MS = 15 * 60_000L;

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
            if (time <= System.currentTimeMillis()) return false;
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
        replace(context, stored(prefs(context)));
    }

    static synchronized boolean schedule(Context context, String json) {
        if (json == null || json.length() > 1024 * 1024) return false;
        try {
            Object value = new JSONTokener(json).nextValue();
            if (!(value instanceof JSONArray) && !(value instanceof JSONObject)) return false;
            JSONArray items = value instanceof JSONArray ? (JSONArray) value : ((JSONObject) value).getJSONArray("items");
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
            return replace(context, items);
        } catch (JSONException | RuntimeException malformed) {
            return false;
        }
    }

    private static boolean replace(Context context, JSONArray items) {
        AlarmManager manager = context.getSystemService(AlarmManager.class);
        if (manager == null) return false;
        SharedPreferences prefs = prefs(context);
        JSONArray previous = stored(prefs);
        JSONArray upcoming = new JSONArray();
        Set<Long> times = new HashSet<>();
        long now = System.currentTimeMillis();
        for (int i = 0; i < items.length(); ++i) {
            JSONObject item = items.optJSONObject(i);
            if (item == null) continue;
            long time = item.optLong("timeMs", 0);
            if (time > now && !prefs.contains(FIRED + time) && times.add(time)) upcoming.put(item);
        }
        // Stay below Android's per-UID alarm limit without silently truncating a valid schedule.
        if (times.size() > MAX_OCCURRENCES) return false;
        SharedPreferences.Editor edit = prefs.edit().putString(SCHEDULE, upcoming.toString());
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
        for (long time : times) armed &= arm(context, manager, time);
        return armed;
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
