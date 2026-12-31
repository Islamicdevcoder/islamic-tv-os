#!/usr/bin/env python3
"""Run Android playback and remote callbacks on a host JDK, offline.

Like qa_android_flow.py, compile the actual Java methods with small substitutes
for platform boundaries. No device, WebView, Android SDK or audio is used.
"""
import os
from pathlib import Path
import subprocess
import tempfile


ROOT = Path(__file__).resolve().parents[1]
PHONE = ROOT / 'android-app/src/com/islamic/tv/remote'
TV = ROOT / 'android-tv-app/src/com/islamic/tv/sanctuary'


def member(source, declaration):
    """Read one Java method or lambda field, including nested blocks."""
    start = source.index(declaration)
    end = source.index('\n    }', start) + len('\n    }')
    if source[end] == ';':
        end += 1
    return source[start:end]


def media_harness():
    source = (PHONE / 'QuranMediaService.java').read_text(encoding='utf-8')
    methods = [member(source, declaration) for declaration in (
        'private final Runnable resumeFromInterruption',
        'private void checkResume(', 'private void interruptProxy(',
        'private void proxyRemotePlay(', 'private void proxyRemotePause(',
        'private void cancelProxyResume(', 'private void resume(', 'static void adhanEnded(', 'private void afterAdhan(',
        'private void pause(', 'void focusChanged(', 'private void prepareNext(',
        'private void stop(', 'void finishPlayback(', 'void completed(', 'private void seek(',
        'private static String clamp(', 'private static void invalidateProxy(',
        'static boolean updateProxy(', 'static boolean acceptsProxyEvent(', 'private void detachProxy(',
    )]
    return r'''
class MediaChecks extends Checks {
    static class AudioManager {
        static final int AUDIOFOCUS_GAIN = 1, AUDIOFOCUS_LOSS = -1;
    }
    static class AudioAttributes { static final int USAGE_MEDIA = 1; }
    static class QuranMediaService {}
    static class Context {
        int starts;
        void startForegroundService(Intent intent) { starts++; }
    }
    static class Intent {
        Intent(Context c, Class<?> service) {}
        Intent setAction(String action) { return this; }
        Intent putExtra(String name, Object value) { return this; }
    }
    static class JSONException extends Exception {}
    // Only active sessions are submitted to updateProxy in this fixture.
    static class JSONObject {
        final String id;
        JSONObject(String id) throws JSONException { this.id = id; }
        String optString(String name) { return id; }
        boolean optBoolean(String name) { return true; }
    }
    static final String PROXY_UPDATE = "proxy_update";
    static final String STOPPED = "stopped";
    static String snapshot;
    String currentSessionId, proxyKind;
    static long proxyGen;
    static int pendingLoads;
    static String requestedProxy, retiredProxy;
    static MediaChecks active;
    static boolean stopProxy(Context context, String id) { throw new AssertionError(); }
    void applyProxyState(String id, JSONObject payload) { throw new AssertionError(); }
    void stopProxyInternal(boolean notify) { throw new AssertionError(); }
    int lastStartId, stoppedId;
    void releasePlayer() { player = null; }
    void clearPlayback() { releasePlayer(); }
    void stopSelfResult(int id) { stoppedId = id; }
    final java.util.Deque<String> fallbackUrls = new java.util.ArrayDeque<>();
    boolean keepFocus;
    String url;
    long duration;
    void metadata() {}
    void prepare(String url, int usage, boolean retainFocus) { keepFocus = retainFocus; }
    static class MediaPlayer {
        static final int SEEK_CLOSEST = 3;
        int starts;
        void start() { starts++; }
        void pause() {}
        void seekTo(long ms, int mode) {}
    }
    static class Handler {
        Runnable queued;
        void postDelayed(Runnable task, long ms) { queued = task; }
        void removeCallbacks(Runnable task) { if (queued == task) queued = null; }
        void drain() { Runnable task = queued; queued = null; if (task != null) task.run(); }
    }
    final Handler handler = new Handler();
    MediaPlayer player = new MediaPlayer();
    boolean canSeek = true, completionPending, waitingForAdhan, focusDelayed, delay;
    static class AdhanPlaybackService { static String sounding; }
    boolean ready = true, started, resumeAfterFocus, playWhenReady, stalled;
    boolean proxyMode, interruptionActive, resumeAfterInterruption, focusSuspended, userPaused;
    boolean grant = true, call;
    int plays, stops;
    String state = "paused";
    long position, proxyPauseGen;
    boolean inCall() { return call; }
    boolean requestFocus(int gain) { return grant; }
    boolean requestFocus(int gain, boolean wait) { focusDelayed = wait && delay; return grant && !focusDelayed; }
    void abandonFocus() { focusDelayed = false; }
    void failed() { throw new AssertionError("unexpected player error"); }
    String previousState;
    void update(String next) { previousState = state; state = next; }
    void updateProxyState(String next) { state = next; }
    void publishProxyCommand(String type, String reason, long position) {
        if (type.equals("remote-play")) plays++;
        if (type.equals("remote-stop")) stops++;
    }
''' + '\n'.join(methods) + r'''
    void run() {
        resume();
        focusChanged(-2);
        assert !started && resumeAfterFocus;
        resume(); // MediaSession Play while focus is still held by another app
        check(!started && player.starts == 1, "native Play bypassed transient loss");
        focusChanged(1);
        check(started && player.starts == 2, "focus return must resume once");
        focusChanged(-3);
        focusChanged(-2);
        pause(false);
        focusChanged(1);
        check(!started && player.starts == 2, "manual pause must survive focus return");
        grant = false;
        resume();
        check(!started && "paused".equals(state), "focus denied");
        grant = true;
        ready = false;
        resume();
        pause(false);
        ready = true;
        check(!playWhenReady && !started, "pause while preparing");
        resume();
        focusChanged(-2);
        fallbackUrls.add("mirror");
        prepareNext();
        check(keepFocus && !playWhenReady, "fallback lost pending gain or played during interruption");
        focusChanged(1);
        check(playWhenReady && !started, "gain while preparing a fallback must wait for readiness");
        ready = true;
        resume();
        focusChanged(-2);
        lastStartId = 42;
        stop();
        focusChanged(1);
        check(player == null && !playWhenReady && !resumeAfterFocus, "Stop during interruption must be final");
        check(stoppedId == 42, "Stop must only retire delivered starts");
        MediaChecks end = new MediaChecks();
        end.resume();
        end.focusChanged(-2);
        end.completed();
        check("paused".equals(end.state), "late completion advanced during interruption");
        end.pause(false);
        end.focusChanged(1);
        check("paused".equals(end.state), "late completion overrode manual pause");
        end.resume();
        check("ended".equals(end.state), "Play after a deferred completion must advance");
        check("buffering".equals(end.previousState), "WebView must see Play before a deferred end");
        end = new MediaChecks();
        end.resume();
        end.focusChanged(-2);
        end.completed();
        end.focusChanged(1);
        check("ended".equals(end.state) && "buffering".equals(end.previousState),
            "focus regain must authorize the deferred end before advancing");
        end = new MediaChecks();
        end.duration = 60000;
        end.resume();
        end.pause(false);
        end.completed();
        end.seek(1200);
        end.resume();
        check("playing".equals(end.state), "seeking back must cancel deferred completion");

        for (String during : new String[]{"nothing", "pause", "stop", "play"}) {
            MediaChecks next = new MediaChecks();
            active = next;
            AdhanPlaybackService.sounding = "Isha";
            next.playWhenReady = true;
            next.resume(); // the next surah became ready while the Adhan sounds
            check(!next.started && "paused".equals(next.state), "the next surah cut the Adhan");
            if (during.equals("pause")) next.pause(false);
            if (during.equals("stop")) next.stop();
            if (during.equals("play")) next.resume();
            adhanEnded();
            check(!next.started, "recitation returned before the Adhan ended");
            AdhanPlaybackService.sounding = null;
            adhanEnded();
            adhanEnded();
            boolean wanted = during.equals("nothing") || during.equals("play");
            check(next.started == wanted, "after the Adhan with " + during);
        }
        active = null;
        MediaChecks call = new MediaChecks();
        call.delay = true;
        call.resume();
        check(!call.started && call.resumeAfterFocus, "a surah starting during a call must wait");
        call.delay = false;
        call.focusChanged(1);
        check(call.started, "the waiting surah must start after the call");
        call = new MediaChecks();
        call.delay = true;
        call.resume();
        call.pause(false);
        call.delay = false;
        call.focusChanged(1);
        check(!call.started, "Pause during the call must win");

        proxyMode = true;
        proxyRemotePlay("user");
        state = "playing";
        proxyRemotePlay("user");
        check("playing".equals(state) && plays == 1, "duplicate Play armed buffering on a playing proxy");
        plays = 0;
        focusChanged(-2);
        focusChanged(1);
        proxyRemotePause("user", false);
        handler.drain();
        check(plays == 0 && !playWhenReady, "manual pause after gain must cancel delayed Play");
        proxyRemotePlay("user");
        focusChanged(-2);
        interruptionActive = true;
        focusChanged(1);
        handler.drain();
        check(!playWhenReady, "active alarm must block gain");
        interruptionActive = false;
        checkResume();
        handler.drain();
        check(plays == 2 && playWhenReady, "auto-resume once after last interruption");
        focusChanged(-2);
        focusChanged(-1);
        focusChanged(1);
        handler.drain();
        check(!playWhenReady && plays == 2, "permanent loss cancels pending resume");
        Context context = new Context();
        check(updateProxy(context, "A"), "first proxy start");
        invalidateProxy(); // remote Stop before the WebView hears about it
        check(acceptsProxyEvent("A", "remote-stop", -1) && !acceptsProxyEvent("A", "remote-play", proxyPauseGen),
                "only Stop may reach the retired session");
        check(!updateProxy(context, "A") && context.starts == 1, "late metadata resurrected stopped proxy");
        check(updateProxy(context, "B"), "new session after Stop");
        check(!updateProxy(context, "A") && "B".equals(requestedProxy), "retired proxy displaced replacement");
        active = this;
        currentSessionId = "B";
        proxyRemotePlay("user");
        long sentAt = proxyPauseGen;
        check(acceptsProxyEvent("B", "remote-play", sentAt) && !acceptsProxyEvent("A", "remote-stop", -1),
                "accept current Play and reject older Stop");
        playWhenReady = false; // late acknowledgement of a previous Pause
        check(acceptsProxyEvent("B", "remote-play", sentAt), "late acknowledgement swallowed manual Play");
        interruptionActive = true;
        check(!acceptsProxyEvent("B", "remote-play", sentAt), "interrupting audio started before Play delivery");
        interruptionActive = false;
        proxyRemotePause("noisy", false);
        check(!acceptsProxyEvent("B", "remote-play", sentAt) && acceptsProxyEvent("B", "remote-pause", -1),
                "unplug must cancel in-flight Play");
        proxyRemotePlay("user");
        focusChanged(-2);
        focusChanged(1);
        int sent = plays;
        snapshot = "paused";
        detachProxy("service-end");
        handler.drain();
        check(stops == 1 && STOPPED.equals(snapshot) && requestedProxy == null,
                "service teardown must stop the WebView and clear its snapshot");
        check(plays == sent && !playWhenReady, "Stop while waiting for resume must be final");
    }
}
'''


def tv_harness():
    source = (TV / 'MainActivity.java').read_text(encoding='utf-8')
    methods = [member(source, declaration) for declaration in (
        'public void onBackPressed(', 'private void clearExitHint(', 'private void cancelPendingBack(',
        'public void onWindowFocusChanged(', 'protected void onPause(',
    )]
    return r'''
class TvChecks extends Checks {
    static class SystemClock {
        static long time;
        static long elapsedRealtime() { return time += 150; }
    }
    static class Web {
        final java.util.Queue<java.util.function.Consumer<String>> pending = new java.util.ArrayDeque<>();
        void evaluateJavascript(String script, java.util.function.Consumer<String> callback) { pending.add(callback); }
        void reply(String result) { pending.remove().accept(result); }
        void onPause() {}
    }
    static class Toast {
        static final int LENGTH_SHORT = 0;
        static Toast makeText(Object context, String message, int length) { return new Toast(); }
        void show() {}
        void cancel() {}
    }
    static class R { static class string { static final int exit_hint = 1; } }
    static class AppText { static String get(Object context, int id) { return ""; } }
    final Web web = new Web(), ota = new Web();
    Toast exitHint;
    long lastBack = -1;
    int backGeneration;
    boolean finished;
    boolean hasWindowFocus() { return true; }
    boolean isFinishing() { return finished; }
    boolean isDestroyed() { return false; }
    void finish() { finished = true; }
    void cancelMenu() {}
    void hideSystemBars() {}
''' + '\n'.join(methods) + r'''
    void run() {
        onBackPressed();
        onWindowFocusChanged(false);
        onWindowFocusChanged(true);
        web.reply("true");
        check(exitHint == null, "Back from before focus loss armed exit after returning");
        onPause();
        onBackPressed();
        onPause();
        web.reply("true");
        check(exitHint == null, "Back from paused activity armed exit");
        onBackPressed();
        cancelPendingBack(); // non-Back key down
        web.reply("true");
        check(exitHint == null, "direction key must invalidate an earlier Home response");
        onPause();
        onBackPressed();
        web.reply("null");
        check(exitHint == null, "missing WebView reply counted as Home");
        onPause();
        onBackPressed();
        web.reply("false");
        check(exitHint == null && !finished, "closing an overlay must not arm exit");
        onBackPressed();
        onBackPressed();
        web.reply("true");
        check(exitHint != null && !finished, "first Home Back must show the exit hint");
        web.reply("true");
        check(exitHint == null && finished, "two rapid Home Backs must still exit");
    }
}
'''


def phone_harness():
    source = (PHONE / 'MainActivity.java').read_text(encoding='utf-8')
    methods = [member(source, declaration) for declaration in (
        'private void handleBackNavigation(', 'private void finishFilePicker(',
        'protected void onActivityResult(', 'private void destroyStorageCleanup(',
        'public boolean dispatchKeyEvent(', 'private void stopSanctuaryProxy(',
    )]
    return r'''
class PhoneChecks extends Checks {
    static class AdhanPlaybackService { static String sounding; }
    static class QuranMediaService {
        static String owner;
        static int pauses;
        static void command(Object context, String cmd, long position) {
            if ("pause".equals(cmd)) pauses++;
        }
        static void stopProxy(Object context, String id) {
            if (id.isEmpty() || id.equals(owner)) owner = null;
        }
    }
    String sanctuaryProxyId;
    boolean background;
    Object getApplicationContext() { return this; }
    void setSanctuaryBackgroundAudio(boolean active) { background = active; }
    static class WebView extends TvChecks.Web {
        int destroyed, volume;
        void performHapticFeedback(int type) {}
        void evaluateJavascript(String script, java.util.function.Consumer<String> callback) {
            if (callback == null) volume += Integer.parseInt(script);
            else super.evaluateJavascript(script, callback);
        }
        void destroy() { destroyed++; }
        boolean canGoBack() { return false; }
        void goBack() { throw new AssertionError(); }
    }
    static class HapticFeedbackConstants { static final int KEYBOARD_TAP = 3; }
    static class KeyEvent {
        static final int KEYCODE_MEDIA_PAUSE = 127, KEYCODE_VOLUME_UP = 24, KEYCODE_VOLUME_DOWN = 25, ACTION_DOWN = 0, ACTION_UP = 1;
        int code = KEYCODE_VOLUME_UP, action = ACTION_DOWN, repeat;
        int getKeyCode() { return code; }
        int getAction() { return action; }
        int getRepeatCount() { return repeat; }
    }
    final int[] volumePressGeneration = {-1, -1};
    boolean resumed = true;
    String volumeScript(int delta) { return Integer.toString(delta); }
    static class Uri {}
    static class ClipData {
        int getItemCount() { return 2; }
        ClipData getItemAt(int i) { return this; }
        Uri getUri() { return new Uri(); }
    }
    static class Intent {
        ClipData getClipData() { return new ClipData(); }
    }
    static class WebChromeClient {
        static class FileChooserParams {
            static Uri[] parseResult(int result, Intent data) { return null; }
        }
    }
    interface ValueCallback<T> { void onReceiveValue(T result); }
    final int REQ_FILE = 1002, RESULT_OK = -1;
    final WebView sanctuary = new WebView(), webView = new WebView();
    final java.util.concurrent.atomic.AtomicInteger loadGen = new java.util.concurrent.atomic.AtomicInteger();
    WebView storageCleanup;
    boolean finished, tvMode, fileForSanctuary, pageLoaded = true;
    int backGeneration, filePickerGen, deliveries, selected;
    ValueCallback<Uri[]> filePathCallback;
    boolean isDestroyed() { return false; }
    boolean isFinishing() { return finished; }
    boolean onSanctuaryPage() { return true; }
    boolean trustedPage() { return tvMode; }
    boolean pairingPage() { return false; }
    void finish() { finished = true; }
    void showMode(boolean tv) { tvMode = tv; }
    void receive(Uri[] files) {
        assert filePathCallback == null : "clear callback before delivery";
        deliveries++;
        selected = files == null ? 0 : files.length;
    }
''' + '\n'.join(methods) + r'''
    void run() {
        background = true;
        sanctuaryProxyId = "A";
        QuranMediaService.owner = "B";
        stopSanctuaryProxy(null);
        check(!background && "B".equals(QuranMediaService.owner), "old Activity stopped replacement playback");
        background = true;
        sanctuaryProxyId = "B";
        stopSanctuaryProxy("A");
        check(background && "B".equals(QuranMediaService.owner), "late Stop affected current session");
        stopSanctuaryProxy("");
        check(!background && QuranMediaService.owner == null, "unqualified Stop must retire owned proxy");
        handleBackNavigation();
        backGeneration++; // Activity paused or switched modes before the reply
        sanctuary.reply("false");
        check(!finished, "stale Back closed phone app");
        tvMode = true;
        handleBackNavigation();
        backGeneration++;
        webView.reply("false");
        check(tvMode, "stale Back left the current Remote");
        KeyEvent key = new KeyEvent();
        check(dispatchKeyEvent(key) && webView.volume == 3, "Volume Up on active Remote");
        key.repeat++;
        check(dispatchKeyEvent(key) && webView.volume == 6, "held key on same TV");
        loadGen.incrementAndGet();
        check(dispatchKeyEvent(key) && webView.volume == 6, "held volume targeted another TV");
        tvMode = false;
        key.action = KeyEvent.ACTION_UP;
        check(dispatchKeyEvent(key), "Remote key release leaked to handset after leaving Remote");
        key.action = KeyEvent.ACTION_DOWN;
        key.repeat = 0;
        check(!dispatchKeyEvent(key), "handset volume outside Remote");
        tvMode = true;
        key.repeat++;
        check(!dispatchKeyEvent(key) && webView.volume == 6, "handset hold transferred to TV");
        key.repeat = 0;
        key.code = KeyEvent.KEYCODE_VOLUME_DOWN;
        check(dispatchKeyEvent(key) && webView.volume == 3, "new Volume Down on replacement TV");
        filePathCallback = this::receive;
        loadGen.incrementAndGet();
        onActivityResult(REQ_FILE, RESULT_OK, new Intent());
        check(deliveries == 1 && selected == 0, "old Studio result must be discarded");
        tvMode = false;
        key.code = KeyEvent.KEYCODE_MEDIA_PAUSE;
        check(!dispatchKeyEvent(key), "handset Pause outside Adhan");
        AdhanPlaybackService.sounding = "Isha";
        check(dispatchKeyEvent(key) && QuranMediaService.pauses == 1, "Pause cancels pending media during Adhan");
        key.action = KeyEvent.ACTION_UP;
        check(dispatchKeyEvent(key) && QuranMediaService.pauses == 1, "Pause release does not restart playback");
        fileForSanctuary = true;
        filePathCallback = this::receive;
        onActivityResult(REQ_FILE, RESULT_OK, new Intent());
        check(deliveries == 2 && selected == 2, "deliver both local files");
        filePathCallback = this::receive;
        onActivityResult(REQ_FILE, RESULT_OK, new Intent() {
            ClipData getClipData() { throw new IllegalStateException(); }
        });
        check(deliveries == 3 && selected == 0, "unavailable provider must cancel once");
        filePathCallback = this::receive;
        finishFilePicker(null);
        onActivityResult(REQ_FILE, RESULT_OK, new Intent());
        check(deliveries == 4 && selected == 0, "no duplicate delivery after Activity destruction");
        WebView cleanup = storageCleanup = new WebView();
        destroyStorageCleanup();
        destroyStorageCleanup();
        check(cleanup.destroyed == 1 && storageCleanup == null, "temporary WebView released once");
    }
}
'''


def renewal_harness():
    source = (PHONE / 'AdhanScheduler.java').read_text(encoding='utf-8')
    limits = next(line for line in source.splitlines() if 'REMIND_BEFORE_MS =' in line)
    return '''
class RenewalChecks extends Checks {
''' + limits + '\n' + member(source, 'static boolean renewalDue(') + r'''
    void run() {
        long day = 86_400_000L, now = 1000 * day;
        check(!renewalDue(now + 30 * day, now, 0), "a phone opened today must not be reminded");
        check(!renewalDue(now + 5 * day, now, 0), "too early to remind");
        check(renewalDue(now + 4 * day, now, 0), "the last days must remind");
        check(!renewalDue(now + 4 * day, now, now - day / 2), "one reminder a day");
        check(renewalDue(now + 3 * day, now, now - day), "remind again the next day");
        check(renewalDue(now, now, now - day), "the last Adhan must remind");
    }
}
'''


def main():
    source = r'''
import java.util.ArrayList;
import java.util.List;
class Checks {
    public void onWindowFocusChanged(boolean focused) {}
    protected void onPause() {}
    public boolean dispatchKeyEvent(Object key) { return false; }
    protected void onActivityResult(int request, int result, Object data) {}
    static int passed, failed;
    static void check(boolean ok, String label) {
        if (ok) passed++;
        else { failed++; System.err.println("FAIL " + label); }
    }
    public static void main(String[] args) {
        new MediaChecks().run();
        new TvChecks().run();
        new PhoneChecks().run();
        new RenewalChecks().run();
        System.out.println(passed + " passed, " + failed + " failed");
        if (failed > 0) throw new AssertionError("Android regression");
    }
}
''' + media_harness() + tv_harness() + phone_harness() + renewal_harness()
    with tempfile.TemporaryDirectory(prefix='itv-android-') as directory:
        java = Path(directory) / 'Checks.java'
        java.write_text(source, encoding='utf-8')
        for args in (['javac', '--release', '11', '-encoding', 'UTF-8', java],
                     ['java', '-ea', '-cp', directory, 'Checks']):
            result = subprocess.run(args, cwd=directory, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                    encoding='utf-8', errors='replace',
                                    creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
            print(result.stdout, end='')
            if result.returncode:
                raise SystemExit(result.returncode)


if __name__ == '__main__':
    main()
