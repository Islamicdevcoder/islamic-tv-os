package com.islamic.tv.remote;

import android.app.Notification;
import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.MediaPlayer;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.SystemClock;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.ArrayDeque;
import java.util.ArrayList;

public final class QuranMediaService extends PlaybackService {
    private static final String CHANNEL = "quran_playback";
    private static final int ID = 4102;
    static final String EVENT = "com.islamic.tv.remote.MEDIA_EVENT";
    static final String LOAD = "load";
    private static volatile String snapshot = "{\"type\":\"stopped\",\"state\":\"stopped\",\"playing\":false,\"sessionId\":\"\",\"positionMs\":0,\"durationMs\":0}";
    private static QuranMediaService active; // Accessed only on the main looper.
    private static int pendingLoads;
    private MediaSession session;
    private String currentSessionId = "";
    private final ArrayDeque<String> fallbackUrls = new ArrayDeque<>();
    private String state = "stopped", url = "", title = "", subtitle = "";
    private boolean canSkip, ready, started, resumeAfterFocus, playWhenReady, stalled;
    private long position, duration;
    private final Runnable expire = this::stop;
    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (!"playing".equals(state)) return;
            publish("progress");
            handler.postDelayed(this, 1000);
        }
    };

    static String getState() { return snapshot; }

    static void play(Context context, String urlsJson, String title, String subtitle, boolean canSkip,
                     long startMs, String sessionId) {
        ArrayList<String> urls = new ArrayList<>();
        try {
            JSONArray sources = new JSONArray(urlsJson);
            for (int index = 0; index < sources.length(); index++) {
                String source = sources.optString(index);
                if (streamUrl(source) && !urls.contains(source)) urls.add(source);
            }
            if (urls.isEmpty()) throw new JSONException("No supported audio source");
            Intent intent = new Intent(context, QuranMediaService.class).setAction(LOAD)
                    .putStringArrayListExtra("urls", urls).putExtra("sessionId", sessionId)
                    .putExtra("title", title).putExtra("subtitle", subtitle)
                    .putExtra("canSkip", canSkip).putExtra("startMs", startMs);
            context.startForegroundService(intent);
            pendingLoads++;
        } catch (JSONException | RuntimeException refused) {
            snapshot = "{\"type\":\"error\",\"state\":\"error\",\"playing\":false,\"positionMs\":0,\"durationMs\":0,\"url\":"
                    + JSONObject.quote(urls.isEmpty() ? "" : urls.get(0)) + ",\"sessionId\":"
                    + JSONObject.quote(sessionId == null ? "" : sessionId) + "}";
            broadcast(context, snapshot);
        }
    }

    static void command(Context context, String command, long position) {
        // A rapid pause, seek or stop can arrive before Android delivers LOAD.
        // Queue behind it instead of controlling the old player or losing the tap.
        if (pendingLoads > 0) {
            try {
                context.startService(new Intent(context, QuranMediaService.class)
                        .setAction(command).putExtra("positionMs", position));
                return;
            } catch (RuntimeException restricted) {
                if ("stop".equals(command)) {
                    context.stopService(new Intent(context, QuranMediaService.class));
                    pendingLoads = 0;
                    return;
                }
            }
        }
        if (active != null) active.control(command, position);
    }

    private static void broadcast(Context context, String json) {
        Intent event = new Intent(EVENT).setPackage(context.getPackageName()).putExtra("json", json);
        if (Build.VERSION.SDK_INT >= 33) context.sendBroadcast(event);
        else context.sendBroadcast(event, context.getPackageName() + ".MEDIA_INTERNAL");
    }

    private final BroadcastReceiver noisy = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) pause(false);
        }
    };

    @Override public void onCreate() {
        super.onCreate();
        active = this;
        session = new MediaSession(this, "Islamic TV Audio");
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { resume(); }
            @Override public void onPause() { pause(false); }
            @Override public void onStop() { stop(); }
            @Override public void onSeekTo(long ms) { seek(ms); }
            @Override public void onSkipToNext() { skip("next"); }
            @Override public void onSkipToPrevious() { skip("prev"); }
        }, handler);
        IntentFilter filter = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(noisy, filter, RECEIVER_NOT_EXPORTED);
        else registerReceiver(noisy, filter);
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || !LOAD.equals(intent.getAction())) {
            if (player == null || intent == null) stop();
            else control(intent.getAction(), intent.getLongExtra("positionMs", 0));
            return START_NOT_STICKY;
        }
        if (pendingLoads > 0) pendingLoads--;
        handler.removeCallbacksAndMessages(null);
        releasePlayer();
        currentSessionId = stringExtra(intent, "sessionId");
        fallbackUrls.clear();
        fallbackUrls.addAll(intent.getStringArrayListExtra("urls"));
        resumeAfterFocus = false;
        playWhenReady = true;
        title = stringExtra(intent, "title");
        subtitle = stringExtra(intent, "subtitle");
        canSkip = intent.getBooleanExtra("canSkip", false);
        position = Math.max(0, intent.getLongExtra("startMs", 0));
        try {
            session.setActive(true);
            prepareNext();
        } catch (RuntimeException blocked) {
            fallbackUrls.clear();
            failed();
        }
        return START_NOT_STICKY;
    }

    private void prepareNext() {
        url = fallbackUrls.removeFirst();
        ready = started = stalled = false;
        duration = 0;
        metadata();
        update(playWhenReady ? "buffering" : "paused");
        prepare(url, AudioAttributes.USAGE_MEDIA);
    }

    private static String stringExtra(Intent intent, String key) {
        String value = intent.getStringExtra(key);
        return value == null ? "" : value;
    }

    private void control(String command, long ms) {
        if ("play".equals(command)) resume();
        else if ("pause".equals(command)) pause(false);
        else if ("stop".equals(command)) stop();
        else if ("seek".equals(command)) seek(ms);
        else if ("prev".equals(command) || "next".equals(command)) skip(command);
    }

    private void skip(String direction) {
        if (canSkip && player != null) publish(direction);
    }

    @Override void prepared() {
        ready = true;
        duration = Math.max(0, player.getDuration());
        metadata();
        player.setOnInfoListener((mp, what, extra) -> {
            if (mp != player) return false;
            if (what == MediaPlayer.MEDIA_INFO_BUFFERING_START || what == MediaPlayer.MEDIA_INFO_BUFFERING_END) {
                stalled = what == MediaPlayer.MEDIA_INFO_BUFFERING_START;
                if (playWhenReady) update(stalled ? "buffering" : "playing");
            }
            return false;
        });
        player.setOnSeekCompleteListener(mp -> {
            if (mp == player) update(state);
        });
        if (duration > 0 && position > 0) seek(position);
        if (playWhenReady) resume();
        else update("paused");
    }

    private void resume() {
        if (player == null) return;
        resumeAfterFocus = false;
        playWhenReady = true;
        if (!ready) { update("buffering"); return; }
        try {
            if (!requestFocus(AudioManager.AUDIOFOCUS_GAIN)) { pause(false); return; }
            player.start();
            started = true;
            update(stalled ? "buffering" : "playing");
        } catch (RuntimeException invalid) { failed(); }
    }

    private void pause(boolean transientLoss) {
        if (player == null) return;
        resumeAfterFocus = transientLoss && playWhenReady;
        playWhenReady = false;
        try {
            if (ready && started) {
                player.pause();
                started = false;
            }
            if (!resumeAfterFocus) abandonFocus();
            update("paused");
        } catch (RuntimeException invalid) { failed(); }
    }

    private void seek(long ms) {
        if (player == null) return;
        if (!ready) { position = Math.max(0, ms); return; }
        if (duration <= 0) return;
        try { player.seekTo(Math.max(0, Math.min(ms, duration)), MediaPlayer.SEEK_CLOSEST); }
        catch (RuntimeException invalid) { failed(); }
    }

    @Override void focusChanged(int change) {
        if (change == AudioManager.AUDIOFOCUS_GAIN) {
            if (resumeAfterFocus) resume();
        } else if (change == AudioManager.AUDIOFOCUS_LOSS) pause(false);
        else if (change < 0 && playWhenReady) pause(true);
    }

    private void metadata() {
        session.setMetadata(new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, subtitle)
                .putLong(MediaMetadata.METADATA_KEY_DURATION, duration > 0 ? duration : -1)
                .build());
    }

    private Notification controls() {
        Notification.Builder builder = notification(this, CHANNEL, "القرآن والإذاعة · Quran & Radio",
                NotificationManager.IMPORTANCE_LOW, title, subtitle).setCategory(Notification.CATEGORY_TRANSPORT);
        if (canSkip) builder.addAction(action("prev", android.R.drawable.ic_media_previous, "السابق"));
        builder.addAction(playWhenReady ? action("pause", android.R.drawable.ic_media_pause, "إيقاف مؤقت")
                : action("play", android.R.drawable.ic_media_play, "تشغيل"));
        if (canSkip) builder.addAction(action("next", android.R.drawable.ic_media_next, "التالي"));
        builder.addAction(action("stop", android.R.drawable.ic_menu_close_clear_cancel, "إيقاف · Stop"));
        return builder.setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken())
                .setShowActionsInCompactView(canSkip ? new int[]{0, 1, 2} : new int[]{0, 1})).build();
    }

    private void publish(String type) {
        if (ready && player != null) {
            try { position = Math.max(0, player.getCurrentPosition()); }
            catch (IllegalStateException ignored) { /* Retain the last good position. */ }
        }
        try {
            JSONObject event = new JSONObject().put("type", state).put("state", state)
                    .put("sessionId", currentSessionId)
                    .put("playing", "playing".equals(state)).put("positionMs", position).put("durationMs", duration)
                    .put("url", url).put("title", title).put("subtitle", subtitle).put("canSkip", canSkip);
            snapshot = event.toString();
            broadcast(this, event.put("type", type).toString());
        } catch (JSONException ignored) { /* All fields are strings, integers and booleans. */ }
    }

    private void update(String next) {
        handler.removeCallbacks(tick);
        handler.removeCallbacks(expire);
        state = next;
        publish(state);
        int code = "playing".equals(state) ? PlaybackState.STATE_PLAYING :
                "paused".equals(state) ? PlaybackState.STATE_PAUSED :
                "buffering".equals(state) ? PlaybackState.STATE_BUFFERING :
                "error".equals(state) ? PlaybackState.STATE_ERROR : PlaybackState.STATE_STOPPED;
        long actions = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE
                | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_STOP;
        if (duration > 0) actions |= PlaybackState.ACTION_SEEK_TO;
        if (canSkip) actions |= PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_SKIP_TO_NEXT;
        session.setPlaybackState(new PlaybackState.Builder().setActions(actions)
                .setState(code, position, code == PlaybackState.STATE_PLAYING ? 1f : 0f, SystemClock.elapsedRealtime()).build());
        if (code == PlaybackState.STATE_ERROR || code == PlaybackState.STATE_STOPPED) return;
        startForeground(ID, controls());
        if (code == PlaybackState.STATE_PLAYING) handler.postDelayed(tick, 1000);
        if (code == PlaybackState.STATE_PAUSED) handler.postDelayed(expire, 10 * 60_000L);
    }

    @Override void completed() {
        update("ended");
        ready = false;
        releasePlayer();
        // Give the WebView a short window to advance the queue while locked.
        handler.postDelayed(this::finishPlayback, 10000);
    }

    @Override void failed() {
        if (!fallbackUrls.isEmpty()) {
            prepareNext();
            return;
        }
        ready = false;
        update("error");
        finishPlayback();
    }

    private void stop() {
        update("stopped");
        ready = false;
        finishPlayback();
    }

    @Override public void onDestroy() {
        if (active == this) active = null;
        if (player != null) { state = "stopped"; publish(state); }
        unregisterReceiver(noisy);
        session.release();
        super.onDestroy();
    }
}
