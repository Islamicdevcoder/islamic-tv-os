package com.islamic.tv.remote;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;

import org.json.JSONObject;

public final class AdhanPlaybackService extends PlaybackService {
    static final String CHANNEL = "adhan_alerts";
    private static final int ID = 4101, RENEWAL_ID = 4102;
    /** Set on the main looper, also read by the WebView bridge before it starts an ayah. */
    static volatile String sounding;
    /** Told when an Adhan starts or ends, while the app is on screen. */
    static Runnable watcher;
    private JSONObject prayer;
    private String fallback;
    private long started;
    private float volume;

    private static Notification.Builder alert(Context context, JSONObject item) {
        Context words = AppLook.words(context);
        String adhan = words.getString(R.string.adhan);
        return notification(context, CHANNEL, adhan, NotificationManager.IMPORTANCE_HIGH,
                item.optString("title", item.optString("prayer", adhan)), item.optString("subtitle", words.getString(R.string.app_name)))
                .setCategory(Notification.CATEGORY_ALARM);
    }

    /** The coming Adhans run out in a few days: opening the app adds another month. */
    static void showRenewal(Context context) {
        try {
            Context words = AppLook.words(context);
            String text = words.getString(R.string.adhan_renew);
            context.getSystemService(NotificationManager.class).notify(RENEWAL_ID,
                    notification(context, CHANNEL, words.getString(R.string.adhan), NotificationManager.IMPORTANCE_HIGH,
                            words.getString(R.string.adhan), text)
                            .setStyle(new Notification.BigTextStyle().bigText(text))
                            .setOngoing(false).setAutoCancel(true).build());
        } catch (RuntimeException unavailable) {
            // The Adhan itself must still play.
        }
    }

    static void cancelRenewal(Context context) {
        try { context.getSystemService(NotificationManager.class).cancel(RENEWAL_ID); }
        catch (RuntimeException unavailable) { /* nothing is showing */ }
    }

    static void offerPlayback(Context context, Intent play, JSONObject item) {
        try {
            NotificationManager notifications = context.getSystemService(NotificationManager.class);
            if (!notifications.areNotificationsEnabled()) {
                AdhanAlarmReceiver.ended(context, item, false);
                return;
            }
            PendingIntent tap = PendingIntent.getForegroundService(context, ID, play,
                    PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            Intent dismiss = new Intent(context, AdhanAlarmReceiver.class).setAction(AdhanAlarmReceiver.DISMISS)
                    .putExtra("prayer", item.toString());
            PendingIntent delete = PendingIntent.getBroadcast(context, ID, dismiss,
                    PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            notifications.notify(ID, alert(context, item).setDeleteIntent(delete)
                    .setOngoing(false).setAutoCancel(true).setContentIntent(tap)
                    .setContentText(AppLook.text(context, R.string.adhan_tap))
                    .setTimeoutAfter(AdhanScheduler.MAX_LATE_MS).build());
        } catch (RuntimeException unavailable) {
            AdhanAlarmReceiver.ended(context, item, false);
        }
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || "stop".equals(intent.getAction())) {
            finishPlayback();
            return START_NOT_STICKY;
        }
        try {
            notifyEnded(false);
            prayer = new JSONObject(intent.getStringExtra("prayer"));
            setSounding(prayer.optString("title", AppLook.text(this, R.string.adhan)));
            Notification.Action stop = action("stop", android.R.drawable.ic_menu_close_clear_cancel, AppLook.text(this, R.string.stop));
            startForeground(ID, alert(this, prayer).addAction(stop).setDeleteIntent(stop.actionIntent).build());
            handler.removeCallbacksAndMessages(null);
            if (!allowed()) {
                finishPlayback();
                return START_NOT_STICKY;
            }
            String name = prayer.optString("audioId", prayer.optString("adhanId", "makkah"));
            if (!name.matches("makkah|madinah|egypt|aqsa|fajr")) name = "makkah";
            String local = "offline/" + name + ".ogg";
            String url = prayer.optString("url", prayer.optString("audioUrl", local));
            if (url.startsWith(PhoneAssets.ORIGIN + "/")) url = url.substring(PhoneAssets.ORIGIN.length() + 1);
            if (url.startsWith("/offline/")) url = url.substring(1);
            fallback = streamUrl(url) ? local : null;
            volume = Math.max(0, Math.min(100, prayer.optInt("volume", 100))) / 100f;
            if (volume == 0) finishPlayback();
            else prepare(fallback != null || url.matches("offline/(makkah|madinah|egypt|aqsa|fajr)\\.ogg")
                    ? url : local, AudioAttributes.USAGE_ALARM);
        } catch (Exception invalid) {
            finishPlayback();
        }
        return START_NOT_STICKY;
    }

    private static void setSounding(String title) {
        sounding = title;
        if (title != null) QuranMediaService.adhanStarting();
        if (watcher != null) watcher.run();
        // Posted, so this player has let go of the audio before a waiting recitation returns.
        if (title == null) new Handler(Looper.getMainLooper()).post(QuranMediaService::adhanEnded);
    }

    private boolean allowed() {
        long elapsed = System.currentTimeMillis() - prayer.optLong("timeMs");
        return elapsed >= 0 && elapsed <= AdhanScheduler.MAX_LATE_MS && AdhanAlarmReceiver.audible(this, prayer);
    }

    private final Runnable ramp = new Runnable() {
        @Override public void run() {
            if (player == null) return;
            float progress = Math.min(1f, (SystemClock.elapsedRealtime() - started) / 5000f);
            float level = volume * (.08f + .92f * progress);
            player.setVolume(level, level);
            if (progress < 1) handler.postDelayed(this, 125);
        }
    };

    @Override void prepared() {
        // WebView may briefly reclaim focus while it tears down the lesson.
        // Let it acknowledge Pause first, with a bound if the page is unresponsive.
        if (QuranMediaService.awaitingScholarPause()) {
            handler.postDelayed(this::prepared, 20);
            return;
        }
        fallback = null;
        if (!allowed() || !requestFocus(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)) {
            finishPlayback();
            return;
        }
        started = SystemClock.elapsedRealtime();
        ramp.run();
        player.start();
        handler.postDelayed(this::finishPlayback, 10 * 60_000L);
    }

    @Override void failed() {
        if (fallback == null) { finishPlayback(); return; }
        String local = fallback;
        fallback = null;
        prepare(local, AudioAttributes.USAGE_ALARM);
    }

    private void notifyEnded(boolean completed) {
        if (prayer == null) return;
        JSONObject item = prayer;
        prayer = null;
        setSounding(null);
        AdhanAlarmReceiver.ended(this, item, completed);
    }

    @Override void finishPlayback() {
        notifyEnded(false);
        super.finishPlayback();
    }

    @Override public void onDestroy() {
        notifyEnded(false);
        super.onDestroy();
    }

    @Override void completed() {
        notifyEnded(true);
        super.finishPlayback();
    }
    @Override void focusChanged(int change) { if (change < 0) finishPlayback(); }
}
