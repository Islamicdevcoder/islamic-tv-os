package com.islamic.tv.remote;

import android.app.Notification;
import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.AudioPlaybackConfiguration;
import android.media.MediaMetadata;
import android.media.MediaPlayer;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.PowerManager;
import android.os.SystemClock;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;

public final class QuranMediaService extends PlaybackService {
    private static final String CHANNEL = "quran_playback";
    private static final int ID = 4102;
    static final String EVENT = "com.islamic.tv.remote.MEDIA_EVENT";
    static final String LOAD = "load";
    static final String PROXY_UPDATE = "proxy_update";
    static final String PROXY_STOP = "proxy_stop";
    private static final String STOPPED = "{\"type\":\"stopped\",\"state\":\"stopped\",\"playing\":false,\"sessionId\":\"\",\"positionMs\":0,\"durationMs\":0}";
    private static volatile String snapshot = STOPPED;
    private static QuranMediaService active; // Accessed only on the main looper.
    private static int pendingLoads;
    // Main-looper only, including bridge calls posted by MainActivity. Every new
    // request supersedes older queued updates, even before onCreate runs.
    private static long proxyGen;
    private static String requestedProxy, retiredProxy;
    private static final long BUFFER_TIMEOUT_MS = 60_000L;
    private MediaSession session;
    private int lastStartId;
    private String currentSessionId = "";
    private final ArrayDeque<String> fallbackUrls = new ArrayDeque<>();
    private String state = "stopped", url = "", title = "", subtitle = "", proxyKind = "";
    private boolean canSeek, canSkip, ready, started, resumeAfterFocus, playWhenReady, stalled;
    private boolean completionPending, waitingForAdhan;
    private boolean proxyMode, interruptionActive, resumeAfterInterruption;
    private boolean focusSuspended, userPaused, watchdogArmed;
    private long proxyPauseGen;
    private long position, duration;
    private final Runnable bufferingTimeout = () -> {
        watchdogArmed = false;
        if (!"buffering".equals(state)) return;
        if (proxyMode) proxyRemotePause("buffer-timeout", false);
        else {
            fallbackUrls.clear();
            failed();
        }
    };
    private PowerManager.WakeLock proxyWakeLock;
    private AudioManager.AudioPlaybackCallback playbackCallback;
    private final Runnable expire = this::stop;
    private final Runnable resumeFromInterruption = () -> {
        if (!proxyMode || !resumeAfterInterruption || userPaused || focusSuspended || interruptionActive
                || AdhanPlaybackService.sounding != null) return;
        if (inCall()) {
            handler.postDelayed(this::checkResume, 1000L);
            return;
        }
        proxyRemotePlay("focus-gain");
    };
    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (!"playing".equals(state)) return;
            publish("progress");
            handler.postDelayed(this, 1000);
        }
    };

    static String getState() { return snapshot; }

    private long scholarPauseDeadline;

    static boolean awaitingScholarPause() {
        return active != null && active.proxyMode && SystemClock.elapsedRealtime() < active.scholarPauseDeadline;
    }

    static void adhanStarting() {
        if (active == null || !active.proxyMode) return;
        if (active.playWhenReady && "scholar".equals(active.proxyKind))
            active.scholarPauseDeadline = SystemClock.elapsedRealtime() + 2000;
        active.interruptProxy();
    }

    static void adhanEnded() {
        if (active != null && AdhanPlaybackService.sounding == null) active.afterAdhan();
    }

    private void afterAdhan() {
        if (proxyMode) { checkResume(); return; }
        // A Pause or Stop during the Adhan has already cleared resumeAfterFocus.
        boolean wanted = waitingForAdhan && resumeAfterFocus;
        waitingForAdhan = false;
        if (!wanted) return;
        resumeAfterFocus = false;
        resume();
    }

    static boolean acceptsProxyEvent(String id, String type, long pauseGen) {
        if ("remote-stop".equals(type)) {
            return requestedProxy == null && pendingLoads == 0 && id.equals(retiredProxy);
        }
        if (!id.equals(requestedProxy)) return false;
        // Reject Play superseded by a pause, loss or unplug. A late state
        // acknowledgement from the page alone must not cancel a newer Play.
        return !"remote-play".equals(type) || (active != null && active.proxyMode
                && id.equals(active.currentSessionId) && !active.focusSuspended && !active.interruptionActive
                && active.proxyPauseGen == pauseGen);
    }

    static void play(Context context, String urlsJson, String title, String subtitle, boolean canSkip,
                     long startMs, String sessionId, boolean seekable) {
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
                    .putExtra("canSkip", canSkip).putExtra("canSeek", seekable).putExtra("startMs", startMs);
            context.startForegroundService(intent);
            pendingLoads++;
            invalidateProxy();
        } catch (JSONException | RuntimeException refused) {
            snapshot = "{\"type\":\"error\",\"state\":\"error\",\"playing\":false,\"positionMs\":0,\"durationMs\":0,\"url\":"
                    + JSONObject.quote(urls.isEmpty() ? "" : urls.get(0)) + ",\"sessionId\":"
                    + JSONObject.quote(sessionId == null ? "" : sessionId) + "}";
            broadcast(context, snapshot);
        }
    }

    private static String clamp(String value, int max) {
        if (value == null) return "";
        String clean = value.trim();
        return clean.length() > max ? clean.substring(0, max) : clean;
    }

    private static void invalidateProxy() {
        ++proxyGen;
        if (requestedProxy != null) retiredProxy = requestedProxy;
        requestedProxy = null;
    }

    static boolean updateProxy(Context context, String stateJson) {
        try {
            JSONObject state = new JSONObject(stateJson);
            String id = clamp(state.optString("sessionId"), 96);
            if (!state.optBoolean("active")) return stopProxy(context, id);
            // The page allocates a fresh id on each start. Metadata from the
            // old page may already be queued when a lock-screen Stop arrives.
            if (id.isEmpty() || id.equals(retiredProxy)) return false;
            Intent intent = new Intent(context, QuranMediaService.class).setAction(PROXY_UPDATE)
                    .putExtra("proxyGen", proxyGen + 1).putExtra("sessionId", id).putExtra("json", stateJson);
            boolean direct = active != null && pendingLoads == 0 && active.proxyMode;
            if (!direct) context.startForegroundService(intent);
            ++proxyGen;
            if (requestedProxy != null && !requestedProxy.equals(id)) retiredProxy = requestedProxy;
            requestedProxy = id;
            if (direct) active.applyProxyState(id, state);
            return true;
        } catch (JSONException | RuntimeException refused) { return false; }
    }

    static boolean stopProxy(Context context, String sessionId) {
        if (requestedProxy == null) return true;
        String id = clamp(sessionId, 96);
        if (!id.isEmpty() && !id.equals(requestedProxy)) return false;
        invalidateProxy();
        Intent stop = new Intent(context, QuranMediaService.class).setAction(PROXY_STOP)
                .putExtra("proxyGen", proxyGen);
        // Tear down a live proxy synchronously (including during Activity destruction).
        // If its start is still in transit, queue STOP behind the now-stale update.
        if (active != null && active.proxyMode) active.handleProxyStop(stop);
        else {
            try { context.startService(stop); }
            catch (RuntimeException restricted) { /* The generation check also rejects the update. */ }
        }
        return true;
    }

    private void handleProxyStop(Intent intent) {
        if (intent.getLongExtra("proxyGen", -1) == proxyGen && proxyMode) stopProxyInternal(false);
    }

    static void command(Context context, String command, long position) {
        if ("stop".equals(command) && requestedProxy != null && pendingLoads == 0) {
            stopProxy(context, "");
            return;
        }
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
            if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) {
                if (proxyMode) proxyRemotePause("noisy", false);
                else pause(false);
            }
        }
    };

    private static boolean isInterruptingUsage(int usage) {
        return usage == AudioAttributes.USAGE_VOICE_COMMUNICATION
                || usage == AudioAttributes.USAGE_VOICE_COMMUNICATION_SIGNALLING
                || usage == AudioAttributes.USAGE_NOTIFICATION_RINGTONE
                || usage == AudioAttributes.USAGE_ALARM;
    }

    private boolean inCall() {
        AudioManager audio = getSystemService(AudioManager.class);
        return audio == null || audio.getMode() != AudioManager.MODE_NORMAL;
    }

    private void checkResume() {
        handler.removeCallbacks(resumeFromInterruption);
        if (resumeAfterInterruption && !userPaused && !focusSuspended && !interruptionActive) {
            handler.postDelayed(resumeFromInterruption, 550L);
        }
    }

    private void interruptProxy() {
        if (playWhenReady && !userPaused) {
            resumeAfterInterruption = true;
            proxyRemotePause("focus-transient", true);
        }
    }

    private void registerPlaybackMonitor() {
        if (playbackCallback != null) return;
        AudioManager audio = getSystemService(AudioManager.class);
        if (audio == null) return;
        playbackCallback = new AudioManager.AudioPlaybackCallback() {
            @Override public void onPlaybackConfigChanged(List<AudioPlaybackConfiguration> configs) {
                if (!proxyMode || playbackCallback != this) return;
                boolean interrupting = false;
                if (configs != null) {
                    for (AudioPlaybackConfiguration cfg : configs) {
                        AudioAttributes attr = cfg != null ? cfg.getAudioAttributes() : null;
                        if (attr != null && isInterruptingUsage(attr.getUsage())) {
                            interrupting = true;
                            break;
                        }
                    }
                }
                if (interrupting && !interruptionActive) {
                    interruptionActive = true;
                    interruptProxy();
                } else if (!interrupting && interruptionActive) {
                    interruptionActive = false;
                    checkResume();
                }
            }
        };
        try { audio.registerAudioPlaybackCallback(playbackCallback, handler); }
        catch (RuntimeException ignored) { playbackCallback = null; }
    }

    private void unregisterPlaybackMonitor() {
        handler.removeCallbacks(resumeFromInterruption);
        interruptionActive = focusSuspended = userPaused = false;
        resumeAfterInterruption = false;
        if (playbackCallback != null) {
            AudioManager audio = getSystemService(AudioManager.class);
            if (audio != null) {
                try { audio.unregisterAudioPlaybackCallback(playbackCallback); }
                catch (RuntimeException ignored) {}
            }
            playbackCallback = null;
        }
    }

    private void acquireProxyWakeLock(boolean buffering) {
        try {
            if (proxyWakeLock == null) {
                PowerManager pm = getSystemService(PowerManager.class);
                if (pm == null) return;
                proxyWakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "IslamicTV:BackgroundAudio");
                proxyWakeLock.setReferenceCounted(false);
            }
            proxyWakeLock.acquire(buffering ? BUFFER_TIMEOUT_MS : 4 * 60 * 60_000L);
        } catch (RuntimeException ignored) {}
    }

    private void releaseProxyWakeLock() {
        if (proxyWakeLock != null) {
            try { if (proxyWakeLock.isHeld()) proxyWakeLock.release(); }
            catch (RuntimeException ignored) {}
        }
    }

    @Override public void onCreate() {
        super.onCreate();
        active = this;
        session = new MediaSession(this, "Islamic TV Audio");
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() {
                if (proxyMode) proxyRemotePlay("user");
                else resume();
            }
            @Override public void onPause() {
                if (proxyMode) proxyRemotePause("user", false);
                else pause(false);
            }
            @Override public void onStop() {
                if (proxyMode) stopProxyInternal(true);
                else stop();
            }
            @Override public void onSeekTo(long ms) {
                if (proxyMode) proxyRemoteSeek(ms);
                else seek(ms);
            }
            @Override public void onSkipToNext() { skip("next"); }
            @Override public void onSkipToPrevious() { skip("prev"); }
        }, handler);
        IntentFilter filter = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(noisy, filter, RECEIVER_NOT_EXPORTED);
        else registerReceiver(noisy, filter);
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        lastStartId = startId;
        String action = intent == null ? null : intent.getAction();
        if (PROXY_UPDATE.equals(action) || PROXY_STOP.equals(action)) {
            if (PROXY_STOP.equals(action)) {
                handleProxyStop(intent);
            } else if (intent.getLongExtra("proxyGen", -1) == proxyGen
                    && stringExtra(intent, "sessionId").equals(requestedProxy)) {
                try { applyProxyState(requestedProxy, new JSONObject(stringExtra(intent, "json"))); }
                catch (JSONException | RuntimeException invalid) {
                    invalidateProxy();
                    if (proxyMode) stopProxyInternal(true);
                }
            }
            if (!proxyMode && player == null && pendingLoads == 0 && requestedProxy == null) {
                // A cancelled startForegroundService still owes Android a prompt
                // foreground transition. Never leave a stale start or lock behind.
                if (PROXY_UPDATE.equals(action)) startForeground(ID, controls());
                stopForeground(STOP_FOREGROUND_REMOVE);
                stopSelfResult(startId);
            }
            return START_NOT_STICKY;
        }
        if (intent == null || !LOAD.equals(action)) {
            if (intent == null || (player == null && !proxyMode)) {
                if (proxyMode) stopProxyInternal(true);
                else stop();
            } else {
                control(action, intent.getLongExtra("positionMs", 0));
            }
            return START_NOT_STICKY;
        }
        if (pendingLoads > 0) pendingLoads--;
        handler.removeCallbacksAndMessages(null);
        watchdogArmed = false;
        proxyMode = false;
        proxyKind = "";
        releaseProxyWakeLock();
        unregisterPlaybackMonitor();
        releasePlayer();
        currentSessionId = stringExtra(intent, "sessionId");
        fallbackUrls.clear();
        fallbackUrls.addAll(intent.getStringArrayListExtra("urls"));
        resumeAfterFocus = waitingForAdhan = false;
        playWhenReady = true;
        title = stringExtra(intent, "title");
        subtitle = stringExtra(intent, "subtitle");
        canSkip = intent.getBooleanExtra("canSkip", false);
        canSeek = intent.getBooleanExtra("canSeek", false);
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
        ready = started = stalled = completionPending = false;
        duration = 0;
        metadata();
        update(playWhenReady ? "buffering" : "paused");
        // A stream can fail while paused for another app. Retain the request
        // across mirrors so its matching gain can still wake the replacement.
        prepare(url, AudioAttributes.USAGE_MEDIA, resumeAfterFocus);
    }

    private static String stringExtra(Intent intent, String key) {
        String value = intent.getStringExtra(key);
        return value == null ? "" : value;
    }

    private void applyProxyState(String id, JSONObject info) {
        boolean fresh = !proxyMode || !id.equals(currentSessionId);
        if (fresh) {
            handler.removeCallbacksAndMessages(null);
            watchdogArmed = false;
            unregisterPlaybackMonitor();
            releaseProxyWakeLock();
            releasePlayer();
            fallbackUrls.clear();
            ready = started = stalled = false;
            url = "";
        }
        proxyMode = true;
        currentSessionId = id;
        proxyKind = clamp(info.optString("kind", "scholar"), 24);
        title = clamp(info.optString("title"), 160);
        subtitle = clamp(info.optString("subtitle"), 160);
        if (title.isEmpty()) title = AppLook.text(this, R.string.app_name);
        if (subtitle.isEmpty()) subtitle = AppLook.text(this, R.string.app_name);
        canSkip = info.optBoolean("canSkip");
        canSeek = info.optBoolean("canSeek", true) && ("scholar".equals(proxyKind)
                || "local".equals(proxyKind) || "surah".equals(proxyKind));
        position = Math.max(0L, info.optLong("positionMs"));
        duration = Math.max(0L, info.optLong("durationMs"));
        boolean playing = info.optBoolean("playing"), buffering = info.optBoolean("buffering");
        if (fresh || (!playing && !buffering)) scholarPauseDeadline = 0;
        // A transient pause acknowledgement is not a user pause. Explicit pause
        // intent always cancels auto-resume, even between loss and gain.
        boolean explicitPause = info.optBoolean("userPaused", false);
        // WebView can report YouTube's pause before the ringtone callback.
        // Keep the same transient resume as a call that reached the monitor first.
        if (!fresh && "scholar".equals(proxyKind) && playWhenReady
                && !playing && !buffering && !explicitPause && inCall()) {
            interruptProxy();
            checkResume();
            return;
        }
        if (explicitPause) proxyPauseGen++;
        playWhenReady = !explicitPause && (playing || buffering);
        if (explicitPause || (!playWhenReady && !resumeAfterInterruption)) {
            userPaused = true;
            cancelProxyResume();
        } else if (playWhenReady) {
            userPaused = false;
        }
        registerPlaybackMonitor();
        session.setActive(true);
        metadata();
        if (playWhenReady && (focusSuspended || interruptionActive || inCall() || AdhanPlaybackService.sounding != null)) {
            interruptProxy();
            checkResume();
            return;
        }
        if (playWhenReady) resumeAfterInterruption = false;
        updateProxyState(playWhenReady ? (buffering ? "buffering" : "playing") : "paused");
    }

    private void cancelProxyResume() {
        resumeAfterInterruption = focusSuspended = false;
        handler.removeCallbacks(resumeFromInterruption);
        abandonFocus();
    }

    private void publishProxyCommand(String type, String reason, long posMs) {
        try {
            JSONObject event = new JSONObject()
                    .put("type", type)
                    .put("source", "proxy")
                    .put("kind", proxyKind)
                    .put("reason", reason == null ? "" : reason)
                    .put("sessionId", currentSessionId)
                    .put("positionMs", Math.max(0L, posMs));
            if ("remote-play".equals(type)) event.put("pauseGen", proxyPauseGen);
            broadcast(this, event.toString());
        } catch (JSONException ignored) {}
    }

    private void proxyRemotePlay(String reason) {
        // The page ignores Play when it is already playing or loading. There
        // would be no new acknowledgement to disarm the buffering watchdog.
        if (!proxyMode || playWhenReady) return;
        if (focusSuspended || interruptionActive || inCall() || AdhanPlaybackService.sounding != null) return;
        userPaused = resumeAfterInterruption = false;
        handler.removeCallbacks(resumeFromInterruption);
        playWhenReady = true;
        updateProxyState("buffering");
        if (playWhenReady) publishProxyCommand("remote-play", reason, position);
    }

    private void proxyRemotePause(String reason, boolean transientLoss) {
        if (!proxyMode) return;
        proxyPauseGen++;
        if (!transientLoss) {
            userPaused = true;
            cancelProxyResume();
        }
        playWhenReady = false;
        updateProxyState("paused");
        publishProxyCommand("remote-pause", reason, position);
    }

    private void watchBuffering(String next) {
        if (!"buffering".equals(next)) {
            handler.removeCallbacks(bufferingTimeout);
            watchdogArmed = false;
        } else if (!watchdogArmed) {
            watchdogArmed = true;
            handler.postDelayed(bufferingTimeout, BUFFER_TIMEOUT_MS);
        }
    }

    private void proxyRemoteSeek(long ms) {
        if (!proxyMode || !canSeek || duration <= 0) return;
        position = Math.max(0L, Math.min(ms, duration));
        publishProxyCommand("remote-seek", "user", position);
    }

    private void updateProxyState(String next) {
        handler.removeCallbacks(tick);
        handler.removeCallbacks(expire);
        boolean enteringBuffer = "buffering".equals(next) && !watchdogArmed;
        watchBuffering(next);
        state = next;
        try {
            snapshot = new JSONObject().put("type", state).put("state", state)
                    .put("source", "proxy").put("kind", proxyKind)
                    .put("sessionId", currentSessionId)
                    .put("playing", "playing".equals(state)).put("positionMs", position)
                    .put("durationMs", duration).put("title", title).put("subtitle", subtitle)
                    .put("canSeek", canSeek).put("canSkip", canSkip).toString();
        } catch (JSONException ignored) {}
        int code = "playing".equals(state) ? PlaybackState.STATE_PLAYING :
                "paused".equals(state) ? PlaybackState.STATE_PAUSED :
                "buffering".equals(state) ? PlaybackState.STATE_BUFFERING : PlaybackState.STATE_STOPPED;
        long actions = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE
                | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_STOP;
        if (canSeek && duration > 0) actions |= PlaybackState.ACTION_SEEK_TO;
        if (canSkip) actions |= PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_SKIP_TO_NEXT;
        session.setPlaybackState(new PlaybackState.Builder().setActions(actions)
                .setState(code, position, code == PlaybackState.STATE_PLAYING ? 1f : 0f, SystemClock.elapsedRealtime()).build());
        if (code == PlaybackState.STATE_STOPPED) return;
        startForeground(ID, controls());
        if (playWhenReady) {
            // Android 15 requires a foreground service before requesting focus.
            // WebView takes focus itself for an ayah, recording or lesson. A
            // second request from the proxy makes the two pause each other.
            boolean pageOwnsFocus = "mushaf".equals(proxyKind) || "local".equals(proxyKind) || "scholar".equals(proxyKind);
            if (!pageOwnsFocus && !requestFocus(AudioManager.AUDIOFOCUS_GAIN)) {
                proxyRemotePause("focus-denied", false);
                return;
            }
            // Repeated metadata updates must not extend the buffering deadline.
            if (enteringBuffer || code == PlaybackState.STATE_PLAYING) acquireProxyWakeLock(enteringBuffer);
        } else releaseProxyWakeLock();
        if (code == PlaybackState.STATE_PAUSED) handler.postDelayed(expire, 10 * 60_000L);
    }

    private void detachProxy(String reason) {
        if (currentSessionId.equals(requestedProxy)) invalidateProxy();
        if (reason != null && proxyMode) publishProxyCommand("remote-stop", reason, position);
        proxyMode = false;
        proxyKind = "";
        playWhenReady = false;
        state = "stopped";
        snapshot = STOPPED;
    }

    private void stopProxyInternal(boolean notifyJs) {
        detachProxy(notifyJs ? "user" : null);
        releaseProxyWakeLock();
        unregisterPlaybackMonitor();
        session.setPlaybackState(new PlaybackState.Builder()
                .setState(PlaybackState.STATE_STOPPED, 0, 0f, SystemClock.elapsedRealtime()).build());
        session.setActive(false);
        finishPlayback();
    }

    private void control(String command, long ms) {
        if (proxyMode) {
            if ("play".equals(command)) proxyRemotePlay("user");
            else if ("pause".equals(command)) proxyRemotePause("user", false);
            else if ("stop".equals(command)) stopProxyInternal(true);
            else if ("seek".equals(command)) proxyRemoteSeek(ms);
            else if ("prev".equals(command) || "next".equals(command)) skip(command);
            return;
        }
        if ("play".equals(command)) resume();
        else if ("pause".equals(command)) pause(false);
        else if ("stop".equals(command)) stop();
        else if ("seek".equals(command)) seek(ms);
        else if ("prev".equals(command) || "next".equals(command)) skip(command);
    }

    private void skip(String direction) {
        if (!canSkip) return;
        if (proxyMode) publishProxyCommand(direction, "user", position);
        else if (player != null) publish(direction);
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
        // During a transient loss we retain the focus request. Its presence
        // alone does not mean we may play, even on a second Bluetooth Play.
        if (player == null || started) return;
        if (resumeAfterFocus) {
            // Still waiting for the call to end. Answer the button, so the
            // page and the lock screen do not stay on a loading state.
            update("paused");
            return;
        }
        playWhenReady = true;
        if (completionPending) {
            // The WebView ignores an end received while paused. A permitted
            // resume from audio focus or the lock screen reopens the queue.
            update("buffering");
            completed();
            return;
        }
        if (!ready) { update("buffering"); return; }
        try {
            // The next surah can become ready in the middle of an Adhan or a call. It waits, and returns by itself.
            waitingForAdhan = AdhanPlaybackService.sounding != null;
            if (waitingForAdhan || !requestFocus(AudioManager.AUDIOFOCUS_GAIN, true)) {
                if (!waitingForAdhan && !focusDelayed) { pause(false); return; }
                resumeAfterFocus = true;
                playWhenReady = false;
                update("paused");
                return;
            }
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
        if (!canSeek || player == null) return;
        if (!ready) { position = Math.max(0, ms); return; }
        if (duration <= 0) return;
        try {
            player.seekTo(Math.max(0, Math.min(ms, duration)), MediaPlayer.SEEK_CLOSEST);
            completionPending = false;
        } catch (RuntimeException invalid) { failed(); }
    }

    @Override void focusChanged(int change) {
        if (proxyMode) {
            if (change == AudioManager.AUDIOFOCUS_GAIN) {
                focusSuspended = false;
                checkResume();
            } else if (change == AudioManager.AUDIOFOCUS_LOSS) {
                proxyRemotePause("focus-loss", false);
            } else if (change < 0) {
                focusSuspended = true;
                interruptProxy();
            }
            return;
        }
        if (change == AudioManager.AUDIOFOCUS_GAIN) {
            if (resumeAfterFocus) {
                resumeAfterFocus = false;
                resume();
            }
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
        Context words = AppLook.words(this);
        Notification.Builder builder = notification(this, CHANNEL, words.getString(R.string.media_channel),
                NotificationManager.IMPORTANCE_LOW, title, subtitle).setCategory(Notification.CATEGORY_TRANSPORT);
        if (canSkip) builder.addAction(action("prev", android.R.drawable.ic_media_previous, words.getString(R.string.previous)));
        builder.addAction(playWhenReady ? action("pause", android.R.drawable.ic_media_pause, words.getString(R.string.pause))
                : action("play", android.R.drawable.ic_media_play, words.getString(R.string.play)));
        if (canSkip) builder.addAction(action("next", android.R.drawable.ic_media_next, words.getString(R.string.next)));
        builder.addAction(action("stop", android.R.drawable.ic_menu_close_clear_cancel, words.getString(R.string.stop)));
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
                    .put("url", url).put("title", title).put("subtitle", subtitle).put("canSeek", canSeek).put("canSkip", canSkip);
            snapshot = event.toString();
            broadcast(this, event.put("type", type).toString());
        } catch (JSONException ignored) { /* All fields are strings, integers and booleans. */ }
    }

    private void update(String next) {
        handler.removeCallbacks(tick);
        handler.removeCallbacks(expire);
        watchBuffering(next);
        state = next;
        publish(state);
        int code = "playing".equals(state) ? PlaybackState.STATE_PLAYING :
                "paused".equals(state) ? PlaybackState.STATE_PAUSED :
                "buffering".equals(state) ? PlaybackState.STATE_BUFFERING :
                "error".equals(state) ? PlaybackState.STATE_ERROR : PlaybackState.STATE_STOPPED;
        long actions = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE
                | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_STOP;
        if (canSeek && duration > 0) actions |= PlaybackState.ACTION_SEEK_TO;
        if (canSkip) actions |= PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_SKIP_TO_NEXT;
        session.setPlaybackState(new PlaybackState.Builder().setActions(actions)
                .setState(code, position, code == PlaybackState.STATE_PLAYING ? 1f : 0f, SystemClock.elapsedRealtime()).build());
        if (code == PlaybackState.STATE_ERROR || code == PlaybackState.STATE_STOPPED) return;
        startForeground(ID, controls());
        if (code == PlaybackState.STATE_PLAYING) handler.postDelayed(tick, 1000);
        if (code == PlaybackState.STATE_PAUSED) handler.postDelayed(expire, 10 * 60_000L);
    }

    @Override void completed() {
        // MediaPlayer can enqueue completion just before Pause. Publishing
        // "ended" advances the WebView queue, so wait for a permitted resume.
        if (!playWhenReady) {
            completionPending = true;
            return;
        }
        completionPending = started = false;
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
        if (proxyMode) {
            stopProxyInternal(true);
            return;
        }
        update("stopped");
        ready = false;
        finishPlayback();
    }

    @Override void finishPlayback() {
        playWhenReady = resumeAfterFocus = started = completionPending = waitingForAdhan = false;
        clearPlayback();
        // A Stop or expiry for A may run while Android is already delivering
        // LOAD for B. Unconditional stopSelf() would cancel that newer start.
        stopSelfResult(lastStartId);
    }

    @Override public void onDestroy() {
        if (active == this) active = null;
        if (proxyMode && currentSessionId.equals(requestedProxy)) {
            // The service may be removed without a preceding transport Stop.
            // Do not leave the page playing with no controls or focus owner.
            detachProxy("service-end");
        } else if (player != null) {
            state = "stopped";
            publish(state);
        }
        releaseProxyWakeLock();
        unregisterPlaybackMonitor();
        unregisterReceiver(noisy);
        session.release();
        super.onDestroy();
    }
}
