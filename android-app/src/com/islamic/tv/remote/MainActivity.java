package com.islamic.tv.remote;

import android.Manifest;
import android.app.Activity;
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

import android.text.TextUtils;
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
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.CompletionService;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorCompletionService;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;

public class MainActivity extends Activity {
    private static final int APP_VERSION_CODE = 60500;
    private static final String APP_VERSION_NAME = "6.5.0";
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
    private static final String PREFS = "islamic_tv_remote_prefs";
    private static final String KEY_HOST = "tv_url";

    private FrameLayout rootLayout;
    private WebView webView; // Live Studio and its built-in pairing page only.
    private SanctuaryWebView sanctuary;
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
    private String sanctuaryBg = "#0a1a20";
    private int sanctuaryBgColor = TEAL;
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
                            if (!QuranMediaService.acceptsProxyEvent(ev.optString("sessionId"),
                                    "remote-stop".equals(evType))) return;
                            String reason = ev.optString("reason");
                            if ("remote-stop".equals(evType)) {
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
    private static final int TEAL = 0xff0a1a20;
    private static final int GOLD = 0xffdfb25f;
    private static final int DARK_BORDER = 0x66dfb25f;
    private static final int PARCHMENT_TRACK = 0xffefe6d6;
    private static final int PARCHMENT_INK = 0xff1e1711;
    private static final int PARCHMENT_GOLD = 0xff875b16;
    private static final int PARCHMENT_BORDER = 0x8f875b16;
    private static final int PARCHMENT_ACTIVE_TXT = 0xfffff9ee;
    private ValueCallback<Uri[]> filePathCallback;
    private PermissionRequest pendingWebPerm;
    private boolean pendingQrOpen = false;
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
        deliverGpsError("انتهت مهلة تحديد الموقع");
    };
    private boolean pageLoaded = false;
    private boolean pageFinished = false;
    private boolean mainFrameError = false;
    private boolean optimisticAttempt = false;
    private final AtomicInteger loadGen = new AtomicInteger(0);
    private Runnable offlineWatchTask = null;
    private Future<?> wakeTask;
    private boolean resumed;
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

    private void startOfflineAutoWatch(final int gen) {
        cancelOfflineWatch();
        offlineScreenVisible = true;
        offlineScreenGen = gen;
        offlineWatchTask = new Runnable() {
            @Override public void run() {
                if (!offlineScreenVisible || gen != loadGen.get() || isDestroyed() || isFinishing()) return;
                final List<String> bases = savedTvBases();
                if (bases.isEmpty()) return;
                pool.execute(() -> {
                    String found = probeParallel(bases, 1200, 1500, Math.min(4, bases.size()), 2500);
                    mainHandler.post(() -> {
                        if (!offlineScreenVisible || gen != loadGen.get() || isDestroyed() || isFinishing()) return;
                        if (found != null) {
                            offlineScreenVisible = false;
                            cancelOfflineWatch();
                            saveTvBase(found);
                            loadLiveUrl(found + "/customize", true);
                        } else if (offlineWatchTask != null) {
                            mainHandler.postDelayed(offlineWatchTask, 2800);
                        }
                    });
                });
            }
        };
        mainHandler.postDelayed(offlineWatchTask, 2500);
    }

    private void wakeAndAutoConnect(final String mac, final String ip) {
        if (!lanIp(ip)) return;
        // Invalidate both in-flight discovery callbacks and the previous card's wake.
        final int gen = loadGen.incrementAndGet();
        cancelOfflineWatch();
        if (wakeTask != null) wakeTask.cancel(true);
        final String base = "http://" + ip + ":8085";
        wakeTask = pool.submit(() -> {
            // Send a short 3-packet Wake-on-LAN burst and poll until the TV companion is online
            for (int attempt = 0; attempt < 25; attempt++) {
                if (gen != loadGen.get() || isDestroyed() || isFinishing()) return;
                if (attempt == 0 || attempt == 2 || attempt == 4) {
                    sendWakeOnLanNative(mac, ip, gen);
                }
                if (isIslamicTv(base, 700)) {
                    mainHandler.post(() -> {
                        if (gen != loadGen.get() || isDestroyed() || isFinishing()) return;
                        offlineScreenVisible = false;
                        cancelOfflineWatch();
                        saveTvBase(base);
                        loadLiveUrl(base + "/customize", false);
                    });
                    return;
                }
                try { Thread.sleep(1200); } catch (InterruptedException e) { return; }
            }
            mainHandler.post(() -> {
                if (!offlineScreenVisible || gen != loadGen.get() || isDestroyed() || isFinishing()) return;
                offlineScreenGen = gen;
                if (resumed) startOfflineAutoWatch(gen);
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
        refreshFleetPins();

        String savedBg = prefs.getString(KEY_THEME_BG, "#060D11");
        int initialBg;
        try {
            initialBg = Color.parseColor(savedBg);
        } catch (Exception e) {
            savedBg = "#060D11";
            initialBg = Color.parseColor(savedBg);
        }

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
                mainHandler.post(() -> {
                    if (request == null) return;
                    String[] res = request.getResources();
                    boolean wantsCam = false;
                    for (String r : res) {
                        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) { wantsCam = true; break; }
                    }
                    if (!cameraAllowed(request) || !wantsCam) { request.deny(); return; }
                    if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(new String[]{ PermissionRequest.RESOURCE_VIDEO_CAPTURE });
                    } else {
                        if (pendingWebPerm != null) {
                            pendingWebPerm.deny();
                            pendingWebPerm = null;
                        }
                        pendingWebPerm = request;
                        requestPermissions(new String[]{ Manifest.permission.CAMERA }, REQ_CAM);
                    }
                });
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (!trustedPage()) return false;
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = callback;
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
                    return PhoneAssets.studio("http://" + uri.getEncodedAuthority(), guard);
                }
                if ("offline.invalid".equals(uri.getHost())) {
                    if (offlineScreenVisible && (uri.toString().equals(LOCAL_PAGE + "jsQR.js")
                            || uri.toString().equals(LOCAL_PAGE + "pair.js"))) {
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
                final int gen = activeLoadGen;
                runOnUiThread(() -> {
                    if (gen == 0 || gen != loadGen.get() || gen != activeLoadGen || isDestroyed() || isFinishing()) return;
                    if (!mainFrameError && matchesExpectedTvUrl(url)) {
                        pageLoaded = true;
                        pageFinished = true;
                        optimisticAttempt = false;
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
                        "تعذّر الاتصال بالتلفاز. تأكد من الاتصال بنفس شبكة الواي فاي.");
                }
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
                super.onReceivedHttpError(view, request, errorResponse);
                if (request != null && request.isForMainFrame() && request.getUrl() != null
                    && errorResponse != null && errorResponse.getStatusCode() >= 400) {
                    handleMainFrameFailure(activeLoadGen, request.getUrl().toString(),
                        "استجاب التلفاز بخطأ HTTP (" + errorResponse.getStatusCode() + "). تأكد من تشغيل خدمة التلفاز.");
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
        modes.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        modes.setPadding(dp(3), dp(3), dp(3), dp(3));
        modes.setBackground(pill(TEAL, DARK_BORDER));
        homeTab = modeTab("الواجهة الإسلامية", false);
        tvTab = modeTab("ريموت التلفاز", true);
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
                storageCleanup = null;
                mainHandler.post(view::destroy);
            }
        });
        storageCleanup.loadDataWithBaseURL(bases.remove(0), guard, "text/html", "UTF-8", null);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleStartIntent(intent);
    }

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
        boolean light = tvMode ? prefs.getBoolean(KEY_THEME_LIGHT, false) : sanctuaryLight;
        int trackBg;
        if (light) {
            trackBg = PARCHMENT_TRACK;
        } else {
            trackBg = sanctuaryBgColor;
            if (tvMode) {
                try { trackBg = Color.parseColor(prefs.getString(KEY_THEME_BG, "#0a1a20")); }
                catch (Exception ignored) { trackBg = TEAL; }
            }
        }
        modes.setBackground(pill(trackBg, light ? PARCHMENT_BORDER : DARK_BORDER));
        for (TextView tab : new TextView[]{homeTab, tvTab}) {
            boolean active = tvMode == (tab == tvTab);
            tab.setSelected(active);
            if (light) {
                tab.setTextColor(active ? PARCHMENT_ACTIVE_TXT : PARCHMENT_INK);
                tab.setBackground(pill(active ? PARCHMENT_GOLD : Color.TRANSPARENT, 0));
            } else {
                tab.setTextColor(active ? TEAL : GOLD);
                tab.setBackground(pill(active ? GOLD : Color.TRANSPARENT, 0));
            }
        }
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

    private SanctuaryWebView createSanctuary() {
        SanctuaryWebView view = new SanctuaryWebView(this);
        view.setBackgroundColor(TEAL);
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
            mainHandler.post(() -> QuranMediaService.command(getApplicationContext(), command, position));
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
            mainHandler.post(() -> {
                setSanctuaryBackgroundAudio(false);
                QuranMediaService.command(getApplicationContext(), "stop", 0);
            });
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
                boolean keepAlive = false;
                try {
                    JSONObject obj = new JSONObject(stateJson);
                    keepAlive = obj.optBoolean("active", false) && !obj.optBoolean("userPaused", false)
                            && (obj.optBoolean("playing", false) || obj.optBoolean("buffering", false));
                } catch (JSONException invalid) {
                    return;
                }
                if (QuranMediaService.updateProxy(getApplicationContext(), stateJson)) {
                    setSanctuaryBackgroundAudio(keepAlive);
                }
            });
        }

        @JavascriptInterface public void nativeMediaStopExternal(String key, String sessionId) {
            if (!authorized(key)) return;
            mainHandler.post(() -> {
                if (!isDestroyed() && QuranMediaService.stopProxy(getApplicationContext(), sessionId)) {
                    setSanctuaryBackgroundAudio(false);
                }
            });
        }

        @JavascriptInterface public boolean hasPairedTv(String key) {
            if (!authorized(key)) return false;
            return !savedTvBases().isEmpty();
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
                modes.setLayoutDirection(rtl ? View.LAYOUT_DIRECTION_RTL : View.LAYOUT_DIRECTION_LTR);
                if (safeHome != null) homeTab.setText(safeHome);
                if (safeTv != null) tvTab.setText(safeTv);
                updateModeBar();
                if (!tvMode) {
                    applyThemeColors(bgHex, lightBars);
                    sanctuary.setBackgroundColor(parsedBg);
                }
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
                    Toast.makeText(MainActivity.this, "No app available to open this link", Toast.LENGTH_SHORT).show();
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
        tvMode = tv;
        if (!tv) pendingTvIntent = null; // leaving TV mode drops a job the TV never received
        updateModeBar();
        cancelGps();
        webView.setVisibility(tv ? View.VISIBLE : View.GONE);
        sanctuary.setVisibility(tv ? (sanctuary.isBackgroundAudioActive() ? View.INVISIBLE : View.GONE) : View.VISIBLE);
        if (!tv) {
            if (offlineScreenVisible) webView.evaluateJavascript("if(window.stopCamera)window.stopCamera()", null);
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
        applyThemeColors(tv ? prefs.getString(KEY_THEME_BG, "#0a1a20") : sanctuaryBg,
                tv ? prefs.getBoolean(KEY_THEME_LIGHT, false) : sanctuaryLight);
        (tv ? webView : sanctuary).requestFocus();
    }

    private void openTvMode() {
        showMode(true);
        if (studioStarted) return;
        studioStarted = true;
        if (savedTvBases().isEmpty()) {
            showOfflineDiscoveryScreen(loadGen.incrementAndGet(), "", true);
        } else {
            autoDiscoverAndLoad();
        }
    }

    private boolean openTvLink(Uri uri) {
        if (!isLanTv(uri) || !"/customize".equals(uri.getEncodedPath())) return false;
        showMode(true);
        studioStarted = true;
        String base = "http://" + uri.getHost() + ":8085";
        verifyAndLoadTv(base, uri.toString(), false, 1200, "هذا العنوان لا يشير إلى تلفاز الواجهة الإسلامية أو أنه غير متصل الآن.");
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
            if (optimisticAttempt) {
                optimisticAttempt = false;
                scanLanAndLoad(currentTvBase);
            } else {
                showOfflineDiscoveryScreen(gen, offlineMsg);
            }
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
        mainHandler.post(() -> { if (pairingPage() || trustedPage()) task.run(); });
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
            if (gen != activeLoadGen || isDestroyed() || isFinishing()) return;
            studioCaps = "true".equals(value) ? 1 : -1;
            updateModeBar();
            deliverTvIntent();
        });
    }

    private void deliverTvIntent() {
        final String fragment = pendingTvIntent;
        if (fragment == null || !tvMode || !pageFinished || !trustedPage() || studioCaps == 0) return;
        pendingTvIntent = null;
        // A job older than a minute (the TV took too long to answer) is dropped, never applied by surprise.
        if (SystemClock.elapsedRealtime() - pendingTvIntentAt > 60_000L) return;
        if (studioCaps < 0) {
            boolean rtl = modes.getLayoutDirection() == View.LAYOUT_DIRECTION_RTL;
            Toast.makeText(this, rtl ? "حدّث تطبيق التلفاز لتطبيق هذا من الهاتف" : "Update the TV app to apply this from the phone",
                    Toast.LENGTH_LONG).show();
            return;
        }
        webView.evaluateJavascript("if(window.__itvIntent)window.__itvIntent('" + fragment + "');", null);
    }

    private void whenTrusted(Runnable task) {
        mainHandler.post(() -> { if (trustedPage()) task.run(); });
    }

    private void saveTvBase(String base) {
        currentTvBase = base;
        prefs.edit().putString(KEY_HOST, base).apply();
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

    private void loadLiveUrl(String fullUrl) {
        loadLiveUrl(fullUrl, false);
    }

    private void loadLiveUrl(String fullUrl, boolean fallbackToScan) {
        final int gen = loadGen.incrementAndGet();
        final String targetBase = currentTvBase;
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
            optimisticAttempt = fallbackToScan;
            long timeoutMs = fallbackToScan ? 5000L : 8000L;
            loadWatchdog = () -> {
                if (gen != loadGen.get() || gen != activeLoadGen || isDestroyed() || isFinishing()) return;
                if (!targetBase.equals(currentTvBase) || !fullUrl.equals(expectedLoadUrl)) return;
                if (pageFinished && !mainFrameError) return;
                cancelLoadWatchdog();
                mainFrameError = true;
                pageLoaded = false;
                pageFinished = false;
                webView.stopLoading();
                if (optimisticAttempt) {
                    optimisticAttempt = false;
                    scanLanAndLoad(targetBase);
                } else {
                    showOfflineDiscoveryScreen(gen, "انتهت مهلة تحميل واجهة التلفاز. تأكد من الاتصال بنفس شبكة الواي فاي.");
                }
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
                editor.remove(KEY_HOST);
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

    private String wakeButtons() {
        StringBuilder buttons = new StringBuilder();
        try {
            JSONArray tvs = new JSONArray(prefs.getString(KEY_TVS, "[]"));
            for (int i = 0; i < tvs.length(); i++) {
                JSONObject tv = tvs.getJSONObject(i);
                String ip = tv.optString("ip"), mac = tv.optString("mac");
                if (!lanIp(ip) || !mac.matches("[0-9a-fA-F]{12}")) continue;
                String safeName = TextUtils.htmlEncode(tv.optString("name", ip));
                buttons.append("<div class='tv-row' data-ip='").append(ip).append("'>")
                    .append("<div class='tv-meta'><b>").append(safeName).append("</b><small dir='ltr'>")
                    .append(ip).append("</small></div>")
                    .append("<button class='wake-btn' onclick=\"wakeTv(this,'").append(mac)
                    .append("','").append(ip).append("')\">تشغيل والاتصال</button></div>");
            }
        } catch (org.json.JSONException ignored) {}
        return buttons.toString();
    }

    private void showOfflineDiscoveryScreen(int gen, String msg) { showOfflineDiscoveryScreen(gen, msg, false); }

    private void showOfflineDiscoveryScreen(int gen, String msg, boolean auto) {
        studioCaps = 0; // pairing / offline screen: the native bar is the way back to the phone app
        updateModeBar();
        String saved = prefs.getString(KEY_HOST, "");
        String savedIp = saved.replace("http://", "").replace("https://", "").replace(":8085", "");
        String wakes = wakeButtons();
        boolean hasSavedTvs = !wakes.isEmpty();
        String manualBlock = "<input id='ip' value='" + TextUtils.htmlEncode(savedIp) + "' placeholder='192.168.1.100'>"
            + "<button onclick=\"AndroidBridge.connectIp(document.getElementById('ip').value)\">اتصال بالتلفاز</button>";
        String manualSection = manualBlock;
        String html = "<!doctype html><html lang='ar' dir='rtl'><head><meta charset='utf-8'>"
            + "<meta name='viewport' content='width=device-width,initial-scale=1'>"
            + "<meta http-equiv='Content-Security-Policy' content=\"default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; media-src blob:; base-uri 'none'\">"
            + "<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#060D11;color:#F5F1E6;font-family:sans-serif;padding:20px;box-sizing:border-box;}"
            + ".card{width:100%;max-width:390px;background:#101E25;border:1px solid rgba(230,195,115,.25);border-radius:24px;padding:24px;text-align:center;box-sizing:border-box;}"
            + "h1{margin:0 0 8px;font-size:22px;color:#E6C373;}p{margin:0 0 14px;font-size:14px;color:rgba(245,241,230,.78);line-height:1.6;}"
            + ".watch{display:inline-flex;align-items:center;gap:8px;padding:6px 14px;border-radius:999px;background:rgba(230,195,115,.1);border:1px solid rgba(230,195,115,.22);font-size:12px;color:#E6C373;margin-bottom:16px;}"
            + ".dot{width:8px;height:8px;border-radius:50%;background:#4CD98B;animation:p 1.6s infinite;}@keyframes p{0%,100%{opacity:1}50%{opacity:.3}}"
            + ".tv-row{display:flex;align-items:center;justify-content:space-between;gap:12px;background:#0A151B;border:1px solid rgba(230,195,115,.22);border-radius:16px;padding:12px 14px;margin-bottom:10px;text-align:right;}"
            + ".tv-meta{min-width:0;display:flex;flex-direction:column;gap:2px;}.tv-meta b{font-size:15px;color:#F5F1E6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}.tv-meta small{font-size:12px;color:rgba(245,241,230,.55);}"
            + ".wake-btn{width:auto;flex:none;padding:10px 16px;border-radius:12px;margin:0;font-size:14px;}"
            + "input{width:100%;box-sizing:border-box;padding:13px;border-radius:14px;border:1px solid rgba(230,195,115,.3);background:#081217;color:#FFF;font-size:16px;text-align:center;direction:ltr;margin-bottom:10px;}"
            + "button{width:100%;padding:13px;border-radius:14px;border:none;background:linear-gradient(180deg,#F5DF9F,#C99A2B);color:#060D11;font-size:15px;font-weight:700;margin-bottom:10px;}"
            + "button:disabled{opacity:.7;}"
            + ".sec{background:#182B34;color:#E6C373;border:1px solid rgba(230,195,115,.25);}"
            + ".found{display:flex;align-items:center;gap:12px;width:100%;background:#0A151B;color:#F5F1E6;border:1px solid rgba(230,195,115,.45);border-radius:16px;padding:14px;margin-bottom:10px;text-align:right;font-weight:400}"
            + ".found svg{width:30px;height:30px;flex:none;stroke:#E6C373;fill:none;stroke-width:1.7}.found span{flex:1;min-width:0}.found b{display:block;font-size:16px}.found small{display:block;font-size:13px;color:rgba(245,241,230,.7)}.found:active{background:#182B34}"
            + ".look{display:flex;align-items:center;justify-content:center;gap:10px;min-height:44px;font-size:14px;color:rgba(245,241,230,.78)}.spin{width:18px;height:18px;border:2px solid rgba(230,195,115,.25);border-top-color:#E6C373;border-radius:50%;animation:s .8s linear infinite}@keyframes s{to{transform:rotate(360deg)}}"
            + ".tips{margin:6px 0 10px;padding:0 18px 0 0;text-align:right;font-size:13.5px;line-height:1.8;color:rgba(245,241,230,.78)}"
            + ".manual{margin-top:8px;text-align:center;}.manual summary{cursor:pointer;font-size:13px;color:rgba(245,241,230,.65);padding:8px 0;list-style:none;}.m-in{margin-top:10px;}"
            + "</style></head><body><div class='card'>"
            + "<h1>اختر التلفاز</h1><p id='st'" + (msg.isEmpty() ? " hidden" : "") + ">" + TextUtils.htmlEncode(msg) + "</p>"
            + "<div id='tvs' aria-live='polite'></div><div class='look' id='look'><span class='spin'></span><span id='lt'>نبحث عن التلفازات على شبكتك…</span></div>"
            + (hasSavedTvs ? "<div class='watch'><span class='dot'></span><span id='wt'>مراقبة تلقائية — سيتصل فوراً عند تشغيل التلفاز</span></div>" : "")
            + wakes
            + "<details class='manual' id='other'><summary>لا ترى تلفازك؟ طرق أخرى</summary><div class='m-in'>"
            + "<ul class='tips'><li>شغّل التلفاز.</li><li>وصّل الهاتف والتلفاز بشبكة الواي فاي نفسها.</li><li>إن كان على هاتفك VPN فأوقفه مؤقتًا.</li></ul>"
            + "<video id='camera' autoplay muted playsinline hidden style='width:100%;aspect-ratio:1;object-fit:cover;border-radius:16px'></video>"
            + "<button id='qr'>مسح رمز QR</button>"
            + "<script defer src='/jsQR.js'></script><script defer src='/pair.js'></script>"
            + manualSection
            + "</div></details></div><script>"
            + "var seen={},box=document.getElementById('tvs');"
            + "window.__tv=function(t){var b=seen[t.ip];if(!b){b=seen[t.ip]=document.createElement('button');b.className='found';b.type='button';"
            + "b.innerHTML=\"<svg viewBox='0 0 24 24' aria-hidden='true'><rect x='2' y='4' width='20' height='13' rx='2'/><path d='M8 21h8M12 17v4'/></svg><span><b></b><small></small></span>\";box.appendChild(b);"
            + "var saved=document.querySelector(\".tv-row[data-ip='\"+t.ip+\"']\");if(saved)saved.hidden=true;}"
            + "b.querySelector('b').textContent=t.name||('تلفاز '+t.ip);"
            + "b.querySelector('small').textContent=t.blocked?'الـ VPN على هاتفك يمنع الوصول إليه. أوقفه ثم أعد المحاولة.':t.paired?'مرتبط بهذا الهاتف':t.awake?'اضغط للاتصال':'في وضع الاستعداد';"
            + "b.onclick=function(){if(t.blocked)return;b.querySelector('small').textContent='جارٍ الاتصال…';AndroidBridge.connectIp(t.ip);};"
            + "document.getElementById('lt').textContent='نبحث عن المزيد…';};"
            + "window.__scanned=function(){var n=Object.keys(seen).length;document.getElementById('lt').textContent=n?'هذه كل التلفازات التي وجدناها':'لم نجد تلفازًا بعد. ما زلنا نبحث…';"
            + "document.querySelector('.spin').hidden=!!n;if(!n)document.getElementById('other').open=true;};"
            + "function wakeTv(btn,mac,ip){document.querySelectorAll('.wake-btn:disabled').forEach(function(b){b.disabled=false;b.textContent='تشغيل والاتصال';});btn.disabled=true;btn.textContent='جارٍ التشغيل…';var w=document.getElementById('wt');if(w)w.textContent='تم إرسال أمر التشغيل — جارٍ الاتصال تلقائياً…';AndroidBridge.wakeAndConnect(mac,ip);}"
            + "window.__onWakeTimeout=function(ip){var row=document.querySelector(\".tv-row[data-ip='\"+ip+\"'] .wake-btn\");if(row){row.disabled=false;row.textContent='إعادة المحاولة';}var w=document.getElementById('wt');if(w)w.textContent='لم يستجب التلفاز بعد — تأكد من تفعيل Mobile TV On';};"
            + "</script></body></html>";
        runOnUiThread(() -> {
            if (gen != loadGen.get() || isDestroyed() || isFinishing()) return;
            cancelDelayedSplash();
            cancelLoadWatchdog();
            currentTvBase = "";
            expectedLoadUrl = "";
            activeLoadGen = 0;
            pageLoaded = false;
            pageFinished = false;
            optimisticAttempt = false;
            offlineScreenVisible = true;
            offlineScreenGen = gen;
            pairingHtml = html;
            webView.loadUrl(LOCAL_PAGE);
            if (resumed) {
                if (!savedTvBases().isEmpty()) startOfflineAutoWatch(gen);
                mainHandler.postDelayed(() -> { if (gen == loadGen.get()) startFinder(gen, auto); }, 350); // page first
            } else finderAuto = auto;
        });
    }

    private void verifyAndLoadTv(String base, String fullUrl, boolean fallbackToScan, int probeTimeoutMs, String failMsg) {
        final int gen = loadGen.incrementAndGet();
        runOnUiThread(() -> {
            if (gen != loadGen.get() || isDestroyed() || isFinishing()) return;
            offlineScreenVisible = false;
            cancelOfflineWatch();
            cancelLoadWatchdog();
            cancelDelayedSplash();
            currentTvBase = "";
            expectedLoadUrl = "";
            activeLoadGen = 0;
            pageLoaded = false;
            pageFinished = false;
            mainFrameError = false;
            optimisticAttempt = false;
            delayedSplash = () -> {
                if (gen != loadGen.get() || pageLoaded || isDestroyed() || isFinishing()) return;
                showLoadingSplash(gen);
            };
            mainHandler.postDelayed(delayedSplash, 250);
        });
        pool.execute(() -> {
            boolean alive = isIslamicTv(base, probeTimeoutMs);
            String studio = alive ? studioUrl(base, fullUrl) : fullUrl;
            runOnUiThread(() -> {
                if (gen != loadGen.get() || isDestroyed() || isFinishing()) return;
                cancelDelayedSplash();
                if (alive) {
                    saveTvBase(base);
                    loadLiveUrl(studio, fallbackToScan);
                } else if (fallbackToScan) {
                    scanLanAndLoad(base);
                } else {
                    showOfflineDiscoveryScreen(gen, failMsg);
                }
            });
        });
    }

    private void autoDiscoverAndLoad() {
        String saved = prefs.getString(KEY_HOST, "");
        if (isLanTv(Uri.parse(saved))) {
            verifyAndLoadTv(saved, saved + "/customize", true, 1500,
                "تعذّر الاتصال بالتلفاز. تأكد من الاتصال بنفس شبكة الواي فاي.");
            return;
        }
        scanLanAndLoad(null);
    }

    private String probeParallel(List<String> bases, int connectTimeoutMs, int healthTimeoutMs, int poolSize, long totalTimeoutMs) {
        if (bases.isEmpty()) return null;
        int threads = Math.min(poolSize, bases.size());
        ExecutorService scanner = Executors.newFixedThreadPool(threads);
        CompletionService<String> ecs = new ExecutorCompletionService<>(scanner);
        try {
            for (String base : bases) {
                ecs.submit(() -> {
                    Uri u = Uri.parse(base);
                    String ip = u.getHost();
                    int port = u.getPort() > 0 ? u.getPort() : 8085;
                    try (Socket s = new Socket()) {
                        s.connect(new InetSocketAddress(ip, port), connectTimeoutMs);
                        return isIslamicTv(base, healthTimeoutMs) ? base : null;
                    } catch (Exception ignored) {
                        return null;
                    }
                });
            }
            long deadline = System.currentTimeMillis() + totalTimeoutMs;
            for (int i = 0; i < bases.size(); i++) {
                long rem = deadline - System.currentTimeMillis();
                if (rem <= 0) break;
                try {
                    Future<String> f = ecs.poll(rem, TimeUnit.MILLISECONDS);
                    if (f == null) break;
                    String r = f.get();
                    if (r != null) return r;
                } catch (Exception ignored) {}
            }
            return null;
        } finally {
            scanner.shutdownNow();
        }
    }

    private void scanLanAndLoad(String skipBase) {
        offlineScreenVisible = false;
        cancelOfflineWatch();
        final int gen = loadGen.incrementAndGet();
        runOnUiThread(() -> {
            if (gen != loadGen.get() || isDestroyed() || isFinishing()) return;
            cancelDelayedSplash();
            cancelLoadWatchdog();
            currentTvBase = "";
            expectedLoadUrl = "";
            activeLoadGen = 0;
            pageLoaded = false;
            pageFinished = false;
            mainFrameError = false;
            optimisticAttempt = false;
            showLoadingSplash(gen);
        });
        pool.execute(() -> {
            Set<String> knownSet = new LinkedHashSet<>();
            String saved = prefs.getString(KEY_HOST, "");
            if (isLanTv(Uri.parse(saved)) && !saved.equals(skipBase)) knownSet.add(saved);
            try {
                JSONArray tvs = new JSONArray(prefs.getString(KEY_TVS, "[]"));
                for (int i = 0; i < tvs.length(); i++) {
                    JSONObject tv = tvs.optJSONObject(i);
                    if (tv == null) continue;
                    String ip = tv.optString("ip");
                    if (!lanIp(ip)) continue;
                    String base = "http://" + ip + ":8085";
                    if (!base.equals(skipBase)) knownSet.add(base);
                }
            } catch (org.json.JSONException ignored) {}

            if (!knownSet.isEmpty()) {
                String hit = probeParallel(new ArrayList<>(knownSet), 1200, 1500, 48, 2000);
                if (gen != loadGen.get()) return;
                if (hit != null) {
                    runOnUiThread(() -> {
                        if (gen != loadGen.get() || isDestroyed() || isFinishing()) return;
                        saveTvBase(hit);
                        loadLiveUrl(hit + "/customize", false);
                    });
                    return;
                }
            }

            // Then the whole home network, on a page that lists every TV as it answers.
            showOfflineDiscoveryScreen(gen, "", true);
        });
    }

    private void showLoadingSplash(int gen) {
        String html = "<!doctype html><html lang='ar' dir='rtl'><head><meta charset='utf-8'>"
            + "<meta name='viewport' content='width=device-width,initial-scale=1'>"
            + "<style>body{margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#060D11;color:#E6C373;font-family:sans-serif;gap:14px;}"
            + ".spin{width:38px;height:38px;border:3px solid rgba(230,195,115,.2);border-top-color:#E6C373;border-radius:50%;animation:s .8s linear infinite;}"
            + "@keyframes s{to{transform:rotate(360deg)}}p{margin:0;font-size:15px;color:rgba(245,241,230,.8);}</style></head>"
            + "<body><div class='spin'></div><p>جارٍ الاتصال بالتلفاز…</p></body></html>";
        runOnUiThread(() -> {
            if (gen != loadGen.get() || isDestroyed() || isFinishing()) return;
            pairingHtml = html;
            webView.loadUrl(LOCAL_PAGE);
        });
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

    private boolean isIslamicTv(String base, int timeoutMs) {
        JSONObject health = tvHealth(base, timeoutMs);
        String id = health == null ? "" : health.optString("deviceId");
        if (PinVault.validId(id)) fleetIds.put(base, id);
        else fleetIds.remove(base);
        return health != null;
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
    private final Set<String> movedTvs = ConcurrentHashMap.newKeySet();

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
        movedTvs.add(base);
        return true;
    }

    private String studioUrl(String base, String fullUrl) {
        String id = fleetIds.get(base);
        if (id == null || !fullUrl.equals(base + "/customize") || !movedTvs.remove(base)) return fullUrl;
        String pin = vault.getForHost(base, id);
        return pin.isEmpty() ? fullUrl : fullUrl + "#pin=" + pin;
    }

    /** Keeps the search page filled while it is open. {@code auto}: open the TV by itself when there is no choice to make. */
    private void startFinder(final int gen, final boolean auto) {
        final int finder = finderGen.incrementAndGet();
        final List<String> found = java.util.Collections.synchronizedList(new ArrayList<>());
        finderAuto = auto;
        BooleanSupplier here = () -> offlineScreenVisible && gen == loadGen.get() && resumed && finder == finderGen.get();
        findTvs(finder, tv -> mainHandler.post(() -> {
            if (!here.getAsBoolean()) return;
            String base = "http://" + tv.optString("ip") + ":8085";
            if (!tv.optBoolean("blocked")) found.add(base);
            if (auto && tv.optBoolean("paired") && !tv.optBoolean("blocked")) { openFoundTv(base); return; }
            webView.evaluateJavascript("window.__tv&&window.__tv(" + tv + ")", null);
        }), () -> {
            if (!here.getAsBoolean()) return;
            if (auto && found.size() == 1) { openFoundTv(found.get(0)); return; }
            webView.evaluateJavascript("window.__scanned&&window.__scanned()", null);
            mainHandler.postDelayed(() -> { if (here.getAsBoolean()) startFinder(gen, false); }, 6000);
        });
    }
    private boolean finderAuto;

    private void openFoundTv(String base) {
        verifyAndLoadTv(base, base + "/customize", false, 3000, "التلفاز لا يرد الآن. تأكد أنه يعمل.");
    }

    // Physical Android Volume Up/Down keys control the active LG TV directly!
    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int code = event.getKeyCode();
        if ((code == KeyEvent.KEYCODE_VOLUME_UP || code == KeyEvent.KEYCODE_VOLUME_DOWN)
                && tvMode && pageLoaded && trustedPage()) {
            if (event.getAction() == KeyEvent.ACTION_DOWN) {
                int delta = (code == KeyEvent.KEYCODE_VOLUME_UP) ? 3 : -3;
                webView.evaluateJavascript(volumeScript(delta), null);
                webView.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
            }
            return true;
        }
        return super.dispatchKeyEvent(event);
    }

    // Keep hardware keys useful with older TVs whose Studio has only a Home slider.
    // Re-read its state after the TV confirms the change, including mute and unknown.
    private static String volumeScript(int delta) {
        return "(()=>{if(!window.__tvVolumeDelta||!window.__tvVolumeDelta(" + delta + "))return;"
                + "const el=id=>document.getElementById(id),r=el('vol-range'),m=el('vol-mute'),room=el('tv-pill-name');"
                + "if(!r||!m||!room)return;"
                + "let hud=el('android-volume');if(!hud){hud=document.createElement('div');hud.id='android-volume';"
                + "hud.setAttribute('role','status');hud.style.cssText='position:fixed;inset:12% auto auto 50%;"
                + "transform:translateX(-50%);z-index:2147483647;pointer-events:none;background:#0a1a20f5;"
                + "color:#ffe0a3;border:1px solid #dfb25f88;border-radius:24px;padding:10px 18px;"
                + "max-width:90vw;width:max-content;box-shadow:0 5px 24px #0005;font:600 16px sans-serif';"
                + "document.body.appendChild(hud)}"
                + "clearInterval(hud.timer);const name=room.textContent.trim(),ar=document.documentElement.dir!=='ltr';"
                + "const end=Date.now()+1800;function paint(){if(Date.now()>end||room.textContent.trim()!==name"
                + "||(el('volume-hud')&&!el('volume-hud').hidden)){"
                + "clearInterval(hud.timer);hud.remove();return;}"
                + "const value=m.classList.contains('on')?(ar?'مكتوم':'Muted'):r.disabled?"
                + "(ar?'الصوت غير متاح':'Volume unavailable'):(ar?'الصوت ':'Volume ')+Math.round(r.value);"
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
        if (!tvMode) {
            if (onSanctuaryPage()) {
                sanctuary.evaluateJavascript(
                        "(function(){return window.__ISLAMIC_BACK__?Boolean(window.__ISLAMIC_BACK__()):false;})()",
                        val -> {
                            if (isDestroyed() || isFinishing() || tvMode) return;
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
        if (pairingPage()) {
            webView.evaluateJavascript("Boolean(window.__pairBack && window.__pairBack())", val -> {
                if (pairingPage() && !"true".equals(val)) showMode(false);
            });
            return;
        }
        if (pageLoaded && trustedPage()) {
            webView.evaluateJavascript("(function(){return window.__tvBack ? window.__tvBack() : (window.__onAndroidBack ? window.__onAndroidBack() : false);})()", val -> {
                if (isDestroyed() || isFinishing()) return;
                if (tvMode && !"true".equals(val)) showMode(false);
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
            if (lm == null) { deliverGpsError("GPS غير متاح"); return; }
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
                else deliverGpsError("يرجى تفعيل خدمة الموقع (GPS) على الهاتف");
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
                else deliverGpsError("يرجى تفعيل خدمة الموقع (GPS) على الهاتف");
                return;
            }
            mainHandler.postDelayed(gpsTimeout, 15000);
        } catch (Exception e) {
            cancelGps();
            deliverGpsError("تعذر قراءة موقع الهاتف");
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

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE && filePathCallback != null) {
            Uri[] result = null;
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
            filePathCallback.onReceiveValue(result);
            filePathCallback = null;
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
                deliverGpsError("تم رفض إذن الموقع");
            }
        } else if (requestCode == REQ_CAM) {
            boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (pendingWebPerm != null) {
                PermissionRequest req = pendingWebPerm;
                pendingWebPerm = null;
                if (granted && cameraAllowed(req)) req.grant(new String[]{ PermissionRequest.RESOURCE_VIDEO_CAPTURE });
                else req.deny();
            }
            if (pendingQrOpen) {
                pendingQrOpen = false;
                if (granted) {
                    whenTrusted(() -> webView.evaluateJavascript("if(window.__openQrScanner)window.__openQrScanner();", null));
                } else {
                    mainHandler.post(() -> Toast.makeText(this, "يرجى السماح بإذن الكاميرا لمسح رمز QR", Toast.LENGTH_LONG).show());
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
                        Toast.makeText(this, "فعّل السماح بتثبيت التحديثات ثم اضغط تحديث مجددًا", Toast.LENGTH_LONG).show();
                        Intent perm = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()));
                        startActivity(perm);
                    });
                    return;
                }
                mainHandler.post(() -> Toast.makeText(this, "جارٍ تحميل التحديث…", Toast.LENGTH_SHORT).show());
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
                mainHandler.post(() -> Toast.makeText(this, "تعذر تحميل التحديث: " + e.getMessage(), Toast.LENGTH_LONG).show());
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
                    pendingQrOpen = true;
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
                MainActivity.this.findTvs(finderGen.incrementAndGet(), tv -> mainHandler.post(() -> {
                    if (trustedPage() && origin.equals(currentTvBase))
                        webView.evaluateJavascript("window.__onTvFound&&window.__onTvFound(" + tv + ")", null);
                }), () -> {});
            });
        }

        @JavascriptInterface public void saveDevicePinForHost(String base, String deviceId, String pin) {
            if (boundDevice(base, deviceId)) vault.saveForHost(base, deviceId, pin);
        }

        @JavascriptInterface
        public void connectQr(String link) {
            mainHandler.post(() -> {
                if (!pairingPage()) return;
                if (link == null || link.length() > 4096 || !openTvLink(Uri.parse(link))) {
                    Toast.makeText(MainActivity.this, "رمز التلفاز غير صالح", Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public void connectIp(String rawIp) {
            whenConnecting(() -> {
                String clean = rawIp == null ? "" : rawIp.trim();
                if (!lanIp(clean)) {
                    Toast.makeText(MainActivity.this, "أدخل عنوان IP محلياً صحيحاً", Toast.LENGTH_SHORT).show();
                    return;
                }
                String base = "http://" + clean + ":8085";
                verifyAndLoadTv(base, base + "/customize", false, 3000,
                    "لم يتم العثور على خدمة الواجهة الإسلامية على هذا العنوان.");
            });
        }

        @JavascriptInterface
        public void rescanLan() {
            whenConnecting(() -> scanLanAndLoad(null));
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        resumed = false;
        finderGen.incrementAndGet();
        cancelOfflineWatch();
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        if (offlineScreenVisible && offlineScreenGen == loadGen.get()) {
            if (!savedTvBases().isEmpty()) startOfflineAutoWatch(offlineScreenGen);
            startFinder(offlineScreenGen, finderAuto);
        }
    }

    @Override
    protected void onDestroy() {
        setSanctuaryBackgroundAudio(false);
        QuranMediaService.stopProxy(getApplicationContext(), "");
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
        if (storageCleanup != null) storageCleanup.destroy();
        for (WebView page : new WebView[]{webView, sanctuary}) {
            ((FrameLayout) page.getParent()).removeView(page);
            page.stopLoading();
            page.destroy();
        }
        super.onDestroy();
    }
}
