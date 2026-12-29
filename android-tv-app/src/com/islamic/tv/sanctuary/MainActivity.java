package com.islamic.tv.sanctuary;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.JsPromptResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.islamic.tv";
    private static final String START_URL = "https://" + HOST + "/index.html";
    private static final String BOOT_PATH = "/js/android-tv.js";
    private final String bridgeToken = UUID.randomUUID().toString();
    private String bootstrap;
    private OtaUpdater ota;
    private WebView web;
    private long lastBack = -1;
    private int backGeneration;
    private boolean menuDown;
    private final Runnable holdMenu = () -> {
        if (!menuDown) return;
        menuDown = false;
        if (hasWindowFocus()) sendShortcut(404);
    };
    private Toast exitHint;
    private static final int PICK_AUDIO = 101;
    private ValueCallback<Uri[]> pendingAudio;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideSystemBars();

        web = new WebView(this);
        web.setBackgroundColor(0xFF08111F); // Royal Navy, the first-run theme
        web.setHorizontalScrollBarEnabled(false);
        web.setVerticalScrollBarEnabled(false);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setTextZoom(100);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        // TV selections are synthetic key events. Route window.open and _blank
        // through this same client, including when Chromium sees no user gesture.
        settings.setSupportMultipleWindows(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        ota = new OtaUpdater(this);
        bootstrap = readBootstrap();
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                    FileChooserParams params) {
                if (pendingAudio != null || view.getUrl() == null || !local(Uri.parse(view.getUrl()))) {
                    callback.onReceiveValue(null);
                    return true;
                }
                pendingAudio = callback;
                Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("audio/*")
                        .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                try {
                    startActivityForResult(picker, PICK_AUDIO);
                } catch (RuntimeException unavailable) {
                    finishAudioPicker(null);
                    Toast.makeText(MainActivity.this, AppText.get(MainActivity.this, R.string.no_audio_picker), Toast.LENGTH_SHORT).show();
                }
                return true;
            }

            @Override public boolean onJsPrompt(WebView view, String url, String message,
                    String defaultValue, JsPromptResult result) {
                if (!bridgeToken.equals(message)) return false;
                String reply = "";
                if (url != null && local(Uri.parse(url)) && view.getUrl() != null
                        && local(Uri.parse(view.getUrl()))) {
                    if ("checkNow".equals(defaultValue)) ota.checkNow();
                    else if (defaultValue != null && defaultValue.startsWith("language:")) {
                        AppText.saveLanguage(MainActivity.this, defaultValue.substring("language:".length()));
                    }
                    else if ("listInstalledApps".equals(defaultValue)) reply = listInstalledApps();
                    else if (defaultValue != null && defaultValue.startsWith("launchApp:")) {
                        reply = Boolean.toString(launchApp(defaultValue.substring("launchApp:".length())));
                    }
                }
                result.confirm(reply);
                return true;
            }
        });
        web.setWebViewClient(new AssetClient());
        setContentView(web);
        web.requestFocus();
        web.loadUrl(START_URL);
    }

    private void finishAudioPicker(Uri[] files) {
        ValueCallback<Uri[]> callback = pendingAudio;
        pendingAudio = null;
        if (callback != null) callback.onReceiveValue(files);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode != PICK_AUDIO) {
            super.onActivityResult(requestCode, resultCode, data);
            return;
        }
        Uri[] result = null;
        try {
            if (resultCode != RESULT_OK || data == null || pendingAudio == null) return;
            ClipData clip = data.getClipData();
            int count = clip == null ? 1 : clip.getItemCount();
            if (count == 0) return;
            Uri[] files = new Uri[count];
            for (int i = 0; i < count; i++) {
                Uri uri = clip == null ? data.getData() : clip.getItemAt(i).getUri();
                if (uri == null || !"content".equals(uri.getScheme())
                        || ApkFileProvider.URI.getAuthority().equals(uri.getAuthority())) return;
                String type = getContentResolver().getType(uri);
                if (type == null || !type.startsWith("audio/")) return;
                files[i] = uri;
            }
            result = files;
        } catch (RuntimeException invalidResult) {
            // A provider may disappear when the user unplugs a drive.
        } finally {
            finishAudioPicker(result);
        }
    }

    private void hideSystemBars() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) hideSystemBars();
        else {
            cancelMenu();
            cancelPendingBack();
        }
    }

    private static boolean local(Uri uri) {
        return "https".equalsIgnoreCase(uri.getScheme())
                && (HOST.equalsIgnoreCase(uri.getEncodedAuthority())
                    || (HOST + ":443").equalsIgnoreCase(uri.getEncodedAuthority()));
    }

    private static String mime(String path) {
        switch (path.substring(path.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT)) {
            case "html": return "text/html";
            case "css": return "text/css";
            case "js": return "application/javascript";
            case "json": return "application/json";
            case "webmanifest": return "application/manifest+json";
            case "woff2": return "font/woff2";
            case "woff": return "font/woff";
            case "svg": return "image/svg+xml";
            case "png": return "image/png";
            case "webp": return "image/webp";
            case "jpg": case "jpeg": return "image/jpeg";
            case "mp3": return "audio/mpeg";
            default: return "application/octet-stream";
        }
    }

    private static WebResourceResponse response(String type, int status, InputStream data) {
        boolean text = type.startsWith("text/") || type.contains("json")
                || type.endsWith("javascript") || type.endsWith("xml");
        return new WebResourceResponse(type, text ? "UTF-8" : null, status,
                status == 200 ? "OK" : "Not Found",
                Collections.singletonMap("Content-Security-Policy",
                        "script-src 'self' 'unsafe-inline'; frame-src 'none'; object-src 'none'; base-uri 'none'"),
                data);
    }

    // Share the packaged boot flags with onPageStarted. The blocking script in
    // index.html also runs them if WebView evaluated the callback on the old page.
    private String readBootstrap() {
        StringBuilder script = new StringBuilder();
        try (InputStreamReader reader = new InputStreamReader(
                getAssets().open("www" + BOOT_PATH), StandardCharsets.UTF_8)) {
            char[] buffer = new char[1024];
            int n;
            while ((n = reader.read(buffer)) != -1) script.append(buffer, 0, n);
        } catch (IOException missing) {
            throw new IllegalStateException("Missing Android TV bootstrap", missing);
        }
        // A private prompt callback avoids exposing native methods to every
        // frame via addJavascriptInterface, including on Android 5.
        return "(function(){if(window!==top || location.origin!=='https://" + HOST + "')return;\n"
                + script + "\nfunction invoke(command){return window.prompt('" + bridgeToken + "',command);}"
                + "window.AndroidTvOta={checkNow:function(){invoke('checkNow');}};"
                + "window.AndroidTV={listInstalledApps:function(){return JSON.parse(invoke('listInstalledApps')||'[]');},"
                + "launchApp:function(id){return invoke('launchApp:'+id)==='true';}};"
                // Native messages follow the page's language. This script can run twice in one page.
                + "if(window.__nativeLang)return;window.__nativeLang=true;"
                + "document.addEventListener('DOMContentLoaded',function(){var root=document.documentElement,last='';"
                + "function report(){var lang=root.lang.split('-')[0];if(lang!==last)invoke('language:'+(last=lang));}"
                + "report();new MutationObserver(report).observe(root,{attributes:true,attributeFilter:['lang']});});})();";
    }

    private Intent tvLauncher() {
        return new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LEANBACK_LAUNCHER);
    }

    private boolean canLaunch(ActivityInfo info) {
        return info != null && info.exported && !getPackageName().equals(info.packageName)
                && (info.permission == null || checkCallingOrSelfPermission(info.permission)
                        == PackageManager.PERMISSION_GRANTED);
    }

    private String listInstalledApps() {
        JSONArray apps = new JSONArray();
        try {
            PackageManager pm = getPackageManager();
            List<ResolveInfo> results = pm.queryIntentActivities(tvLauncher(), 0);
            Collections.sort(results, new ResolveInfo.DisplayNameComparator(pm));
            Set<String> seen = new HashSet<>();
            for (ResolveInfo item : results) {
                ActivityInfo info = item.activityInfo;
                if (!canLaunch(info) || !seen.add(info.packageName)) continue;
                JSONObject app = new JSONObject();
                app.put("id", info.packageName);
                app.put("title", item.loadLabel(pm).toString());
                apps.put(app);
            }
        } catch (RuntimeException | org.json.JSONException unavailable) {
            // An app may disappear during enumeration. Never return sample data.
        }
        return apps.toString();
    }

    private boolean launchApp(String packageName) {
        if (packageName.isEmpty()) return false;
        try {
            // Resolve again in case an app was removed or disabled after listing.
            Intent intent = tvLauncher().setPackage(packageName);
            for (ResolveInfo item : getPackageManager().queryIntentActivities(intent, 0)) {
                ActivityInfo info = item.activityInfo;
                if (!canLaunch(info) || !packageName.equals(info.packageName)) continue;
                startActivity(intent.setClassName(packageName, info.name)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                return true;
            }
        } catch (ActivityNotFoundException | SecurityException unavailable) {
            return false;
        }
        return false;
    }

    private final class AssetClient extends WebViewClient {
        @Override public void onPageStarted(WebView view, String url, Bitmap favicon) {
            if (url != null && local(Uri.parse(url))) {
                view.evaluateJavascript(bootstrap, null);
            }
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (!HOST.equalsIgnoreCase(uri.getHost())) return null;
            String path = uri.getPath();
            if ("/".equals(path)) path = "/index.html";
            if (local(uri) && "GET".equals(request.getMethod()) && path != null
                    && path.startsWith("/") && !path.contains("..") && !path.contains("//")
                    && path.indexOf('\\') < 0 && path.indexOf('\0') < 0) {
                try {
                    if (BOOT_PATH.equals(path)) {
                        return response(mime(path), 200, new ByteArrayInputStream(
                                bootstrap.getBytes(StandardCharsets.UTF_8)));
                    }
                    return response(mime(path), 200, getAssets().open("www" + path));
                } catch (IOException missing) {
                    // Never forward a missing asset or companion API call to the network.
                }
            }
            return response("text/plain", 404, new ByteArrayInputStream(new byte[0]));
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return request.isForMainFrame() && navigate(request.getUrl());
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            return navigate(Uri.parse(url)); // Android 5 and 6
        }

        private boolean navigate(Uri uri) {
            if (local(uri)) return false;
            String scheme = uri.getScheme();
            if (uri.getHost() != null && ("https".equalsIgnoreCase(scheme)
                    || "http".equalsIgnoreCase(scheme))) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri)
                            .addCategory(Intent.CATEGORY_BROWSABLE));
                } catch (ActivityNotFoundException | SecurityException unavailable) {
                    Toast.makeText(MainActivity.this, AppText.get(MainActivity.this, R.string.no_link_app),
                            Toast.LENGTH_SHORT).show();
                }
            }
            return true;
        }
    }

    private static int tvCode(int androidCode) {
        switch (androidCode) {
            case KeyEvent.KEYCODE_PAGE_UP: return 33;
            case KeyEvent.KEYCODE_PAGE_DOWN: return 34;
            case KeyEvent.KEYCODE_DPAD_UP: return 38;
            case KeyEvent.KEYCODE_DPAD_DOWN: return 40;
            case KeyEvent.KEYCODE_DPAD_LEFT: return 37;
            case KeyEvent.KEYCODE_DPAD_RIGHT: return 39;
            case KeyEvent.KEYCODE_DPAD_CENTER:
            case KeyEvent.KEYCODE_NUMPAD_ENTER:
            case KeyEvent.KEYCODE_ENTER: return 13;
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE: return 179;
            case KeyEvent.KEYCODE_MEDIA_PLAY: return 415;
            case KeyEvent.KEYCODE_MEDIA_PAUSE: return 19;
            case KeyEvent.KEYCODE_MEDIA_STOP: return 413;
            case KeyEvent.KEYCODE_MEDIA_NEXT: return 417;
            case KeyEvent.KEYCODE_MEDIA_PREVIOUS: return 412;
            case KeyEvent.KEYCODE_PROG_RED: return 403;
            case KeyEvent.KEYCODE_INFO:
            case KeyEvent.KEYCODE_PROG_GREEN: return 404;
            case KeyEvent.KEYCODE_PROG_YELLOW: return 405;
            case KeyEvent.KEYCODE_PROG_BLUE: return 406;
            default: return 0;
        }
    }

    @Override
    public void onUserInteraction() {
        ota.onInteraction();
    }

    private void sendShortcut(int code) {
        web.evaluateJavascript("if(window.dispatchTvKey){dispatchTvKey(" + code
                + ",true,false);dispatchTvKey(" + code + ",false,false);}", null);
    }

    private void cancelMenu() {
        if (!menuDown) return;
        menuDown = false;
        web.removeCallbacks(holdMenu);
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int key = event.getKeyCode();
        boolean down = event.getAction() == KeyEvent.ACTION_DOWN;
        // D-pad events consumed here bypass Activity.onUserInteraction().
        if (down) ota.onInteraction();
        if (down && key != KeyEvent.KEYCODE_MENU) cancelMenu();
        if (key == KeyEvent.KEYCODE_BACK || key == KeyEvent.KEYCODE_ESCAPE) {
            if (down && event.getRepeatCount() == 0) onBackPressed();
            return true;
        }
        if (down) cancelPendingBack();
        // Delay the tap until release. Holding Menu must never open Night Dim
        // first, and remotes that don't emit repeated keydowns still work.
        if (key == KeyEvent.KEYCODE_MENU) {
            int timeout = ViewConfiguration.getLongPressTimeout();
            if (down && event.getRepeatCount() == 0) {
                cancelMenu();
                menuDown = true;
                web.postDelayed(holdMenu, timeout);
            } else if (menuDown && event.getAction() == KeyEvent.ACTION_UP) {
                cancelMenu();
                if (!event.isCanceled()) {
                    sendShortcut(event.getEventTime() - event.getDownTime() >= timeout ? 404 : 403);
                }
            }
            return true;
        }
        int code = tvCode(key);
        if (code == 0 || (!down && event.getAction() != KeyEvent.ACTION_UP)) {
            return super.dispatchKeyEvent(event);
        }
        // Keep held shortcuts and media buttons from queuing actions in the WebView.
        if (down && event.getRepeatCount() > 0 && !(code >= 37 && code <= 40) && code != 33 && code != 34) return true;
        web.evaluateJavascript("window.dispatchTvKey && dispatchTvKey(" + code + ","
                + down + "," + (event.getRepeatCount() > 0) + ")", null);
        return true;
    }

    @Override
    public void onBackPressed() {
        long now = SystemClock.elapsedRealtime();
        int generation = backGeneration;
        // Sample Home before Escape. Closing the last overlay or returning
        // from a room should never count as the first press to exit.
        web.evaluateJavascript("(function(){if(!window.dispatchTvKey)return true;"
                + "var home=dispatchTvKey(27,true,false);dispatchTvKey(27,false,false);"
                + "return home;})()", result -> {
            if (generation != backGeneration || isFinishing() || isDestroyed() || !hasWindowFocus()) return;
            if (!"true".equals(result)) {
                clearExitHint();
            } else if (lastBack >= 0 && now >= lastBack && now - lastBack <= 2000) {
                clearExitHint();
                finish();
            } else {
                lastBack = now;
                exitHint = Toast.makeText(this,
                        AppText.get(this, R.string.exit_hint), Toast.LENGTH_SHORT);
                exitHint.show();
            }
        });
    }

    private void cancelPendingBack() {
        // The WebView may answer after focus has returned or a different key
        // was pressed. Two uninterrupted Back presses can still be in flight.
        backGeneration++;
        clearExitHint();
    }

    private void clearExitHint() {
        lastBack = -1;
        if (exitHint != null) {
            exitHint.cancel();
            exitHint = null;
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        ota.onResume();
    }

    @Override
    protected void onPause() {
        cancelMenu();
        ota.onPause();
        cancelPendingBack();
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        finishAudioPicker(null);
        ota.destroy();
        ((ViewGroup) web.getParent()).removeView(web);
        web.destroy();
        super.onDestroy();
    }
}
