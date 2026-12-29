package com.islamic.tv.remote;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

import java.io.IOException;

/** Both players live on the main looper, independently of the Activity and WebViews. */
abstract class PlaybackService extends Service {
    final Handler handler = new Handler(Looper.getMainLooper());
    MediaPlayer player;
    private AudioFocusRequest focus;
    private AudioAttributes attributes;
    private int focusToken;
    /** Android queued our request behind a call and will report the gain. */
    boolean focusDelayed;
    private final Runnable timeout = this::failed;

    @Override public IBinder onBind(Intent intent) { return null; }

    static Notification.Builder notification(Context context, String channel, String label,
                                              int importance, String title, String subtitle) {
        NotificationChannel settings = new NotificationChannel(channel, label, importance);
        settings.setSound(null, null);
        settings.enableVibration(false);
        context.getSystemService(NotificationManager.class).createNotificationChannel(settings);
        PendingIntent open = PendingIntent.getActivity(context, 0, new Intent(context, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP), PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(context, channel).setSmallIcon(android.R.drawable.ic_media_play)
                .setContentTitle(title).setContentText(subtitle).setContentIntent(open)
                .setShowWhen(false).setOnlyAlertOnce(true).setOngoing(true);
    }

    Notification.Action action(String name, int icon, String label) {
        Intent intent = new Intent(this, getClass()).setAction(name);
        PendingIntent pending = PendingIntent.getService(this, 0, intent, PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Action.Builder(android.graphics.drawable.Icon.createWithResource(this, icon),
                label, pending).build();
    }

    static boolean streamUrl(String url) {
        if (url == null || url.length() > 4096 || url.contains("\\") || url.contains("\n") || url.contains("\r")) return false;
        Uri uri = Uri.parse(url);
        String host = uri.getHost();
        return "https".equals(uri.getScheme()) && host != null && !host.isEmpty() && uri.getUserInfo() == null
                && !PhoneAssets.local(uri) && !MainActivity.lanIp(host) && !host.startsWith("127.")
                && !host.equalsIgnoreCase("localhost") && !host.startsWith("[");
    }

    void prepare(String url, int usage) {
        prepare(url, usage, false);
    }

    void prepare(String url, int usage, boolean retainFocus) {
        releaseSource();
        if (!retainFocus) abandonFocus();
        try {
            MediaPlayer p = player = new MediaPlayer();
            attributes = new AudioAttributes.Builder().setUsage(usage)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build();
            p.setAudioAttributes(attributes);
            p.setWakeMode(this, PowerManager.PARTIAL_WAKE_LOCK);
            p.setOnPreparedListener(mp -> {
                if (mp != player) return;
                handler.removeCallbacks(timeout);
                try { prepared(); } catch (RuntimeException invalid) { failed(); }
            });
            p.setOnCompletionListener(mp -> { if (mp == player) completed(); });
            p.setOnErrorListener((mp, what, extra) -> {
                if (mp == player) failed();
                return true;
            });
            if (url.matches("offline/(makkah|madinah|egypt|aqsa|fajr)\\.ogg")) {
                try (AssetFileDescriptor fd = getAssets().openFd("www/" + url)) {
                    p.setDataSource(fd.getFileDescriptor(), fd.getStartOffset(), fd.getLength());
                }
            } else if (streamUrl(url)) {
                p.setDataSource(url);
            } else throw new IOException("Unsupported audio source");
            handler.postDelayed(timeout, 25000);
            p.prepareAsync();
        } catch (RuntimeException | IOException invalid) {
            failed();
        }
    }

    boolean requestFocus(int gain) {
        return requestFocus(gain, false);
    }

    boolean requestFocus(int gain, boolean wait) {
        if (focus != null) return !focusDelayed;
        AudioManager audio = getSystemService(AudioManager.class);
        if (audio == null) return false;
        if (attributes == null) {
            attributes = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build();
        }
        final int token = ++focusToken;
        AudioFocusRequest request = new AudioFocusRequest.Builder(gain).setAudioAttributes(attributes)
                .setWillPauseWhenDucked(true).setAcceptsDelayedFocusGain(wait).setOnAudioFocusChangeListener(change -> {
                    if (token != focusToken || focus == null) return;
                    if (change == AudioManager.AUDIOFOCUS_GAIN) focusDelayed = false;
                    focusChanged(change);
                }, handler).build();
        int answer = audio.requestAudioFocus(request);
        focusDelayed = answer == AudioManager.AUDIOFOCUS_REQUEST_DELAYED;
        if (answer != AudioManager.AUDIOFOCUS_REQUEST_GRANTED && !focusDelayed) return false;
        focus = request;
        return !focusDelayed;
    }

    void abandonFocus() {
        focusToken++;
        focusDelayed = false;
        if (focus != null) {
            AudioManager audio = getSystemService(AudioManager.class);
            if (audio != null) audio.abandonAudioFocusRequest(focus);
            focus = null;
        }
    }

    private void releaseSource() {
        handler.removeCallbacks(timeout);
        if (player != null) {
            MediaPlayer old = player;
            player = null;
            old.release();
        }
    }

    void releasePlayer() {
        releaseSource();
        abandonFocus();
    }

    void clearPlayback() {
        handler.removeCallbacksAndMessages(null);
        releasePlayer();
        stopForeground(STOP_FOREGROUND_REMOVE);
    }

    void finishPlayback() {
        clearPlayback();
        stopSelf();
    }

    @Override public void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        releasePlayer();
        super.onDestroy();
    }

    abstract void prepared();
    abstract void failed();
    abstract void completed();
    abstract void focusChanged(int change);
}
