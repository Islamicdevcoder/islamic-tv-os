package com.islamic.tv.remote;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.media.AudioManager;
import android.os.Build;
import org.json.JSONObject;

public final class AdhanAlarmReceiver extends BroadcastReceiver {
    static final String ENDED = "com.islamic.tv.remote.ADHAN_ENDED";
    static final String DISMISS = "com.islamic.tv.remote.ADHAN_DISMISS";

    static void ended(Context context, JSONObject item, boolean completed) {
        Intent event = new Intent(ENDED).setPackage(context.getPackageName())
                .putExtra("prayer", item.optString("prayer", item.optString("key")))
                .putExtra("occurrenceId", item.optString("occurrenceId"))
                .putExtra("completed", completed);
        context.sendBroadcast(event, context.getPackageName() + ".MEDIA_INTERNAL");
    }

    static boolean audible(Context context, JSONObject prayer) {
        if (prayer.optBoolean("overrideSilent", false)) return true;
        AudioManager audio = context.getSystemService(AudioManager.class);
        NotificationManager notifications = context.getSystemService(NotificationManager.class);
        return audio != null && audio.getRingerMode() == AudioManager.RINGER_MODE_NORMAL
                && notifications != null && notifications.getCurrentInterruptionFilter()
                    == NotificationManager.INTERRUPTION_FILTER_ALL;
    }

    @Override public void onReceive(Context context, Intent intent) {
        if (DISMISS.equals(intent.getAction())) {
            try { ended(context, new JSONObject(intent.getStringExtra("prayer")), false); }
            catch (org.json.JSONException ignored) { }
            return;
        }
        JSONObject prayer = AdhanScheduler.claim(context, intent.getLongExtra("timeMs", 0));
        if (prayer == null) return;
        AdhanScheduler.remindRenewal(context);
        if (!audible(context, prayer)) {
            ended(context, prayer, false);
            return;
        }
        Intent play = new Intent(context, AdhanPlaybackService.class).putExtra("prayer", prayer.toString());
        try {
            if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(play);
            else context.startService(play);
        } catch (RuntimeException restricted) {
            // Android 12+ can forbid background service starts for inexact alarms.
            AdhanPlaybackService.offerPlayback(context, play, prayer);
        }
    }
}
