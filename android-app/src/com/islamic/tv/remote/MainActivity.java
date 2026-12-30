package com.islamic.tv.remote;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.BroadcastReceiver;
import android.content.IntentFilter;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.Base64;
import android.view.HapticFeedbackConstants;
import android.view.KeyEvent;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.DataInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;

public class MainActivity extends Activity {
    private static final int APP_VERSION_CODE = 60701;
    private static final String APP_VERSION_NAME = "6.7.1";
    private int resolvedVersionCode = APP_VERSION_CODE;
    private String resolvedVersionName = APP_VERSION_NAME;
    private boolean versionResolved = false;

    private void ensureVersionResolved() {
        if (versionResolved) return;
        versionResolved = true;
        try {
            PackageInfo pi = getPackageManager().getPackageInfo(getPackageName(), 0);
            if (pi != null) {
                resolvedVersionCode = (Build.VERSION.SDK_INT >= 28)
                        ? (int) pi.getLongVersionCode()
                        : pi.versionCode;
                if (pi.versionName != null && !pi.versionName.isEmpty()) {
                    resolvedVersionName = pi.versionName;
                }
            }
        } catch (Exception ignored) {}
    }
    private static final int REQ_LOC = 1001;
    private static final int REQ_FILE = 1002;
    private static final int REQ_CAM = 1003;
    private static final int REQ_NOTIFICATIONS = 1004;
    private AlertDialog adhanStop;
    static final String PREFS = "islamic_tv_remote_prefs";
    private static final String KEY_HOST = "tv_url";
    private static final String KEY_HOST_ID = "tv_device_id";

    private FrameLayout rootLayout;
    private WebView webView; // Live Studio and its built-in pairing page only.
    private SanctuaryWebView sanctuary;
    private String sanctuaryProxyId;
    private LinearLayout modes;
    private String pendingTvIntent;
    private long pendingTvIntentAt;
    // v6.4: 1 = the loaded Studio has its own "back to the app" button and takes intents, -1 = an older TV page,
    // 0 = not known yet (loading, pairing or offline screen). The native mode bar stays until it is 1.
    private int studioCaps;
    private TextView homeTab, tvTab;
    private boolean tvMode;
    private boolean studioStarted;
    private boolean sanctuaryLoaded = false;
    private String sanctuaryBg = AppLook.NAVY;
    private int sanctuaryBgColor = NAVY;
    private boolean sanctuaryLight = false;
    private volatile String pairingHtml;
    private PinVault vault;
    private final ConcurrentHashMap<String, String> fleetIds = new ConcurrentHashMap<>();
    private final ExecutorService fleetLookup = Executors.newFixedThreadPool(4);
    private final AtomicInteger fleetGeneration = new AtomicInteger();
    private final BroadcastReceiver mediaEvents = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent event) {
            if (isDestroyed() || !onSanctuaryPage()) return;
            String json;
            if (AdhanAlarmReceiver.ENDED.equals(event.getAction())) {
                try {
                    json = new JSONObject().put("type", "adhan-ended")
                            .put("prayer", event.getStringExtra("prayer"))
                            .put("occurrenceId", event.getStringExtra("occurrenceId"))
                            .put("completed", event.getBooleanExtra("completed", false)).toString();
                } catch (JSONException invalid) { return; }
            } else if (QuranMediaService.EVENT.equals(event.getAction())) {
                json = event.getStringExtra("json");
                if (json != null && sanctuary != null) {
                    try {
                        JSONObject ev = new JSONObject(json);
                        if ("proxy".equals(ev.optString("source"))) {
                            String evType = ev.optString("type");
                            String id = ev.optString("sessionId");
                            if (!id.equals(sanctuaryProxyId) || !QuranMediaService.acceptsProxyEvent(
                                    id, evType, ev.optLong("pauseGen", -1))) return;
                            String reason = ev.optString("reason");
                            if ("remote-stop".equals(evType)) {
                                sanctuaryProxyId = null;
                                setSanctuaryBackgroundAudio(false);
                            } else if ("remote-pause".equals(evType) && !"focus-transient".equals(reason)) {
                                setSanctuaryBackgroundAudio(false);
                            } else if ("remote-play".equals(evType)) {
                                setSanctuaryBackgroundAudio(true);
                            }
                        }
                    } catch (JSONException ignored) {}
                }
            } else return;
            if (json != null) sanctuary.evaluateJavascript(
                    "if(typeof window.__onNativeMediaEvent==='function')window.__onNativeMediaEvent(JSON.parse("
                            + JSONObject.quote(json) + "));", null);
        }
    };
    private WebView storageCleanup;
    private static final int NAVY = 0xff08111f;
    private static final int PARCHMENT_TRACK = 0xffefe6d6;
    private static final int PARCHMENT_INK = 0xff1e1711;
    private static final int PARCHMENT_GOLD = 0xff875b16;
    private static final int PARCHMENT_BORDER = 0x8f875b16;
    private static final int PARCHMENT_ACTIVE_TXT = 0xfffff9ee;
    private ValueCallback<Uri[]> filePathCallback;
    private int filePickerGen;
    private boolean fileForSanctuary;
    private PermissionRequest pendingWebPerm;
    private int pendingWebPermGen;
    private int pendingQrGen = -1;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService pool = Executors.newCachedThreadPool();
    private SharedPreferences prefs;
    private static final String KEY_TVS = "known_tvs";
    private static final String KEY_THEME_BG = "theme_bg";
    private static final String KEY_THEME_LIGHT = "theme_light";
    private static final String LOCAL_PAGE = "https://offline.invalid/";
    private volatile String currentTvBase = "";
    private volatile String expectedLoadUrl = "";
    private LocationListener gpsListener;
    private boolean gpsForSanctuary = false;
    private boolean updating;
    private final Runnable gpsTimeout = () -> {
        if (gpsListener == null) return;
        cancelGps();
        deliverGpsError(text(R.string.gps_timeout));
    };
    private boolean pageLoaded = false;
    private boolean pageFinished = false;
    private boolean mainFrameError = false;
    private volatile boolean selectOrigin;
    private String loadingDeviceId = "";
    private boolean pickerReady;
    private boolean finderAuto;
    private String wakeIp = "";
    private Runnable onReturnToTv;
    private final AtomicInteger loadGen = new AtomicInteger(0);
    private Runnable offlineWatchTask = null;
    private Future<?> wakeTask;
    private boolean resumed;
    private int backGeneration;
    private volatile boolean offlineScreenVisible = false;
    private volatile int offlineScreenGen = 0;

    private void cancelOfflineWatch() {
        if (offlineWatchTask != null) {
            mainHandler.removeCallbacks(offlineWatchTask);
            offlineWatchTask = null;
        }
    }

    private List<String> savedTvBases() {
        List<String> out = new ArrayList<>();
        String primary = prefs.getString(KEY_HOST, "");
        if (isLanTv(Uri.parse(primary))) out.add(primary);
        try {
            JSONArray tvs = new JSONArray(prefs.getString(KEY_TVS, "[]"));
            for (int i = 0; i < tvs.length(); i++) {
                JSONObject tv = tvs.optJSONObject(i);
                if (tv == null) continue;
                String ip = tv.optString("ip", "").trim();
                if (!lanIp(ip)) continue;
                String b = "http://" + ip + ":8085";
                if (!out.contains(b)) out.add(b);
            }
        } catch (org.json.JSONException ignored) {}
        return out;
    }

    private boolean pickerActive(int gen) {
        return resumed && pickerReady && gen == loadGen.get() && pairingPage();
    }

    private void startPicker(int gen) {
        if (!pickerActive(gen) || !wakeIp.isEmpty()) return;
        cancelOfflineWatch();
        String saved = prefs.getString(KEY_HOST, "");
        if (finderAuto && isLanTv(Uri.parse(saved))) startOfflineAutoWatch(gen, saved);
        startFinder(gen, finderAuto);
    }

    // Retry only the selected TV. Other rooms stay available for a tap.
    private void startOfflineAutoWatch(final int gen, final String saved) {
        offlineWatchTask = new Runnable() {
            @Override public void run() {
                if (this != offlineWatchTask || !pickerActive(gen)) return;
                pool.execute(() -> {
                    JSONObject health = checkedHealth(saved, 1500);
                    boolean online = health != null && matchesSavedTv(health);
                    mainHandler.post(() -> {
                        if (this != offlineWatchTask || !pickerActive(gen)) return;
                        mainHandler.postDelayed(this, 2800);
                        if (online) autoConnect(gen, saved, true);
                    });
                });
            }
        };
        mainHandler.postDelayed(offlineWatchTask, 2500);
    }

    private void autoConnect(int gen, String base, boolean resumeSaved) {
        final int finder = finderGen.get();
        webView.evaluateJavascript("!!(window.__canAutoConnect && window.__canAutoConnect())", result -> {
            if (!pickerActive(gen) || finder != finderGen.get() || !finderAuto || !wakeIp.isEmpty()) return;
            if ("true".equals(result)) {
                verifyAndLoadTv(base, base + "/customize", resumeSaved, 3000, text(R.string.tv_silent));
            } else {
                finderAuto = false;
                cancelOfflineWatch();
            }
        });
    }

    private void cancelWake() {
        if (wakeTask != null) wakeTask.cancel(true);
        wakeTask = null;
        wakeIp = "";
    }

    private void wakeAndAutoConnect(final String mac, final String ip) {
        if (!lanIp(ip)) return;
        // Invalidate both in-flight discovery callbacks and the previous card's wake.
        final int gen = loadGen.incrementAndGet();
        cancelOfflineWatch();
        finderGen.incrementAndGet();
        cancelWake();
        wakeIp = ip;
        finderAuto = false;
        final String base = "http://" + ip + ":8085";
        wakeTask = pool.submit(() -> {
            // Send a short 3-packet Wake-on-LAN burst and poll until the TV companion is online
            for (int attempt = 0; attempt < 25; attempt++) {
                if (gen != loadGen.get() || isDestroyed() || isFinishing()) return;
                if (attempt == 0 || attempt == 2 || attempt == 4) {
                    sendWakeOnLanNative(mac, ip, gen);
                }
                JSONObject health = checkedHealth(base, 700);
                if (health != null && (!base.equals(prefs.getString(KEY_HOST, "")) || matchesSavedTv(health))) {
                    String studio = studioUrl(base, base + "/customize", health.optString("deviceId"));
                    mainHandler.post(() -> {
                        if (gen != loadGen.get() || isDestroyed() || isFinishing()) return;
                        wakeIp = "";
                        loadLiveUrl(base, studio, true, health.optString("deviceId"));
                    });
                    return;
                }
                try { Thread.sleep(1200); } catch (InterruptedException e) { return; }
            }
            mainHandler.post(() -> {
                if (!offlineScreenVisible || gen != loadGen.get() || isDestroyed() || isFinishing()) return;
                wakeIp = "";
                offlineScreenGen = gen;
                startPicker(gen);
                webView.evaluateJavascript(
                    "if(window.__onWakeTimeout)window.__onWakeTimeout('" + ip + "');", null);
            });
        });
    }
    private int activeLoadGen = 0;
    private Runnable loadWatchdog = null;
    private Runnable delayedSplash = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        vault = new PinVault(prefs);
        pool.execute(vault::restoreAll);

        sanctuaryBg = AppLook.background(this);
        sanctuaryLight = AppLook.light(this);
        try {
            sanctuaryBgColor = Color.parseColor(sanctuaryBg);
        } catch (IllegalArgumentException invalid) {
            sanctuaryBg = AppLook.NAVY;
            sanctuaryBgColor = NAVY;
        }
        final int initialBg = sanctuaryBgColor;

        Window w = getWindow();
        if (Build.VERSION.SDK_INT >= 30) w.setDecorFitsSystemWindows(false);
        w.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        w.setStatusBarColor(initialBg);
        w.setNavigationBarColor(initialBg);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = w.getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            w.setAttributes(lp);
        }

        final String guard = PhoneAssets.studioGuard(getAssets());
        sanctuary = createSanctuary();
        IntentFilter mediaFilter = new IntentFilter(QuranMediaService.EVENT);
        mediaFilter.addAction(AdhanAlarmReceiver.ENDED);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(mediaEvents, mediaFilter, RECEIVER_NOT_EXPORTED);
        else registerReceiver(mediaEvents, mediaFilter, getPackageName() + ".MEDIA_INTERNAL", mainHandler);
        webView = new WebView(this);
        webView.setBackgroundColor(initialBg);
        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setSaveFormData(false);
        webView.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        ws.setAllowFileAccess(false);
        ws.setAllowContentAccess(false);
        ws.setDatabaseEnabled(true);
        ws.setCacheMode(WebSettings.LOAD_DEFAULT);
        ws.setOffscreenPreRaster(true);
        ws.setUseWideViewPort(true);
        ws.setLoadWithOverviewMode(false);
        ws.setTextZoom(100);
        ws.setBuiltInZoomControls(false);
        ws.setDisplayZoomControls(false);
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);

        webView.addJavascriptInterface(new AndroidBridge(), "AndroidBridge");
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                final int gen = loadGen.get();
                mainHandler.post(() -> {
                    if (request == null) return;
                    String[] res = request.getResources();
                    boolean wantsCam = false;
                    for (String r : res) {
                        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) { wantsCam = true; break; }
                    }
                    if (gen != loadGen.get() || !cameraAllowed(request) || !wantsCam) { request.deny(); return; }
                    if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(new String[]{ PermissionRequest.RESOURCE_VIDEO_CAPTURE });
                    } else {
                        if (pendingWebPerm != null) {
                            pendingWebPerm.deny();
                            pendingWebPerm = null;
                        }
                        pendingWebPerm = request;
                        pendingWebPermGen = gen;
                        requestPermissions(new String[]{ Manifest.permission.CAMERA }, REQ_CAM);
                    }
                });
            }

            @Override
            public void onPermissionRequestCanceled(PermissionRequest request) {
                mainHandler.post(() -> {
                    if (pendingWebPerm == request) pendingWebPerm = null;
                });
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                // Both WebViews share REQ_FILE. Never hand an earlier result
                // to a replacement callback or a different Studio page.
                if (!trustedPage() || filePathCallback != null) return false;
                filePathCallback = callback;
                filePickerGen = loadGen.get();
                fileForSanctuary = false;
                try {
                    Intent i = params.createIntent();
                    startActivityForResult(i, REQ_FILE);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
            }
        });
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !request.isForMainFrame() || !matchesExpectedTvUrl(request.getUrl().toString());
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (request.isForMainFrame()) {
                    String local = pairingHtml;
                    if (LOCAL_PAGE.equals(uri.toString()) && local != null && "GET".equals(request.getMethod())) {
                        return PhoneAssets.pairing(local);
                    }
                    if (!"GET".equals(request.getMethod()) || !matchesExpectedTvUrl(uri.toString())) {
                        return PhoneAssets.missing();
                    }
                    return PhoneAssets.studio("http://" + uri.getEncodedAuthority(), guard, selectOrigin);
                }
                if ("offline.invalid".equals(uri.getHost())) {
                    if ((offlineScreenVisible && (uri.toString().equals(LOCAL_PAGE + "jsQR.js")
                            || uri.toString().equals(LOCAL_PAGE + "pair.js")))
                            || (pairingHtml != null && PhoneAssets.pairingStyle(uri.getEncodedPath()))) {
                        return PhoneAssets.open(getAssets(), uri.getPath());
                    }
                    return PhoneAssets.missing();
                }
                return null;
            }

            @Override
            public void onPageCommitVisible(WebView view, String url) {
                super.onPageCommitVisible(view, url);
                final int gen = activeLoadGen;
                runOnUiThread(() -> {
                    if (gen == 0 || gen != loadGen.get() || gen != activeLoadGen || isDestroyed() || isFinishing()) return;
                    if (!mainFrameError && matchesExpectedTvUrl(url)) {
                        pageLoaded = true;
                    }
                });
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (LOCAL_PAGE.equals(url) && offlineScreenVisible && !pickerReady) {
                    final int pickerGen = offlineScreenGen;
                    view.evaluateJavascript("!!window.__scanned", ready -> {
                        if (pickerGen != loadGen.get() || pickerReady || !"true".equals(ready)) return;
                        pickerReady = true;
                        startPicker(pickerGen);
                    });
                    return;
                }
                final int gen = activeLoadGen;
                runOnUiThread(() -> {
                    if (gen == 0 || gen != loadGen.get() || gen != activeLoadGen || isDestroyed() || isFinishing()) return;
                    if (!mainFrameError && matchesExpectedTvUrl(url)) {
                        pageLoaded = true;
                        pageFinished = true;
                        saveTvBase(currentTvBase);
                        movedTvs.remove(currentTvBase, loadingDeviceId);
                        cancelLoadWatchdog();
                        probeStudio(gen);
                    }
                });
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (request != null && request.isForMainFrame() && request.getUrl() != null) {
                    handleMainFrameFailure(activeLoadGen, request.getUrl().toString(),
                        text(R.string.tv_unreachable));
                }
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
                super.onReceivedHttpError(view, request, errorResponse);
                if (request != null && request.isForMainFrame() && request.getUrl() != null
                    && errorResponse != null && errorResponse.getStatusCode() >= 400) {
                    handleMainFrameFailure(activeLoadGen, request.getUrl().toString(),
                        text(R.string.tv_http_error, String.valueOf(errorResponse.getStatusCode())));
                }
            }
        });

        FrameLayout root = new FrameLayout(this);
        rootLayout = root;
        root.setBackgroundColor(initialBg);
        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        root.addView(column);
        modes = new LinearLayout(this);
        modes.setLayoutDirection(AppLook.rtl(this) ? View.LAYOUT_DIRECTION_RTL : View.LAYOUT_DIRECTION_LTR);
        modes.setPadding(dp(3), dp(3), dp(3), dp(3));
        modes.setBackground(pill(sanctuaryBgColor, 0));
        homeTab = modeTab(text(R.string.app_name), false);
        tvTab = modeTab(text(R.string.tv_remote), true);
        LinearLayout.LayoutParams bar = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        bar.gravity = Gravity.CENTER_HORIZONTAL;
        bar.setMargins(dp(6), dp(3), dp(6), dp(3));
        column.addView(modes, bar);
        FrameLayout pages = new FrameLayout(this);
        column.addView(pages, new LinearLayout.LayoutParams(-1, 0, 1));
        pages.addView(sanctuary);
        pages.addView(webView);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets bars = insets.getInsets(
                    android.view.WindowInsets.Type.systemBars() | android.view.WindowInsets.Type.displayCutout()
                            | android.view.WindowInsets.Type.ime());
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return android.view.WindowInsets.CONSUMED;
            });
        } else {
            root.setFitsSystemWindows(true);
        }
        setContentView(root);
        if (Build.VERSION.SDK_INT >= 33) registerBackCallback();
        cleanLegacyStudioStorage(guard);
        handleStartIntent(getIntent());
    }

    // Scrub saved TV origins even when offline. Never clear Sanctuary's unrelated
    // reading progress or settings. Every subsequent Studio load also runs the guard.
    private void cleanLegacyStudioStorage(String guard) {
        final String done = "studio_storage_clean_v1";
        if (prefs.getBoolean(done, false)) return;
        List<String> bases = savedTvBases();
        WebStorage.getInstance().getOrigins(origins -> {
            if (isFinishing() || isDestroyed()) return;
            // Also include previously visited TVs no longer in the saved list.
            if (origins != null) for (Object key : origins.keySet()) {
                Uri uri = Uri.parse(String.valueOf(key));
                if (!isLanTv(uri)) continue;
                String base = "http://" + uri.getEncodedAuthority();
                if (!bases.contains(base)) bases.add(base);
            }
            if (!bases.isEmpty()) scrubStudioOrigins(bases, guard, done);
            else prefs.edit().putBoolean(done, true).apply();
        });
    }

    private void scrubStudioOrigins(List<String> bases, String guard, String done) {
        storageCleanup = new WebView(this);
        WebSettings settings = storageCleanup.getSettings();
        settings.setBlockNetworkLoads(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setDomStorageEnabled(true);
        settings.setJavaScriptEnabled(true);
        storageCleanup.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView view, String url) {
                if (view != storageCleanup) return;
                if (!bases.isEmpty()) {
                    view.loadDataWithBaseURL(bases.remove(0), guard, "text/html", "UTF-8", null);
                    return;
                }
                prefs.edit().putBoolean(done, true).apply();
                // Keep ownership until destruction actually runs. onDestroy
                // cancels the handler queue if the Activity goes away first.
                mainHandler.post(MainActivity.this::destroyStorageCleanup);
            }
        });
        storageCleanup.loadDataWithBaseURL(bases.remove(0), guard, "text/html", "UTF-8", null);
    }

    private void destroyStorageCleanup() {
        WebView page = storageCleanup;
        storageCleanup = null;
        if (page != null) page.destroy();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleStartIntent(intent);
    }

    private String text(int id, Object... args) { return AppLook.text(this, id, args); }

    private int dp(int value) {
        return Math.round(getResources().getDisplayMetrics().density * value);
    }

    private GradientDrawable pill(int color, int strokeColor) {
        GradientDrawable shape = new GradientDrawable();
        shape.setCornerRadius(dp(28));
        shape.setColor(color);
        if (strokeColor != 0) shape.setStroke(dp(1), strokeColor);
        return shape;
    }

    private TextView modeTab(String text, boolean tv) {
        TextView tab = new TextView(this);
        tab.setText(text);
        tab.setGravity(Gravity.CENTER);
        tab.setTextSize(13);
        tab.setSingleLine();
        tab.setPadding(dp(14), 0, dp(14), 0);
        tab.setMinHeight(dp(48));
        tab.setMinWidth(dp(48));
        tab.setOnClickListener(v -> {
            if (tv) openTvMode();
            else showMode(false);
        });
        modes.addView(tab);
        return tab;
    }

    private void updateModeBar() {
        // v6.4: the phone shell has its own TV chip and TV card. In TV mode the bar stays (pairing, offline and
        // loading screens, older TV pages) until the loaded Studio reports its own back-to-app button.
        boolean studioBack = studioCaps == 1 && pageFinished && trustedPage();
        modes.setVisibility(tvMode && !studioBack ? View.VISIBLE : View.GONE);
        boolean studio = studioLook();
        boolean light = studio ? prefs.getBoolean(KEY_THEME_LIGHT, false) : sanctuaryLight;
        int gold = Color.parseColor(AppLook.gold(this));
        int trackBg;
        if (light) {
            trackBg = PARCHMENT_TRACK;
        } else {
            trackBg = sanctuaryBgColor;
            if (studio) {
                try { trackBg = Color.parseColor(prefs.getString(KEY_THEME_BG, AppLook.NAVY)); }
                catch (Exception ignored) { trackBg = NAVY; }
            }
        }
        modes.setBackground(pill(trackBg, light ? PARCHMENT_BORDER : (gold & 0xffffff) | 0x66000000));
        for (TextView tab : new TextView[]{homeTab, tvTab}) {
            boolean active = tvMode == (tab == tvTab);
            tab.setSelected(active);
            if (light) {
                tab.setTextColor(active ? PARCHMENT_ACTIVE_TXT : PARCHMENT_INK);
                tab.setBackground(pill(active ? PARCHMENT_GOLD : Color.TRANSPARENT, 0));
            } else {
                tab.setTextColor(active ? NAVY : gold);
                tab.setBackground(pill(active ? gold : Color.TRANSPARENT, 0));
            }
        }
    }

    /** The loaded Studio wears the TV's theme. The pairing and connecting pages wear the phone app's own. */
    private boolean studioLook() { return tvMode && pairingHtml == null; }

    private void applyModeColors() {
        boolean studio = studioLook();
        applyThemeColors(studio ? prefs.getString(KEY_THEME_BG, AppLook.NAVY) : sanctuaryBg,
                studio ? prefs.getBoolean(KEY_THEME_LIGHT, false) : sanctuaryLight);
    }

    /** Reads the page's language and theme back, so that Java's own screens and notices follow them. */
    private void rememberAppLook() {
        sanctuary.evaluateJavascript("(function(){var r=document.documentElement;return [r.lang.split('-')[0],"
                + "r.getAttribute('data-theme')||'royal-navy',getComputedStyle(r).getPropertyValue('--gold').trim()].join('|')})()", report -> {
            if (isDestroyed() || isFinishing() || !AppLook.save(this, report)) return;
            updateModeBar();
            if (offlineScreenVisible && wakeIp.isEmpty()) {
                showOfflineDiscoveryScreen(loadGen.incrementAndGet(), "", finderAuto);
            }
        });
    }

    private static String sanitizeLabel(String raw) {
        if (raw == null) return null;
        String clean = raw.trim();
        return (clean.isEmpty() || clean.length() > 40) ? null : clean;
    }

    private static final class SanctuaryWebView extends WebView {
        private boolean backgroundAudioActive = false;
        private int lastWindowVisibility = View.VISIBLE;

        SanctuaryWebView(Context context) {
            super(context);
        }

        void setBackgroundAudioActive(boolean active) {
            if (backgroundAudioActive == active) return;
            backgroundAudioActive = active;
            if (lastWindowVisibility != View.VISIBLE) {
                super.onWindowVisibilityChanged(active ? View.VISIBLE : lastWindowVisibility);
            }
        }

        boolean isBackgroundAudioActive() {
            return backgroundAudioActive;
        }

        @Override
        protected void onWindowVisibilityChanged(int visibility) {
            lastWindowVisibility = visibility;
            super.onWindowVisibilityChanged(backgroundAudioActive ? View.VISIBLE : visibility);
        }
    }

    private void setSanctuaryBackgroundAudio(boolean active) {
        if (sanctuary == null) return;
        sanctuary.setBackgroundAudioActive(active);
        if (tvMode) {
            sanctuary.setVisibility(active ? View.INVISIBLE : View.GONE);
        }
    }

    private void stopSanctuaryProxy(String id) {
        // An older Activity may go away after a replacement has taken over.
        // Even an unqualified Stop belongs to this WebView's last session.
        if (sanctuaryProxyId == null || (id != null && !id.isEmpty() && !id.equals(sanctuaryProxyId))) return;
        QuranMediaService.stopProxy(getApplicationContext(), sanctuaryProxyId);
        sanctuaryProxyId = null;
        setSanctuaryBackgroundAudio(false);
    }

    private SanctuaryWebView createSanctuary() {
        SanctuaryWebView view = new SanctuaryWebView(this);
        view.setBackgroundColor(sanctuaryBgColor);
        WebSettings settings = view.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setUseWideViewPort(false);
        settings.setLoadWithOverviewMode(false);
        settings.setTextZoom(100);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        byte[] secret = new byte[32];
        new java.security.SecureRandom().nextBytes(secret);
        String token = Base64.encodeToString(secret, Base64.NO_WRAP | Base64.URL_SAFE);
        view.addJavascriptInterface(new SanctuaryBridge(token), "SanctuaryNative");
        view.setWebChromeClient(new WebChromeClient() {
            @Override public Bitmap getDefaultVideoPoster() {
                return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
            }

            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> callback,
                    FileChooserParams params) {
                if (tvMode || !onSanctuaryPage() || filePathCallback != null) return false;
                try {
                    Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                            .addCategory(Intent.CATEGORY_OPENABLE).setType("audio/*")
                            .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    filePathCallback = callback;
                    fileForSanctuary = true;
                    startActivityForResult(picker, REQ_FILE);
                    return true;
                } catch (RuntimeException unavailable) {
                    filePathCallback = null;
                    return false;
                }
            }
        });
        view.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (PhoneAssets.local(uri) && "GET".equals(request.getMethod())) {
                    if (request.isForMainFrame()) return "/index.html".equals(uri.getEncodedPath())
                            ? PhoneAssets.index(getAssets(), token) : PhoneAssets.missing();
                    return PhoneAssets.open(getAssets(), uri.getPath());
                }
                if ("com.islamic.tv.remote".equals(uri.getHost())) {
                    return !request.isForMainFrame() && "GET".equals(request.getMethod())
                            ? PhoneAssets.player(getAssets(), uri) : PhoneAssets.missing();
                }
                // Optional catalogs, weather and streaming media use HTTPS. Never
                // fall through to DNS for missing assets or a companion endpoint.
                return !request.isForMainFrame() && "https".equals(uri.getScheme())
                        && !"appassets.androidplatform.net".equals(uri.getHost()) && !lanIp(uri.getHost())
                        ? null : PhoneAssets.missing();
            }

            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!request.isForMainFrame()) {
                    if ((PhoneAssets.PLAYER + "/embed").equals(uri.toString())) return false;
                    String host = uri.getHost();
                    String path = uri.getPath();
                    if ("https".equals(uri.getScheme()) && host != null
                            && ("www.youtube.com".equals(host) || "www.youtube-nocookie.com".equals(host)
                                || "youtube.com".equals(host))
                            && path != null && path.startsWith("/embed/")) {
                        return false;
                    }
                    return true;
                }
                if (request.isForMainFrame() && request.hasGesture() && !PhoneAssets.local(uri)
                        && "https".equals(uri.getScheme()) && !lanIp(uri.getHost())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE)); }
                    catch (RuntimeException unavailable) { /* No external browser installed. */ }
                }
                return true;
            }
        });
        return view;
    }

    private boolean onSanctuaryPage() {
        String url = sanctuary.getUrl();
        return url != null && PhoneAssets.local(Uri.parse(url)) && "/index.html".equals(Uri.parse(url).getPath());
    }

    private final class SanctuaryBridge {
        private final String token;

        SanctuaryBridge(String token) { this.token = token; }

        // Android exposes this interface in every frame. Only the no-store main
        // document receives the capability. Check it before any reads or effects.
        private boolean authorized(String key) {
            return token.equals(key) && !isDestroyed() && !isFinishing();
        }

        @JavascriptInterface public String getAdhanStatus(String key) {
            if (!authorized(key)) return "";
            return AdhanScheduler.status(getApplicationContext());
        }

        @JavascriptInterface public boolean scheduleNativeAdhans(String key, String scheduleJson) {
            if (!authorized(key)) return false;
            return AdhanScheduler.schedule(getApplicationContext(), scheduleJson);
        }

        @JavascriptInterface public boolean isNativeAdhanPlaying(String key) {
            return authorized(key) && AdhanPlaybackService.sounding != null;
        }

        @JavascriptInterface public void stopNativeAdhan(String key) {
            if (!authorized(key)) return;
            stopService(new Intent(MainActivity.this, AdhanPlaybackService.class));
        }

        @JavascriptInterface public boolean canScheduleExactAlarms(String key) {
            if (!authorized(key)) return false;
            return AdhanScheduler.exact(MainActivity.this);
        }

        @JavascriptInterface public void openExactAlarmSettings(String key) {
            if (!authorized(key)) return;
            mainHandler.post(() -> {
                if (Build.VERSION.SDK_INT < 31 || tvMode || isDestroyed() || isFinishing() || !onSanctuaryPage()) return;
                try {
                    startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                            Uri.parse("package:" + getPackageName())));
                } catch (RuntimeException unavailable) {
                    try { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            Uri.parse("package:" + getPackageName()))); }
                    catch (RuntimeException ignored) { /* Settings may be restricted on managed devices. */ }
                }
            });
        }

        @JavascriptInterface public void requestNotificationPermission(String key) {
            if (!authorized(key)) return;
            mainHandler.post(() -> {
                if (Build.VERSION.SDK_INT >= 33 && !tvMode && !isDestroyed() && !isFinishing() && onSanctuaryPage()
                        && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIFICATIONS);
                }
            });
        }

        @JavascriptInterface public void nativeMediaPlay(String key, String url, String title, String subtitle, boolean canSkip, long startMs) {
            if (!authorized(key)) return;
            nativeMediaPlaySession(key, new JSONArray().put(url).toString(), title, subtitle, canSkip, startMs,
                    java.util.UUID.randomUUID().toString(), false);
        }

        @JavascriptInterface public void nativeMediaPlaySession(String key, String urlsJson, String title, String subtitle,
                                                                boolean canSkip, long startMs, String sessionId, boolean canSeek) {
            if (!authorized(key)) return;
            mainHandler.post(() -> {
                if (!isDestroyed() && !isFinishing() && onSanctuaryPage()) {
                    setSanctuaryBackgroundAudio(false);
                    QuranMediaService.play(getApplicationContext(), urlsJson, title, subtitle, canSkip, startMs, sessionId, canSeek);
                }
            });
        }

        private void mediaCommand(String command, long position) {
            mainHandler.post(() -> {
                if (isDestroyed() || !onSanctuaryPage()) return;
                if ("stop".equals(command)) setSanctuaryBackgroundAudio(false);
                QuranMediaService.command(getApplicationContext(), command, position);
            });
        }
        @JavascriptInterface public void nativeMediaPause(String key) {
            if (!authorized(key)) return;
            mediaCommand("pause", 0);
        }
        @JavascriptInterface public void nativeMediaResume(String key) {
            if (!authorized(key)) return;
            mediaCommand("play", 0);
        }
        @JavascriptInterface public void nativeMediaStop(String key) {
            if (!authorized(key)) return;
            mediaCommand("stop", 0);
        }
        @JavascriptInterface public void nativeMediaSeek(String key, long ms) {
            if (!authorized(key)) return;
            mediaCommand("seek", ms);
        }
        @JavascriptInterface public String nativeMediaGetState(String key) {
            if (!authorized(key)) return "";
            return QuranMediaService.getState();
        }

        @JavascriptInterface public void setBackgroundAudioActive(String key, boolean active) {
            if (!authorized(key)) return;
            mainHandler.post(() -> {
                if (!isDestroyed() && !isFinishing() && onSanctuaryPage()) {
                    setSanctuaryBackgroundAudio(active);
                }
            });
        }

        @JavascriptInterface public void nativeMediaUpdateExternal(String key, String stateJson) {
            if (!authorized(key)) return;
            if (stateJson == null || stateJson.length() > 4096) return;
            mainHandler.post(() -> {
                if (isDestroyed() || isFinishing() || !onSanctuaryPage()) return;
                JSONObject obj;
                try {
                    obj = new JSONObject(stateJson);
                } catch (JSONException invalid) {
                    return;
                }
                if (!obj.optBoolean("active")) {
                    stopSanctuaryProxy(obj.optString("sessionId"));
                    return;
                }
                if (QuranMediaService.updateProxy(getApplicationContext(), stateJson)) {
                    sanctuaryProxyId = obj.optString("sessionId");
                    setSanctuaryBackgroundAudio(!obj.optBoolean("userPaused")
                            && (obj.optBoolean("playing") || obj.optBoolean("buffering")));
                }
            });
        }

        @JavascriptInterface public void nativeMediaStopExternal(String key, String sessionId) {
            if (!authorized(key)) return;
            mainHandler.post(() -> {
                if (!isDestroyed()) stopSanctuaryProxy(sessionId);
            });
        }

        @JavascriptInterface public boolean hasPairedTv(String key) {
            if (!authorized(key)) return false;
            return vault.hasSavedPairing(savedTvBases());
        }
        @JavascriptInterface public void openTvMode(String key) {
            if (!authorized(key)) return;
            mainHandler.post(() -> {
                pendingTvIntent = null; // a plain open never carries an older, undelivered intent
                if (!tvMode && !isDestroyed() && !isFinishing() && onSanctuaryPage()) MainActivity.this.openTvMode();
            });
        }

        /** v6.4 phone shell: open the TV Studio for one job ("tab=remote", "tab=settings&theme=royal-navy",
         *  "tab=settings&adhan=on"). The Studio validates the fragment again and asks before any change. */
        @JavascriptInterface public void openTvIntent(String key, String fragment) {
            if (!authorized(key)) return;
            if (fragment == null || !fragment.matches("[a-z0-9=&_-]{1,80}")) return;
            mainHandler.post(() -> {
                if (isDestroyed() || isFinishing() || !onSanctuaryPage()) return;
                pendingTvIntent = fragment;
                pendingTvIntentAt = SystemClock.elapsedRealtime();
                if (!tvMode) MainActivity.this.openTvMode();
                deliverTvIntent();
            });
        }

        /** The system font size, so the phone shell (sized in rem) can follow it while textZoom stays 100. */
        @JavascriptInterface public float fontScale(String key) {
            if (!authorized(key)) return 1f;
            return getResources().getConfiguration().fontScale;
        }

        @JavascriptInterface public void setSanctuaryAppearance(String key, String bgHex, boolean lightBars, String rtlStr, String homeLabel, String tvLabel) {
            if (!authorized(key)) return;
            if (bgHex == null || !bgHex.matches("#[0-9a-fA-F]{6}")) return;
            final String safeHome = sanitizeLabel(homeLabel);
            final String safeTv = sanitizeLabel(tvLabel);
            final boolean rtl = "rtl".equalsIgnoreCase(rtlStr) || "true".equalsIgnoreCase(rtlStr);
            mainHandler.post(() -> {
                if (isDestroyed() || isFinishing() || !onSanctuaryPage()) return;
                int parsedBg;
                try { parsedBg = Color.parseColor(bgHex); } catch (Exception e) { return; }
                sanctuaryBg = bgHex;
                sanctuaryBgColor = parsedBg;
                sanctuaryLight = lightBars;
                AppLook.saveColours(MainActivity.this, bgHex, lightBars);
                modes.setLayoutDirection(rtl ? View.LAYOUT_DIRECTION_RTL : View.LAYOUT_DIRECTION_LTR);
                if (safeHome != null) homeTab.setText(safeHome);
                if (safeTv != null) tvTab.setText(safeTv);
                updateModeBar();
                if (!studioLook()) applyModeColors();
                if (!tvMode) sanctuary.setBackgroundColor(parsedBg);
                rememberAppLook();
            });
        }

        @JavascriptInterface public boolean openExternalUrl(String key, String url) {
            if (!authorized(key)) return false;
            if (url == null || !url.startsWith("https://") || url.length() > 4096) return false;
            Uri uri;
            try { uri = Uri.parse(url); } catch (Exception e) { return false; }
            String host = uri.getHost();
            if (!"https".equals(uri.getScheme()) || host == null || host.isEmpty()) return false;
            if (PhoneAssets.local(uri) || lanIp(host)) return false;
            return mainHandler.post(() -> {
                if (isDestroyed() || isFinishing() || tvMode || !onSanctuaryPage()) return;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE));
                } catch (RuntimeException unavailable) {
                    Toast.makeText(MainActivity.this, text(R.string.no_link_app), Toast.LENGTH_SHORT).show();
                }
            });
        }
        @JavascriptInterface public void requestSanctuaryGps(String key) {
            if (!authorized(key)) return;
            mainHandler.post(() -> {
                if (!tvMode && !isDestroyed() && !isFinishing() && onSanctuaryPage()) {
                    gpsForSanctuary = true;
                    fetchGpsAndSend();
                }
            });
        }
    }

    private void showMode(boolean tv) {
        backGeneration++;
        tvMode = tv;
        if (!tv) {
            pendingTvIntent = null;
            onReturnToTv = null;
            finderGen.incrementAndGet();
            fleetGeneration.incrementAndGet();
            cancelOfflineWatch();
            // Keep a loaded Studio (including unsaved edits). A search, wake or
            // pending navigation must never finish behind the phone app.
            if (studioStarted && (!pageFinished || !wakeIp.isEmpty())) {
                loadGen.incrementAndGet();
                cancelWake();
                cancelDelayedSplash();
                cancelLoadWatchdog();
                if (offlineScreenVisible) webView.evaluateJavascript("if(window.stopCamera)window.stopCamera()", null);
                offlineScreenVisible = pickerReady = studioStarted = false;
                expectedLoadUrl = currentTvBase = "";
                activeLoadGen = 0;
                pageLoaded = pageFinished = false;
                webView.stopLoading();
            }
        }
        updateModeBar();
        cancelGps();
        webView.setVisibility(tv ? View.VISIBLE : View.GONE);
        sanctuary.setVisibility(tv ? (sanctuary.isBackgroundAudioActive() ? View.INVISIBLE : View.GONE) : View.VISIBLE);
        if (!tv) {
            if (!sanctuaryLoaded) {
                sanctuaryLoaded = true;
                sanctuary.post(() -> {
                    if (!isDestroyed() && !isFinishing()) sanctuary.loadUrl(PhoneAssets.START);
                });
            } else {
                sanctuary.post(() -> {
                    if (!isDestroyed() && !isFinishing() && onSanctuaryPage()) {
                        sanctuary.evaluateJavascript(
                                "window.dispatchEvent(new Event('resize'));if(window.syncPhoneMode)window.syncPhoneMode();",
                                null);
                    }
                });
            }
            sanctuary.setBackgroundColor(sanctuaryBgColor);
        }
        applyModeColors();
        (tv ? webView : sanctuary).requestFocus();
    }

    private void openTvMode() {
        showMode(true);
        if (studioStarted) {
            if (pageFinished && studioCaps == 0) probeStudio(activeLoadGen);
            return;
        }
        studioStarted = true;
        refreshFleetPins();
        if (savedTvBases().isEmpty()) {
            showOfflineDiscoveryScreen(loadGen.incrementAndGet(), "", true);
        } else {
            autoDiscoverAndLoad();
        }
    }

    private boolean openTvLink(Uri uri) {
        if (!isLanTv(uri) || !"/customize".equals(uri.getEncodedPath())) return false;
        pendingTvIntent = null;
        showMode(true);
        studioStarted = true;
        String base = "http://" + uri.getHost() + ":8085";
        verifyAndLoadTv(base, uri.toString(), false, 1200, text(R.string.link_not_tv));
        return true;
    }

    private void handleStartIntent(Intent intent) {
        if (intent != null && openTvLink(intent.getData())) return;
        // Always open Sanctuary on cold start so users away from home land on prayer times, not a failed TV search.
        showMode(false);
    }

    static boolean lanIp(String ip) {
        if (ip == null || !ip.matches("(?:[0-9]{1,3}\\.){3}[0-9]{1,3}")) return false;
        String[] parts = ip.split("\\.");
        for (String part : parts) {
            if (Integer.parseInt(part) > 255 || (part.length() > 1 && part.startsWith("0"))) return false;
        }
        int a = Integer.parseInt(parts[0]), b = Integer.parseInt(parts[1]);
        return a == 10 || (a == 172 && b >= 16 && b <= 31) || (a == 192 && b == 168);
    }

    private static boolean isLanTv(Uri uri) {
        return uri != null && "http".equals(uri.getScheme()) && lanIp(uri.getHost())
            && (uri.getHost() + ":8085").equals(uri.getEncodedAuthority());
    }

    private boolean isTvOrigin(Uri uri) {
        return isLanTv(uri) && !currentTvBase.isEmpty() && currentTvBase.equals("http://" + uri.getEncodedAuthority());
    }

    private boolean matchesExpectedTvUrl(String url) {
        if (url == null || url.isEmpty() || currentTvBase.isEmpty()) return false;
        Uri actual = Uri.parse(url);
        if (!isTvOrigin(actual)) return false;
        String exp = expectedLoadUrl;
        if (exp == null || exp.isEmpty()) return false;
        Uri expected = Uri.parse(exp);
        if (!isTvOrigin(expected)) return false;
        String actualPath = actual.getEncodedPath();
        String expectedPath = expected.getEncodedPath();
        return (actualPath == null ? "" : actualPath).equals(expectedPath == null ? "" : expectedPath);
    }

    private void handleMainFrameFailure(final int gen, final String failedUrl, final String offlineMsg) {
        runOnUiThread(() -> {
            if (gen == 0 || gen != loadGen.get() || gen != activeLoadGen || isDestroyed() || isFinishing()) return;
            if (!matchesExpectedTvUrl(failedUrl)) return;
            mainFrameError = true;
            pageLoaded = false;
            pageFinished = false;
            pendingTvIntent = null;
            studioCaps = 0;
            updateModeBar();
            cancelLoadWatchdog();
            showOfflineDiscoveryScreen(gen, offlineMsg, false, Uri.parse(failedUrl).getHost());
        });
    }

    // WebView.getUrl() must run on the UI thread, including for bridge calls.
    private boolean trustedPage() {
        return tvMode && !isDestroyed() && !isFinishing() && webView != null
                && matchesExpectedTvUrl(webView.getUrl());
    }

    private boolean pairingPage() {
        return tvMode && offlineScreenVisible && currentTvBase.isEmpty() && !isDestroyed()
                && !isFinishing() && LOCAL_PAGE.equals(webView.getUrl());
    }

    private boolean cameraAllowed(PermissionRequest request) {
        return (trustedPage() && isTvOrigin(request.getOrigin()))
                || (pairingPage() && "https".equals(request.getOrigin().getScheme())
                    && "offline.invalid".equals(request.getOrigin().getEncodedAuthority()));
    }

    private void whenConnecting(Runnable task) {
        final int gen = loadGen.get();
        final boolean picker = offlineScreenVisible;
        mainHandler.post(() -> {
            // A second tap on the same picker may supersede an in-flight wake.
            if (resumed && (picker ? pairingPage() : gen == loadGen.get() && trustedPage())) task.run();
        });
    }

    // Synchronous bridge reads run on WebView's bridge thread. Check the
    // current page on the UI thread and fail closed if it cannot respond.
    private boolean isTrustedBridgeCaller() {
        if (Looper.myLooper() == mainHandler.getLooper()) return trustedPage();
        FutureTask<Boolean> check = new FutureTask<>(this::trustedPage);
        if (!mainHandler.post(check)) return false;
        try {
            return check.get(1, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } catch (java.util.concurrent.ExecutionException | java.util.concurrent.TimeoutException ignored) {
            check.cancel(false);
        }
        return false;
    }

    /** Asks the loaded Studio whether it is new enough (v6.4 intents and its own back button), then delivers. */
    private void probeStudio(final int gen) {
        studioCaps = 0;
        if (!trustedPage()) { updateModeBar(); return; }
        webView.evaluateJavascript("!!(window.__itvIntent)", value -> {
            if (gen != activeLoadGen || gen != loadGen.get() || isDestroyed() || isFinishing()) return;
            studioCaps = "true".equals(value) ? 1 : -1;
            updateModeBar();
            deliverTvIntent();
        });
    }

    private void deliverTvIntent() {
        final String fragment = pendingTvIntent;
        if (fragment == null || !resumed || !tvMode || !pageFinished || !trustedPage() || studioCaps == 0) return;
        pendingTvIntent = null;
        // A job older than a minute (the TV took too long to answer) is dropped, never applied by surprise.
        if (SystemClock.elapsedRealtime() - pendingTvIntentAt > 60_000L) return;
        if (studioCaps < 0) {
            Toast.makeText(this, text(R.string.tv_too_old), Toast.LENGTH_LONG).show();
            return;
        }
        webView.evaluateJavascript("if(window.__itvIntent)window.__itvIntent('" + fragment + "');", null);
    }

    private void whenTrusted(Runnable task) {
        final int gen = loadGen.get();
        mainHandler.post(() -> { if (gen == loadGen.get() && trustedPage()) task.run(); });
    }

    private void saveTvBase(String base) {
        // Keep the ID from this connection's health response. A parallel fleet refresh
        // can finish later and must not change the identity saved for this page.
        prefs.edit().putString(KEY_HOST, base).putString(KEY_HOST_ID, loadingDeviceId).apply();
        updateModeBar();
        if (!tvMode && onSanctuaryPage()) {
            sanctuary.evaluateJavascript("if(window.syncPhoneMode)window.syncPhoneMode()", null);
        }
    }

    private void cancelLoadWatchdog() {
        if (loadWatchdog != null) {
            mainHandler.removeCallbacks(loadWatchdog);
            loadWatchdog = null;
        }
    }

    private void cancelDelayedSplash() {
        if (delayedSplash != null) {
            mainHandler.removeCallbacks(delayedSplash);
            delayedSplash = null;
        }
    }

    private void applyThemeColors(String bgHex, boolean lightBars) {
        try {
            int color = Color.parseColor(bgHex);
            Window w = getWindow();
            w.setStatusBarColor(color);
            w.setNavigationBarColor(color);
            if (rootLayout != null) rootLayout.setBackgroundColor(color);
            if (webView != null) webView.setBackgroundColor(color);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                android.view.WindowInsetsController ctrl = w.getInsetsController();
                if (ctrl != null) {
                    int flags = android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                        | android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                    ctrl.setSystemBarsAppearance(lightBars ? flags : 0, flags);
                }
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                View dv = w.getDecorView();
                int vis = dv.getSystemUiVisibility();
                int lightFlags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                dv.setSystemUiVisibility(lightBars ? (vis | lightFlags) : (vis & ~lightFlags));
            }
        } catch (Exception ignored) {}
    }

    private void loadLiveUrl(String targetBase, String fullUrl, boolean select, String deviceId) {
        final int gen = loadGen.incrementAndGet();
        finderGen.incrementAndGet();
        cancelOfflineWatch();
        offlineScreenVisible = pickerReady = false;
        currentTvBase = targetBase;
        selectOrigin = select;
        loadingDeviceId = PinVault.validId(deviceId) ? deviceId : "";
        expectedLoadUrl = fullUrl;
        runOnUiThread(() -> {
            if (gen != loadGen.get() || isDestroyed() || isFinishing()) return;
            if (targetBase.isEmpty() || !targetBase.equals(currentTvBase) || !matchesExpectedTvUrl(fullUrl)) return;
            cancelDelayedSplash();
            cancelLoadWatchdog();
            pairingHtml = null;
            activeLoadGen = gen;
            pageLoaded = false;
            pageFinished = false;
            mainFrameError = false;
            studioCaps = 0;
            updateModeBar();
            applyModeColors();
            long timeoutMs = 8000L;
            loadWatchdog = () -> {
                if (gen != loadGen.get() || gen != activeLoadGen || isDestroyed() || isFinishing()) return;
                if (!targetBase.equals(currentTvBase) || !fullUrl.equals(expectedLoadUrl)) return;
                if (pageFinished && !mainFrameError) return;
                cancelLoadWatchdog();
                mainFrameError = true;
                pageLoaded = false;
                pageFinished = false;
                webView.stopLoading();
                pendingTvIntent = null;
                showOfflineDiscoveryScreen(gen, text(R.string.tv_timeout), false, Uri.parse(targetBase).getHost());
            };
            mainHandler.postDelayed(loadWatchdog, timeoutMs);
            webView.loadUrl(fullUrl);
        });
    }

    private void storeKnownTvs(String json) {
        try {
            JSONArray entries = new JSONArray(json);
            JSONArray clean = new JSONArray();
            for (int i = 0; i < entries.length(); i++) {
                JSONObject tv = entries.optJSONObject(i);
                if (tv == null) continue;
                String ip = tv.optString("ip");
                if (!lanIp(ip)) continue;
                String mac = tv.optString("mac").replaceAll("[:-]", "");
                if (!mac.matches("[0-9a-fA-F]{12}") || mac.equals("000000000000")) mac = "";
                String id = tv.optString("id");
                clean.put(new JSONObject().put("ip", ip).put("name", tv.optString("name", ip)).put("mac", mac)
                    .put("id", PinVault.validId(id) ? id : ""));
            }
            SharedPreferences.Editor editor = prefs.edit().putString(KEY_TVS, clean.toString());
            if (clean.length() == 0) {
                editor.remove(KEY_HOST).remove(KEY_HOST_ID);
                currentTvBase = "";
            }
            editor.apply();
            refreshFleetPins();
            if (clean.length() == 0) {
                runOnUiThread(() -> {
                    if (isDestroyed() || isFinishing()) return;
                    updateModeBar();
                    if (onSanctuaryPage()) {
                        sanctuary.evaluateJavascript("if(window.syncPhoneMode)window.syncPhoneMode()", null);
                    }
                });
            }
        } catch (org.json.JSONException ignored) {}
    }

    private String savedTvRows(String primaryIp) {
        StringBuilder buttons = new StringBuilder();
        final Context words = AppLook.words(this);
        Set<String> shown = new LinkedHashSet<>();
        try {
            JSONArray tvs = new JSONArray(prefs.getString(KEY_TVS, "[]"));
            for (int i = 0; i < tvs.length(); i++) {
                JSONObject tv = tvs.optJSONObject(i);
                if (tv == null) continue;
                String ip = tv.optString("ip"), mac = tv.optString("mac");
                if (!lanIp(ip) || !shown.add(ip)) continue;
                if (!mac.matches("[0-9a-fA-F]{12}") || mac.equals("000000000000")) mac = "";
                String row = PairingPage.savedTv(words::getString, tv.optString("name", ip), ip, mac);
                if (primaryIp.equals(ip)) buttons.insert(0, row);
                else buttons.append(row);
            }
        } catch (org.json.JSONException ignored) {}
        if (lanIp(primaryIp) && !shown.contains(primaryIp)) {
            buttons.insert(0, PairingPage.savedTv(words::getString, text(R.string.tv_named, primaryIp), primaryIp, ""));
        }
        return buttons.toString();
    }

    private static String addressField(String address) {
        return "<input id='ip' value='" + PairingPage.esc(address)
                + "' dir='ltr' enterkeyhint='go' autocomplete='off' autocapitalize='off' spellcheck='false' placeholder='192.168.1.100'>";
    }

    private void showOfflineDiscoveryScreen(int gen, String msg) { showOfflineDiscoveryScreen(gen, msg, false); }

    private void showOfflineDiscoveryScreen(int gen, String msg, boolean auto) {
        showOfflineDiscoveryScreen(gen, msg, auto, "");
    }

    private void showOfflineDiscoveryScreen(int gen, String msg, boolean auto, String attemptedIp) {
        if (gen != loadGen.get() || isDestroyed() || isFinishing()) return;
        cancelDelayedSplash();
        cancelLoadWatchdog();
        cancelOfflineWatch();
        cancelWake();
        finderGen.incrementAndGet();
        studioCaps = 0;
        Uri saved = Uri.parse(prefs.getString(KEY_HOST, ""));
        String savedIp = isLanTv(saved) ? saved.getHost() : "";
        final Context words = AppLook.words(this);
        String rows = savedTvRows(savedIp);
        if (lanIp(attemptedIp) && !savedTvBases().contains("http://" + attemptedIp + ":8085")) {
            rows = PairingPage.savedTv(words::getString, text(R.string.tv_named, attemptedIp), attemptedIp, "") + rows;
        }
        String address = lanIp(attemptedIp) ? attemptedIp : savedIp;
        String html = PairingPage.search(words::getString, AppLook.theme(this), msg, rows,
                addressField(address), auto && !savedIp.isEmpty());
        currentTvBase = expectedLoadUrl = "";
        activeLoadGen = 0;
        pageLoaded = pageFinished = pickerReady = false;
        offlineScreenVisible = true;
        offlineScreenGen = gen;
        finderAuto = auto;
        showLocalPage(html);
    }

    private void verifyAndLoadTv(String base, String fullUrl, boolean resumeSaved, int probeTimeoutMs, String failMsg) {
        final int gen = loadGen.incrementAndGet();
        runOnUiThread(() -> {
            if (gen != loadGen.get() || isDestroyed() || isFinishing()) return;
            offlineScreenVisible = pickerReady = false;
            onReturnToTv = null;
            finderGen.incrementAndGet();
            cancelWake();
            cancelOfflineWatch();
            cancelLoadWatchdog();
            cancelDelayedSplash();
            currentTvBase = "";
            expectedLoadUrl = "";
            activeLoadGen = 0;
            pageLoaded = false;
            pageFinished = false;
            mainFrameError = false;
            studioCaps = 0;
            updateModeBar();
            delayedSplash = () -> {
                if (gen != loadGen.get() || pageLoaded || isDestroyed() || isFinishing()) return;
                showLoadingSplash(gen);
            };
            mainHandler.postDelayed(delayedSplash, 250);
        });
        pool.execute(() -> {
            JSONObject health = checkedHealth(base, probeTimeoutMs);
            boolean alive = health != null && (!resumeSaved || matchesSavedTv(health));
            String studio = alive ? studioUrl(base, fullUrl, health.optString("deviceId")) : fullUrl;
            runOnUiThread(() -> {
                if (gen != loadGen.get() || isDestroyed() || isFinishing()) return;
                cancelDelayedSplash();
                if (!resumed) {
                    // Network and address may change while the app is away. Recheck
                    // on return before starting a Studio navigation.
                    onReturnToTv = () -> {
                        if (gen == loadGen.get()) verifyAndLoadTv(base, fullUrl, resumeSaved, probeTimeoutMs, failMsg);
                    };
                } else if (alive) {
                    // A proven move resumes the saved TV but opens a different Studio origin.
                    boolean sameOrigin = resumeSaved && base.equals(prefs.getString(KEY_HOST, ""));
                    loadLiveUrl(base, studio, !sameOrigin, health.optString("deviceId"));
                } else {
                    if (!resumeSaved) pendingTvIntent = null;
                    showOfflineDiscoveryScreen(gen, failMsg, resumeSaved, Uri.parse(base).getHost());
                }
            });
        });
    }

    private void autoDiscoverAndLoad() {
        String saved = prefs.getString(KEY_HOST, "");
        if (isLanTv(Uri.parse(saved))) {
            verifyAndLoadTv(saved, saved + "/customize", true, 1500,
                text(R.string.tv_unreachable));
            return;
        }
        showOfflineDiscoveryScreen(loadGen.incrementAndGet(), "");
    }

    private boolean matchesSavedTv(JSONObject health) {
        return TvTarget.matches(prefs.getString(KEY_HOST_ID, ""), health.optString("deviceId"));
    }

    private void showLoadingSplash(int gen) {
        final Context words = AppLook.words(this);
        String html = PairingPage.connecting(words::getString, AppLook.theme(this));
        runOnUiThread(() -> {
            if (gen != loadGen.get() || isDestroyed() || isFinishing()) return;
            showLocalPage(html);
        });
    }

    private void showLocalPage(String html) {
        pairingHtml = html;
        updateModeBar();
        if (tvMode) applyModeColors();
        webView.loadUrl(LOCAL_PAGE);
    }

    // Older Studio versions persist IPs and MACs but no device IDs. Never guess
    // a credential from an IP. Resolve each saved host again after DHCP changes.
    private void refreshFleetPins() {
        int gen = fleetGeneration.incrementAndGet();
        List<String> bases = savedTvBases();
        fleetIds.keySet().retainAll(bases);
        for (String base : bases) {
            fleetLookup.execute(() -> {
                if (gen != fleetGeneration.get()) return;
                JSONObject health = tvHealth(base, 1600);
                String id = health == null ? "" : health.optString("deviceId");
                if (gen != fleetGeneration.get()) return;
                if (PinVault.validId(id)) fleetIds.put(base, id);
                else fleetIds.remove(base);
            });
        }
    }

    private JSONObject checkedHealth(String base, int timeoutMs) {
        JSONObject health = tvHealth(base, timeoutMs);
        String id = health == null ? "" : health.optString("deviceId");
        if (PinVault.validId(id)) fleetIds.put(base, id);
        else fleetIds.remove(base);
        return health;
    }

    private JSONObject tvHealth(String base, int timeoutMs) { return tvHealth(base, timeoutMs, timeoutMs, null); }

    private JSONObject tvHealth(String base, int connectMs, int readMs, Network net) {
        JSONObject obj = getJson(base + "/api/health", connectMs, readMs, net);
        return obj != null && obj.optBoolean("ok", false) && obj.has("tv") && obj.has("audioBackend") && obj.has("version") ? obj : null;
    }

    /** {@code net}: send it over this network even when a VPN is on; null uses the phone's normal route. */
    private JSONObject getJson(String url, int connectMs, int readMs, Network net) {
        HttpURLConnection conn = null;
        try {
            URL target = new URL(url);
            conn = (HttpURLConnection) (net != null ? net.openConnection(target, java.net.Proxy.NO_PROXY) : target.openConnection());
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(connectMs);
            conn.setReadTimeout(readMs);
            if (conn.getResponseCode() != 200) return null;
            byte[] buf = new byte[4096];
            int total = 0;
            try (InputStream in = conn.getInputStream()) {
                int n;
                while (total < buf.length && (n = in.read(buf, total, buf.length - total)) != -1) {
                    total += n;
                }
            }
            if (total <= 0) return null;
            return new JSONObject(new String(buf, 0, total, StandardCharsets.UTF_8));
        } catch (Exception e) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    /** One Wi-Fi or cable network the phone is on. {@code net} is null when only the interface is known. */
    private static final class Lan {
        final Network net; final byte[] addr; final int prefix;
        Lan(Network net, byte[] addr, int prefix) { this.net = net; this.addr = addr; this.prefix = prefix; }
    }

    // With a VPN on, the "active" network is the VPN, and mobile data can also carry a 10.x address. Ask for the
    // Wi-Fi or cable networks by name, so the search runs on the home network.
    @SuppressWarnings("deprecation")
    private List<Lan> homeNetworks() {
        List<Lan> out = new ArrayList<>();
        try {
            ConnectivityManager cm = (ConnectivityManager) getApplicationContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            for (Network net : cm.getAllNetworks()) {
                NetworkCapabilities caps = cm.getNetworkCapabilities(net);
                LinkProperties lp = cm.getLinkProperties(net);
                if (caps == null || lp == null || caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)
                        || !(caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) || caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET))) continue;
                for (LinkAddress la : lp.getLinkAddresses()) {
                    byte[] a = la.getAddress().getAddress();
                    if (TvScan.privateV4(a)) out.add(new Lan(net, a, la.getPrefixLength()));
                }
            }
        } catch (Exception ignored) {}
        if (!out.isEmpty()) return out;
        // The phone's own hotspot is not a Network. Tunnels and mobile data are never the home network.
        try {
            Enumeration<NetworkInterface> ifaces = NetworkInterface.getNetworkInterfaces();
            while (ifaces != null && ifaces.hasMoreElements()) {
                NetworkInterface nif = ifaces.nextElement();
                if (!nif.isUp() || nif.isLoopback() || nif.isPointToPoint()
                        || nif.getName().matches("(?:tun|ppp|rmnet|ccmni|pdp|clat|v4-|dummy|wg).*")) continue;
                for (InterfaceAddress ia : nif.getInterfaceAddresses()) {
                    byte[] a = ia.getAddress().getAddress();
                    if (TvScan.privateV4(a)) out.add(new Lan(null, a, ia.getNetworkPrefixLength()));
                }
            }
        } catch (Exception ignored) {}
        return out;
    }

    private boolean vpnActive() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getApplicationContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            NetworkCapabilities caps = cm.getNetworkCapabilities(cm.getActiveNetwork());
            return caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN);
        } catch (Exception e) { return false; }
    }

    private String detectLanPrefix() {
        for (Lan lan : homeNetworks()) return (lan.addr[0] & 0xff) + "." + (lan.addr[1] & 0xff) + "." + (lan.addr[2] & 0xff) + ".";
        return null;
    }

    // ── Finding every TV ──────────────────────────────────────────────────────────────────────────────────────
    private final AtomicInteger finderGen = new AtomicInteger();
    /** TVs that proved themselves at a new address: Studio gets the PIN once, because its own storage is per address. */
    private final ConcurrentHashMap<String, String> movedTvs = new ConcurrentHashMap<>();

    /** Tries every address on the home network. {@code onFound} runs on a worker thread, once per TV. */
    private void findTvs(int gen, Consumer<JSONObject> onFound, Runnable done) {
        pool.execute(() -> {
            BooleanSupplier stop = () -> gen != finderGen.get() || isDestroyed() || isFinishing();
            Set<String> seen = ConcurrentHashMap.newKeySet();
            boolean vpn = vpnActive();
            for (Lan lan : homeNetworks()) {
                TvScan.run(TvScan.hosts(lan.addr, lan.prefix), ip -> {
                    String base = "http://" + ip + ":8085";
                    JSONObject health = tvHealth(base, TvScan.CONNECT_MS, TvScan.READ_MS, lan.net);
                    if (health == null || stop.getAsBoolean()) return;
                    String id = health.optString("deviceId");
                    if (!seen.add(PinVault.validId(id) ? id : ip)) return;
                    if (PinVault.validId(id)) fleetIds.put(base, id);
                    try {
                        JSONObject tv = new JSONObject().put("ip", ip).put("id", PinVault.validId(id) ? id : "")
                            .put("name", health.optString("name", "")).put("awake", health.optBoolean("awake", true))
                            .put("paired", recognise(base, ip, id, lan.net))
                            .put("blocked", vpn && tvHealth(base, TvScan.CONNECT_MS, TvScan.READ_MS, null) == null);
                        if (!stop.getAsBoolean()) onFound.accept(tv);
                    } catch (JSONException impossible) { /* plain strings and booleans */ }
                }, stop);
                if (stop.getAsBoolean()) return;
            }
            mainHandler.post(() -> { if (!stop.getAsBoolean()) done.run(); });
        });
    }

    /** True for a TV this phone is paired with, at its old address or, after it proves who it is, at a new one. */
    private boolean recognise(String base, String ip, String id, Network net) {
        if (!PinVault.validId(id)) return false;
        if (!vault.getForHost(base, id).isEmpty()) return true;
        byte[] random = new byte[16];
        new java.security.SecureRandom().nextBytes(random);
        StringBuilder nonce = new StringBuilder();
        for (byte b : random) nonce.append(String.format(Locale.ROOT, "%02x", b & 0xff));
        String expected = vault.expectedProof(id, nonce.toString(), ip);
        if (expected.isEmpty()) return false;
        JSONObject answer = getJson(base + "/api/pair/prove?nonce=" + nonce, TvScan.CONNECT_MS, TvScan.READ_MS, net);
        if (answer == null || !MessageDigest.isEqual(expected.getBytes(StandardCharsets.UTF_8),
                answer.optString("proof").getBytes(StandardCharsets.UTF_8))) return false;
        vault.rebind(base, id);
        movedTvs.put(base, id);
        return true;
    }

    private String studioUrl(String base, String fullUrl, String id) {
        // A paused or superseded verification must not consume the handoff.
        // Retire it only when this device's Studio finishes loading.
        if (!fullUrl.equals(base + "/customize") || !PinVault.validId(id)
                || !id.equals(movedTvs.get(base)) || !id.equals(fleetIds.get(base))) return fullUrl;
        String pin = vault.getForHost(base, id);
        return pin.isEmpty() ? fullUrl : fullUrl + "#pin=" + pin;
    }

    private void startFinder(final int gen, final boolean auto) {
        final int finder = finderGen.incrementAndGet();
        final List<String> reachable = new ArrayList<>();
        final JSONArray ips = new JSONArray();
        final String saved = prefs.getString(KEY_HOST, "");
        final String savedId = prefs.getString(KEY_HOST_ID, "");
        BooleanSupplier here = () -> pickerActive(gen) && finder == finderGen.get();
        findTvs(finder, tv -> mainHandler.post(() -> {
            if (!here.getAsBoolean()) return;
            ips.put(tv.optString("ip"));
            String base = "http://" + tv.optString("ip") + ":8085";
            if (!tv.optBoolean("blocked")) {
                reachable.add(base);
                // A moved TV must still pass the existing pairing proof.
                if (auto && finderAuto && !saved.equals(base) && TvTarget.moved(savedId, tv.optString("id"), tv.optBoolean("paired"))) {
                    autoConnect(gen, base, true);
                }
            }
            webView.evaluateJavascript("window.__tv&&window.__tv(" + tv + ")", null);
        }), () -> {
            if (!here.getAsBoolean()) return;
            webView.evaluateJavascript("window.__scanned&&window.__scanned(" + ips + ")", null);
            boolean single = auto && TvTarget.onlyChoice(saved, ips.length(), reachable.size());
            if (single) autoConnect(gen, reachable.get(0), false);
            // Keep watching for the same moved TV. Never turn a multiple-choice
            // first scan into an automatic selection when a room disappears.
            if (!single && saved.isEmpty()) finderAuto = false;
            mainHandler.postDelayed(() -> {
                if (here.getAsBoolean()) startFinder(gen, finderAuto && !saved.isEmpty());
            }, 6000);
        });
    }

    // Keep a held volume key with the target of its initial press. A TV can
    // change or finish loading between repeats. -1 delegates to the handset.
    private final int[] volumePressGeneration = {-1, -1};

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int code = event.getKeyCode();
        // WebView can turn a dedicated Pause key into Play/Pause. Cancel
        // pending playback directly while the phone's Adhan is sounding.
        if (!tvMode && code == KeyEvent.KEYCODE_MEDIA_PAUSE && AdhanPlaybackService.sounding != null) {
            if (event.getAction() == KeyEvent.ACTION_DOWN && event.getRepeatCount() == 0)
                QuranMediaService.command(getApplicationContext(), "pause", 0);
            return true;
        }
        if (code == KeyEvent.KEYCODE_VOLUME_UP || code == KeyEvent.KEYCODE_VOLUME_DOWN) {
            int key = code == KeyEvent.KEYCODE_VOLUME_UP ? 0 : 1;
            boolean down = event.getAction() == KeyEvent.ACTION_DOWN;
            boolean remote = resumed && tvMode && pageLoaded && trustedPage();
            if (down && event.getRepeatCount() == 0) {
                volumePressGeneration[key] = remote ? loadGen.get() : -1;
            }
            if (volumePressGeneration[key] != -1) {
                if (event.getAction() == KeyEvent.ACTION_UP) volumePressGeneration[key] = -1;
                else if (down && remote && volumePressGeneration[key] == loadGen.get()) {
                    webView.evaluateJavascript(volumeScript(key == 0 ? 3 : -3), null);
                    webView.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
                }
                return true;
            }
        }
        return super.dispatchKeyEvent(event);
    }

    // Keep hardware keys useful with older TVs whose Studio has only a Home slider.
    // Re-read its state after the TV confirms the change, including mute and unknown.
    private String volumeScript(int delta) {
        final Context words = AppLook.words(this);
        return "(()=>{if(!window.__tvVolumeDelta||!window.__tvVolumeDelta(" + delta + "))return;"
                + "const el=id=>document.getElementById(id),r=el('vol-range'),m=el('vol-mute'),room=el('tv-pill-name');"
                + "if(!r||!m||!room)return;"
                + "let hud=el('android-volume');if(!hud){hud=document.createElement('div');hud.id='android-volume';"
                + "hud.setAttribute('role','status');hud.style.cssText='position:fixed;inset:12% auto auto 50%;"
                + "transform:translateX(-50%);z-index:2147483647;pointer-events:none;background:#08111ff5;"
                + "color:#f0dc9c;border:1px solid #d4af3788;border-radius:24px;padding:10px 18px;"
                + "max-width:90vw;width:max-content;box-shadow:0 5px 24px #0005;font:600 16px sans-serif';"
                + "document.body.appendChild(hud)}"
                + "clearInterval(hud.timer);const name=room.textContent.trim();"
                + "const end=Date.now()+1800;function paint(){if(Date.now()>end||room.textContent.trim()!==name"
                + "||(el('volume-hud')&&!el('volume-hud').hidden)){"
                + "clearInterval(hud.timer);hud.remove();return;}"
                + "const value=m.classList.contains('on')?" + PairingPage.js(words.getString(R.string.volume_muted)) + ":r.disabled?"
                + PairingPage.js(words.getString(R.string.volume_unavailable)) + ":" + PairingPage.js(words.getString(R.string.volume) + " ") + "+Math.round(r.value);"
                + "hud.textContent=(name&& !/^[-—]$/.test(name)?name:'TV')+' · '+value;}"
                + "hud.timer=setInterval(paint,120);paint()})()";
    }

    private void registerBackCallback() {
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                    this::handleBackNavigation);
        }
    }

    private void handleBackNavigation() {
        final int generation = backGeneration;
        if (!tvMode) {
            if (onSanctuaryPage()) {
                sanctuary.evaluateJavascript(
                        "(function(){return window.__ISLAMIC_BACK__?Boolean(window.__ISLAMIC_BACK__()):false;})()",
                        val -> {
                            if (generation != backGeneration || isDestroyed() || isFinishing() || tvMode) return;
                            if ("true".equals(val)) return;
                            if (sanctuary.canGoBack()) sanctuary.goBack();
                            else finish();
                        });
                return;
            }
            if (sanctuary.canGoBack()) sanctuary.goBack();
            else finish();
            return;
        }
        final int gen = loadGen.get();
        if (pairingPage()) {
            webView.evaluateJavascript("Boolean(window.__pairBack && window.__pairBack())", val -> {
                if (generation == backGeneration && gen == loadGen.get() && pairingPage() && !"true".equals(val)) showMode(false);
            });
            return;
        }
        if (pageLoaded && trustedPage()) {
            webView.evaluateJavascript("(function(){return window.__tvBack ? window.__tvBack() : (window.__onAndroidBack ? window.__onAndroidBack() : false);})()", val -> {
                if (generation != backGeneration || isDestroyed() || isFinishing()) return;
                if (gen == loadGen.get() && trustedPage() && !"true".equals(val)) showMode(false);
            });
            return;
        }
        showMode(false);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        handleBackNavigation();
    }

    private void cancelGps() {
        mainHandler.removeCallbacks(gpsTimeout);
        LocationListener listener = gpsListener;
        gpsListener = null;
        if (listener == null) return;
        try {
            LocationManager manager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
            if (manager != null) manager.removeUpdates(listener);
        } catch (SecurityException ignored) {}
    }

    private void fetchGpsAndSend() {
        cancelGps();
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED
            && checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION
            }, REQ_LOC);
            return;
        }
        try {
            LocationManager lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
            if (lm == null) { deliverGpsError(text(R.string.gps_missing)); return; }
            Location best = null;
            for (String p : new String[]{LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER}) {
                try {
                    Location l = lm.getLastKnownLocation(p);
                    if (l != null && (best == null || l.getTime() > best.getTime())) best = l;
                } catch (Exception ignored) {}
            }
            if (best != null && (System.currentTimeMillis() - best.getTime()) < 30 * 60 * 1000L) {
                deliverGps(best.getLatitude(), best.getLongitude());
                return;
            }
            boolean netEnabled = false, gpsEnabled = false;
            try { netEnabled = lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER); } catch (Exception ignored) {}
            try { gpsEnabled = lm.isProviderEnabled(LocationManager.GPS_PROVIDER); } catch (Exception ignored) {}
            if (!netEnabled && !gpsEnabled) {
                if (best != null) deliverGps(best.getLatitude(), best.getLongitude());
                else deliverGpsError(text(R.string.gps_off));
                return;
            }
            gpsListener = new LocationListener() {
                @Override public void onLocationChanged(Location loc) {
                    if (this != gpsListener || loc == null) return;
                    cancelGps();
                    deliverGps(loc.getLatitude(), loc.getLongitude());
                }
                @Override public void onStatusChanged(String s, int i, Bundle b) {}
                @Override public void onProviderEnabled(String s) {}
                @Override public void onProviderDisabled(String s) {}
            };
            boolean registered = false;
            if (netEnabled) {
                try {
                    lm.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 0L, 0f, gpsListener, Looper.getMainLooper());
                    registered = true;
                } catch (Exception ignored) {}
            }
            if (gpsEnabled) {
                try {
                    lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 0L, 0f, gpsListener, Looper.getMainLooper());
                    registered = true;
                } catch (Exception ignored) {}
            }
            if (!registered) {
                cancelGps();
                if (best != null) deliverGps(best.getLatitude(), best.getLongitude());
                else deliverGpsError(text(R.string.gps_off));
                return;
            }
            mainHandler.postDelayed(gpsTimeout, 15000);
        } catch (Exception e) {
            cancelGps();
            deliverGpsError(text(R.string.gps_failed));
        }
    }

    private void deliverGps(double lat, double lng) {
        if (!Double.isFinite(lat) || !Double.isFinite(lng)) return;
        if (gpsForSanctuary) {
            mainHandler.post(() -> {
                if (!tvMode && !isDestroyed() && !isFinishing() && onSanctuaryPage()) {
                    sanctuary.evaluateJavascript(
                        "if(window.__onSanctuaryGps)window.__onSanctuaryGps(" + lat + "," + lng + ");", null);
                }
            });
            return;
        }
        whenTrusted(() -> webView.evaluateJavascript(
            "if(window.__onGpsResult)window.__onGpsResult(" + lat + "," + lng + ");"
            + "else if(window.__onAndroidGps)window.__onAndroidGps(" + lat + "," + lng + ");", null));
    }

    private void deliverGpsError(String msg) {
        String safe = (msg == null ? "" : msg).replace("\\", "\\\\").replace("'", "\\'").replace("\n", " ").replace("\r", " ");
        if (gpsForSanctuary) {
            mainHandler.post(() -> {
                if (!tvMode && !isDestroyed() && !isFinishing() && onSanctuaryPage()) {
                    sanctuary.evaluateJavascript(
                        "if(window.__onSanctuaryGpsError)window.__onSanctuaryGpsError('" + safe + "');", null);
                }
            });
            return;
        }
        whenTrusted(() -> webView.evaluateJavascript(
            "if(window.__onGpsError)window.__onGpsError('" + safe + "');"
            + "else if(window.__onAndroidGpsError)window.__onAndroidGpsError('" + safe + "');", null));
    }

    private void finishFilePicker(Uri[] files) {
        ValueCallback<Uri[]> callback = filePathCallback;
        filePathCallback = null;
        if (callback != null) callback.onReceiveValue(files);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQ_FILE || filePathCallback == null) return;
        Uri[] result = null;
        try {
            if (isFinishing() || isDestroyed()) return;
            if (fileForSanctuary ? tvMode || !onSanctuaryPage()
                    : filePickerGen != loadGen.get() || !trustedPage()) return;
            if (resultCode == RESULT_OK && data != null && data.getClipData() != null
                    && data.getClipData().getItemCount() > 0) {
                ClipData clip = data.getClipData();
                List<Uri> uris = new ArrayList<>(clip.getItemCount());
                for (int i = 0; i < clip.getItemCount(); i++) {
                    Uri uri = clip.getItemAt(i).getUri();
                    if (uri != null) uris.add(uri);
                }
                if (!uris.isEmpty()) result = uris.toArray(new Uri[0]);
            } else {
                result = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            }
        } catch (RuntimeException invalidResult) {
            // A document provider may be gone by the time Android returns.
        } finally {
            finishFilePicker(result);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_LOC) {
            boolean validTarget = gpsForSanctuary
                ? (!tvMode && !isDestroyed() && !isFinishing() && onSanctuaryPage())
                : trustedPage();
            if (!validTarget) return;
            if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
                fetchGpsAndSend();
            } else {
                deliverGpsError(text(R.string.gps_denied));
            }
        } else if (requestCode == REQ_NOTIFICATIONS) {
            // The dialog does not hide the page, so ask it to read the new permission and show the next step.
            if (sanctuary != null && !isDestroyed() && !isFinishing() && onSanctuaryPage()) {
                sanctuary.evaluateJavascript("document.dispatchEvent(new Event('visibilitychange'))", null);
            }
        } else if (requestCode == REQ_CAM) {
            boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (pendingWebPerm != null) {
                PermissionRequest req = pendingWebPerm;
                pendingWebPerm = null;
                if (granted && pendingWebPermGen == loadGen.get() && cameraAllowed(req)) {
                    req.grant(new String[]{ PermissionRequest.RESOURCE_VIDEO_CAPTURE });
                }
                else req.deny();
            }
            if (pendingQrGen != -1) {
                int gen = pendingQrGen;
                pendingQrGen = -1;
                if (gen != loadGen.get() || !trustedPage()) return;
                if (granted) {
                    whenTrusted(() -> webView.evaluateJavascript("if(window.__openQrScanner)window.__openQrScanner();", null));
                } else {
                    mainHandler.post(() -> Toast.makeText(this, text(R.string.camera_needed), Toast.LENGTH_LONG).show());
                }
            }
        }
    }

    private void sendWakeOnLanNative(String rawMac, String targetIp, int wakeGen) {
        pool.execute(() -> {
            try {
                String hex = rawMac == null ? "" : rawMac.replaceAll("[^0-9a-fA-F]", "");
                if (hex.length() != 12) return;
                byte[] macBytes = new byte[6];
                for (int i = 0; i < 6; i++) {
                    macBytes[i] = (byte) Integer.parseInt(hex.substring(i * 2, i * 2 + 2), 16);
                }
                byte[] pkt = new byte[6 + 16 * 6];
                for (int i = 0; i < 6; i++) pkt[i] = (byte) 0xff;
                for (int i = 6; i < pkt.length; i += 6) {
                    System.arraycopy(macBytes, 0, pkt, i, 6);
                }
                List<String> targets = new ArrayList<>();
                targets.add("255.255.255.255");
                if (lanIp(targetIp)) {
                    String[] p = targetIp.split("\\.");
                    targets.add(p[0] + "." + p[1] + "." + p[2] + ".255");
                }
                String lan = detectLanPrefix();
                if (lan != null && !targets.contains(lan + "255")) targets.add(lan + "255");
                try (DatagramSocket sock = new DatagramSocket()) {
                    sock.setBroadcast(true);
                    for (Lan home : homeNetworks()) {
                        if (home.net == null) continue;
                        try { home.net.bindSocket(sock); } catch (java.io.IOException vpnOnly) { /* keep the default route */ }
                        break;
                    }
                    int[] ports = new int[]{ 9, 7 };
                    for (int burst = 0; burst < 3; burst++) {
                        if (wakeGen != 0 && wakeGen != loadGen.get()) return;
                        for (String addr : targets) {
                            InetAddress ia = InetAddress.getByName(addr);
                            for (int port : ports) {
                                sock.send(new DatagramPacket(pkt, pkt.length, ia, port));
                            }
                        }
                        if (burst < 2) Thread.sleep(120);
                    }
                }
            } catch (Exception ignored) {}
        });
    }

    private static long versionCodeOf(PackageInfo info) {
        return Build.VERSION.SDK_INT >= 28 ? info.getLongVersionCode() : info.versionCode;
    }

    private static Set<String> signerDigests(PackageInfo info) throws Exception {
        Signature[] signers = Build.VERSION.SDK_INT >= 28
                ? (info.signingInfo == null ? null : info.signingInfo.getApkContentsSigners())
                : info.signatures;
        if (signers == null || signers.length == 0) throw new SecurityException("Missing APK signer");
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        Set<String> hashes = new LinkedHashSet<>();
        for (Signature signer : signers) {
            hashes.add(Base64.encodeToString(digest.digest(signer.toByteArray()), Base64.NO_WRAP));
        }
        return hashes;
    }

    private void verifyOtaApk(File archive) throws Exception {
        PackageManager pm = getPackageManager();
        int flags = Build.VERSION.SDK_INT >= 28
                ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo installed = pm.getPackageInfo(getPackageName(), flags);
        PackageInfo offered = pm.getPackageArchiveInfo(archive.getAbsolutePath(), flags);
        if (offered == null || !getPackageName().equals(offered.packageName))
            throw new SecurityException("Unexpected APK package");
        if (versionCodeOf(offered) <= versionCodeOf(installed))
            throw new SecurityException("APK is not newer");
        if (!signerDigests(installed).equals(signerDigests(offered)))
            throw new SecurityException("APK signer mismatch");
    }

    private void downloadAndInstallOtaApk(String apkUrl) {
        if (updating || currentTvBase.isEmpty() || !apkUrl.equals(currentTvBase + "/api/mobile/apk")) return;
        updating = true;
        pool.execute(() -> {
            File temp = new File(getCacheDir(), "pending-update.apk");
            HttpURLConnection conn = null;
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getPackageManager().canRequestPackageInstalls()) {
                    mainHandler.post(() -> {
                        Toast.makeText(this, text(R.string.update_allow), Toast.LENGTH_LONG).show();
                        Intent perm = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()));
                        startActivity(perm);
                    });
                    return;
                }
                mainHandler.post(() -> Toast.makeText(this, text(R.string.update_loading), Toast.LENGTH_SHORT).show());
                conn = (HttpURLConnection) new URL(apkUrl).openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(25000);
                if (conn.getResponseCode() != 200) throw new Exception("HTTP " + conn.getResponseCode());
                File out = new File(getCacheDir(), "update.apk");
                final int max = 25 * 1024 * 1024;
                long expected = conn.getContentLengthLong();
                if (expected >= max) throw new Exception("APK too large");
                try (DataInputStream in = new DataInputStream(conn.getInputStream());
                     FileOutputStream fos = new FileOutputStream(temp)) {
                    byte[] buf = new byte[16384];
                    in.readFully(buf, 0, 4);
                    if (buf[0] != 'P' || buf[1] != 'K' || buf[2] != 3 || buf[3] != 4)
                        throw new Exception("Invalid APK header");
                    fos.write(buf, 0, 4);
                    int n, size = 4;
                    while ((n = in.read(buf)) != -1) {
                        size += n;
                        if (size >= max) throw new Exception("APK too large");
                        fos.write(buf, 0, n);
                    }
                    if (size <= 50 * 1024 || (expected >= 0 && expected != size))
                        throw new Exception("Invalid APK size");
                }
                verifyOtaApk(temp);
                if (!apkUrl.equals(currentTvBase + "/api/mobile/apk") || !temp.renameTo(out))
                    throw new Exception("Unable to stage update");
                Uri contentUri = Uri.parse("content://" + ApkFileProvider.AUTHORITY + "/update.apk");
                Intent install = new Intent(Intent.ACTION_VIEW);
                install.setDataAndType(contentUri, "application/vnd.android.package-archive");
                install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                whenTrusted(() -> {
                    if (apkUrl.equals(currentTvBase + "/api/mobile/apk")) startActivity(install);
                });
            } catch (Exception e) {
                mainHandler.post(() -> Toast.makeText(this, text(R.string.update_failed, e.getMessage()), Toast.LENGTH_LONG).show());
            } finally {
                if (conn != null) conn.disconnect();
                if (temp.exists()) temp.delete();
                mainHandler.post(() -> updating = false);
            }
        });
    }

    private class AndroidBridge {
        /** Studio "back to the app" button (v6.4). */
        @JavascriptInterface
        public void showPhoneApp() {
            whenTrusted(() -> { if (tvMode && !isDestroyed() && !isFinishing()) showMode(false); });
        }

        @JavascriptInterface
        public int getAppVersionCode() { ensureVersionResolved(); return resolvedVersionCode; }

        @JavascriptInterface
        public String getAppVersionName() { ensureVersionResolved(); return resolvedVersionName; }

        @JavascriptInterface
        public void haptic(String style) {
            whenTrusted(() -> {
                if (webView != null) {
                    int flag = "heavy".equals(style) ? HapticFeedbackConstants.LONG_PRESS : HapticFeedbackConstants.KEYBOARD_TAP;
                    webView.performHapticFeedback(flag);
                }
            });
        }

        @JavascriptInterface
        public void requestGps() {
            whenTrusted(() -> {
                gpsForSanctuary = false;
                fetchGpsAndSend();
            });
        }

        @JavascriptInterface
        public boolean isNative() { return true; }

        @JavascriptInterface
        public void scanQr() {
            whenTrusted(() -> {
                if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    webView.evaluateJavascript("if(window.__openQrScanner)window.__openQrScanner();", null);
                } else {
                    pendingQrGen = loadGen.get();
                    requestPermissions(new String[]{ Manifest.permission.CAMERA }, REQ_CAM);
                }
            });
        }

        @JavascriptInterface
        public boolean wakeOnLan(String mac, String ip) {
            if (mac == null || mac.replaceAll("[^0-9a-fA-F]", "").length() != 12) return false;
            whenTrusted(() -> sendWakeOnLanNative(mac, ip, 0));
            return true;
        }

        @JavascriptInterface
        public boolean wakeAndConnect(String mac, String ip) {
            if (mac == null || mac.replaceAll("[^0-9a-fA-F]", "").length() != 12 || !lanIp(ip)) return false;
            whenConnecting(() -> wakeAndAutoConnect(mac, ip));
            return true;
        }

        @JavascriptInterface
        public void setThemeColors(String bgHex, boolean lightBars) {
            whenTrusted(() -> {
                try {
                    Color.parseColor(bgHex);
                    applyThemeColors(bgHex, lightBars);
                    prefs.edit().putString(KEY_THEME_BG, bgHex).putBoolean(KEY_THEME_LIGHT, lightBars).apply();
                    updateModeBar();
                } catch (Exception ignored) {}
            });
        }

        @JavascriptInterface
        public void installApk(String url) {
            whenTrusted(() -> {
                String target = currentTvBase + "/api/mobile/apk";
                if (target.equals(url) || "/api/mobile/apk".equals(url)) downloadAndInstallOtaApk(target);
            });
        }

        @JavascriptInterface
        public void saveKnownTvs(String json) {
            if (json != null) whenTrusted(() -> storeKnownTvs(json));
        }

        // A page may restore its own pairing. Peer access additionally requires a
        // paired origin and an independently resolved, saved host/device binding.
        private boolean boundDevice(String base, String deviceId) {
            String origin = currentTvBase;
            if (!PinVault.validId(deviceId) || base == null || !isTrustedBridgeCaller()
                    || !origin.equals(currentTvBase) || !deviceId.equalsIgnoreCase(fleetIds.get(base))) return false;
            return origin.equals(base) || (savedTvBases().contains(base) && !vault.getForHost(origin, fleetIds.get(origin)).isEmpty());
        }

        @JavascriptInterface public String getSavedPin(String deviceId) {
            return getSavedPinForHost(currentTvBase, deviceId);
        }

        @JavascriptInterface public String getSavedPinForHost(String base, String deviceId) {
            return boundDevice(base, deviceId) ? vault.getForHost(base, deviceId) : "";
        }

        @JavascriptInterface public void saveDevicePin(String deviceId, String pin) {
            saveDevicePinForHost(currentTvBase, deviceId, pin);
        }

        @JavascriptInterface public void saveDeviceKey(String base, String deviceId, String key) {
            if (boundDevice(base, deviceId)) vault.saveKey(deviceId, key);
        }

        /** The name the TV shows when it asks whether to allow this phone. */
        @JavascriptInterface public String deviceName() {
            String name = null;
            try { name = Settings.Global.getString(getContentResolver(), Settings.Global.DEVICE_NAME); } catch (Exception ignored) {}
            return name == null || name.trim().isEmpty() ? Build.MANUFACTURER + " " + Build.MODEL : name.trim();
        }

        /** Studio's list of TVs: each one found is reported through window.__onTvFound. */
        @JavascriptInterface public void findTvs() {
            whenTrusted(() -> {
                String origin = currentTvBase;
                if (!resumed) return;
                final int finder = finderGen.incrementAndGet();
                MainActivity.this.findTvs(finder, tv -> mainHandler.post(() -> {
                    if (finder == finderGen.get() && resumed && trustedPage() && origin.equals(currentTvBase))
                        webView.evaluateJavascript("window.__onTvFound&&window.__onTvFound(" + tv + ")", null);
                }), () -> {});
            });
        }

        @JavascriptInterface public void saveDevicePinForHost(String base, String deviceId, String pin) {
            if (boundDevice(base, deviceId)) vault.saveForHost(base, deviceId, pin);
        }

        /** Selecting another connection method cancels a pending automatic choice or wake. */
        @JavascriptInterface
        public void chooseManually() {
            mainHandler.post(() -> {
                if (!pairingPage()) return;
                finderAuto = false;
                cancelOfflineWatch();
                if (!wakeIp.isEmpty()) {
                    offlineScreenGen = loadGen.incrementAndGet();
                    cancelWake();
                    startPicker(offlineScreenGen);
                }
            });
        }

        @JavascriptInterface
        public void connectQr(String link) {
            mainHandler.post(() -> {
                if (!resumed || !pairingPage()) return;
                if (link == null || link.length() > 4096 || !openTvLink(Uri.parse(link))) {
                    Toast.makeText(MainActivity.this, text(R.string.bad_qr), Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public void connectIp(String rawIp) {
            whenConnecting(() -> {
                String clean = rawIp == null ? "" : rawIp.trim();
                if (!lanIp(clean)) {
                    Toast.makeText(MainActivity.this, text(R.string.bad_ip), Toast.LENGTH_SHORT).show();
                    return;
                }
                String base = "http://" + clean + ":8085";
                verifyAndLoadTv(base, base + "/customize", false, 3000,
                    text(R.string.ip_not_tv));
            });
        }

        @JavascriptInterface
        public void rescanLan() {
            whenConnecting(() -> showOfflineDiscoveryScreen(loadGen.incrementAndGet(), ""));
        }
    }

    /** Without notifications the Adhan has no Stop button anywhere else. */
    private void offerAdhanStop() {
        closeAdhanStop();
        String title = AdhanPlaybackService.sounding;
        if (title == null || !resumed || isFinishing() || isDestroyed() || AdhanScheduler.notificationsAllowed(this)) return;
        adhanStop = new AlertDialog.Builder(this).setTitle(title)
                .setPositiveButton(text(R.string.stop), (dialog, which) ->
                        stopService(new Intent(this, AdhanPlaybackService.class)))
                .show();
    }

    private void closeAdhanStop() {
        if (adhanStop != null) adhanStop.dismiss();
        adhanStop = null;
    }

    @Override
    protected void onPause() {
        super.onPause();
        backGeneration++;
        resumed = false;
        AdhanPlaybackService.watcher = null;
        closeAdhanStop();
        if (!wakeIp.isEmpty()) {
            offlineScreenGen = loadGen.incrementAndGet();
            String ip = wakeIp;
            cancelWake();
            webView.evaluateJavascript("window.__onWakeCancelled&&window.__onWakeCancelled('" + ip + "')", null);
        }
        finderGen.incrementAndGet();
        cancelOfflineWatch();
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        AdhanPlaybackService.watcher = this::offerAdhanStop;
        offerAdhanStop();
        if (!tvMode) return;
        if (onReturnToTv != null) {
            Runnable retry = onReturnToTv;
            onReturnToTv = null;
            retry.run();
        } else if (offlineScreenVisible) startPicker(offlineScreenGen);
        else if (pageFinished) deliverTvIntent();
    }

    @Override
    protected void onDestroy() {
        stopSanctuaryProxy(null);
        setSanctuaryBackgroundAudio(false);
        unregisterReceiver(mediaEvents);
        offlineScreenVisible = false;
        cancelOfflineWatch();
        loadGen.incrementAndGet();
        cancelGps();
        cancelDelayedSplash();
        cancelLoadWatchdog();
        mainHandler.removeCallbacksAndMessages(null);
        pool.shutdownNow();
        fleetGeneration.incrementAndGet();
        fleetLookup.shutdownNow();
        finishFilePicker(null);
        destroyStorageCleanup();
        for (WebView page : new WebView[]{webView, sanctuary}) {
            ((FrameLayout) page.getParent()).removeView(page);
            page.stopLoading();
            page.destroy();
        }
        super.onDestroy();
    }
}
