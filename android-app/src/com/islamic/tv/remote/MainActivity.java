package com.islamic.tv.remote;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.net.Uri;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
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
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

public class MainActivity extends Activity {
    private static final int APP_VERSION_CODE = 4;
    private static final String APP_VERSION_NAME = "1.3.0";
    private static final int REQ_LOC = 1001;
    private static final int REQ_FILE = 1002;
    private static final int REQ_CAM = 1003;
    private static final String PREFS = "islamic_tv_remote_prefs";
    private static final String KEY_HOST = "tv_url";

    private FrameLayout rootLayout;
    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private PermissionRequest pendingWebPerm;
    private boolean pendingQrOpen = false;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService pool = Executors.newCachedThreadPool();
    private SharedPreferences prefs;
    private String currentTvBase = "";
    private boolean pageLoaded = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences(PREFS, MODE_PRIVATE);

        Window w = getWindow();
        w.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
        w.setStatusBarColor(Color.parseColor("#060D11"));
        w.setNavigationBarColor(Color.parseColor("#060D11"));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = w.getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            w.setAttributes(lp);
        }

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#060D11"));
        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setCacheMode(WebSettings.LOAD_DEFAULT);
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
                    if (!wantsCam) { request.deny(); return; }
                    if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(new String[]{ PermissionRequest.RESOURCE_VIDEO_CAPTURE });
                    } else {
                        pendingWebPerm = request;
                        requestPermissions(new String[]{ Manifest.permission.CAMERA }, REQ_CAM);
                    }
                });
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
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
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (url != null && url.startsWith("http")) {
                    pageLoaded = true;
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (request != null && request.isForMainFrame() && !pageLoaded
                    && request.getUrl() != null && "http".equals(request.getUrl().getScheme())) {
                    showOfflineDiscoveryScreen("تعذّر الاتصال بالتلفاز. تأكد من الاتصال بنفس شبكة الواي فاي.");
                }
            }
        });

        FrameLayout root = new FrameLayout(this);
        rootLayout = root;
        root.setBackgroundColor(Color.parseColor("#060D11"));
        root.addView(webView, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            root.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets bars = insets.getInsets(
                    android.view.WindowInsets.Type.systemBars() | android.view.WindowInsets.Type.displayCutout());
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return android.view.WindowInsets.CONSUMED;
            });
        } else {
            root.setFitsSystemWindows(true);
        }
        setContentView(root);
        handleStartIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleStartIntent(intent);
    }

    private void handleStartIntent(Intent intent) {
        if (intent != null && intent.getData() != null) {
            Uri uri = intent.getData();
            String urlStr = uri.toString();
            if (urlStr.startsWith("http://") && urlStr.contains(":8085/customize")) {
                String base = "http://" + uri.getHost() + ":" + (uri.getPort() > 0 ? uri.getPort() : 8085);
                saveTvBase(base);
                loadLiveUrl(urlStr);
                return;
            }
        }
        autoDiscoverAndLoad();
    }

    private void saveTvBase(String base) {
        currentTvBase = base;
        prefs.edit().putString(KEY_HOST, base).apply();
    }

    private void loadLiveUrl(String fullUrl) {
        pageLoaded = false;
        mainHandler.post(() -> {
            webView.clearCache(false);
            webView.loadUrl(fullUrl);
        });
    }

    private void showOfflineDiscoveryScreen(String msg) {
        String saved = prefs.getString(KEY_HOST, "");
        String savedIp = saved.replace("http://", "").replace("https://", "").replace(":8085", "");
        String html = "<!doctype html><html lang='ar' dir='rtl'><head><meta charset='utf-8'>"
            + "<meta name='viewport' content='width=device-width,initial-scale=1'>"
            + "<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#060D11;color:#F5F1E6;font-family:sans-serif;padding:24px;}"
            + ".card{width:100%;max-width:380px;background:#101E25;border:1px solid rgba(230,195,115,.25);border-radius:24px;padding:28px;text-align:center;}"
            + "h1{margin:0 0 8px;font-size:22px;color:#E6C373;}p{margin:0 0 18px;font-size:14px;color:rgba(245,241,230,.75);line-height:1.6;}"
            + "input{width:100%;box-sizing:border-box;padding:14px;border-radius:14px;border:1px solid rgba(230,195,115,.3);background:#081217;color:#FFF;font-size:16px;text-align:center;direction:ltr;margin-bottom:12px;}"
            + "button{width:100%;padding:14px;border-radius:14px;border:none;background:linear-gradient(180deg,#F5DF9F,#C99A2B);color:#060D11;font-size:16px;font-weight:700;margin-bottom:10px;}"
            + ".sec{background:#182B34;color:#E6C373;border:1px solid rgba(230,195,115,.25);}</style></head><body><div class='card'>"
            + "<h1>الواجهة الإسلامية</h1><p>" + msg + "</p>"
            + "<input id='ip' value='" + savedIp + "' placeholder='192.168.1.100'>"
            + "<button onclick=\"AndroidBridge.connectIp(document.getElementById('ip').value)\">اتصال بالتلفاز</button>"
            + "<button class='sec' onclick='AndroidBridge.rescanLan()'>إعادة البحث التلقائي في الشبكة</button>"
            + "</div></body></html>";
        mainHandler.post(() -> webView.loadDataWithBaseURL(null, html, "text/html", "utf-8", null));
    }

    private void autoDiscoverAndLoad() {
        showLoadingSplash();
        pool.execute(() -> {
            List<String> priority = new ArrayList<>();
            String saved = prefs.getString(KEY_HOST, "");
            if (!saved.isEmpty()) priority.add(saved);

            for (String candidate : priority) {
                if (isIslamicTv(candidate, 900)) {
                    saveTvBase(candidate);
                    loadLiveUrl(candidate + "/customize");
                    return;
                }
            }
            // Fast parallel LAN /24 subnet scan on port 8085
            String prefix = detectLanPrefix();
            if (prefix != null) {
                ExecutorService scanner = Executors.newFixedThreadPool(24);
                List<Future<String>> futs = new ArrayList<>();
                for (int i = 2; i <= 254; i++) {
                    final String ip = prefix + i;
                    futs.add(scanner.submit(() -> {
                        try (Socket s = new Socket()) {
                            s.connect(new InetSocketAddress(ip, 8085), 280);
                            String base = "http://" + ip + ":8085";
                            return isIslamicTv(base, 700) ? base : null;
                        } catch (Exception ignored) {
                            return null;
                        }
                    }));
                }
                String found = null;
                for (Future<String> f : futs) {
                    try {
                        String r = f.get(3, TimeUnit.SECONDS);
                        if (r != null) { found = r; break; }
                    } catch (Exception ignored) {}
                }
                scanner.shutdownNow();
                if (found != null) {
                    saveTvBase(found);
                    loadLiveUrl(found + "/customize");
                    return;
                }
            }
            showOfflineDiscoveryScreen("لم نجد تلفازًا متصلًا على الشبكة الآن. تأكد أن التلفاز يعمل وأدخل عنوانه:");
        });
    }

    private void showLoadingSplash() {
        String html = "<!doctype html><html lang='ar' dir='rtl'><head><meta charset='utf-8'>"
            + "<style>body{margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#060D11;color:#E6C373;font-family:sans-serif;gap:14px;}"
            + ".spin{width:38px;height:38px;border:3px solid rgba(230,195,115,.2);border-top-color:#E6C373;border-radius:50%;animation:s .8s linear infinite;}"
            + "@keyframes s{to{transform:rotate(360deg)}}p{margin:0;font-size:15px;color:rgba(245,241,230,.8);}</style></head>"
            + "<body><div class='spin'></div><p>جارٍ الاتصال بالتلفاز…</p></body></html>";
        mainHandler.post(() -> webView.loadDataWithBaseURL(null, html, "text/html", "utf-8", null));
    }

    private boolean isIslamicTv(String base, int timeoutMs) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(base + "/api/health").openConnection();
            conn.setConnectTimeout(timeoutMs);
            conn.setReadTimeout(timeoutMs);
            return conn.getResponseCode() == 200;
        } catch (Exception e) {
            return false;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private String detectLanPrefix() {
        try {
            WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wm == null) return null;
            WifiInfo info = wm.getConnectionInfo();
            int ip = info != null ? info.getIpAddress() : 0;
            if (ip == 0) return null;
            int a = (ip & 0xff), b = ((ip >> 8) & 0xff), c = ((ip >> 16) & 0xff);
            return a + "." + b + "." + c + ".";
        } catch (Exception e) {
            return null;
        }
    }

    // Physical Android Volume Up/Down keys control the active LG TV directly!
    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int code = event.getKeyCode();
        if (code == KeyEvent.KEYCODE_VOLUME_UP || code == KeyEvent.KEYCODE_VOLUME_DOWN) {
            if (event.getAction() == KeyEvent.ACTION_DOWN && pageLoaded) {
                int delta = (code == KeyEvent.KEYCODE_VOLUME_UP) ? 3 : -3;
                webView.evaluateJavascript("if(window.__tvVolumeDelta)window.__tvVolumeDelta(" + delta + ");", null);
                webView.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
            }
            return true;
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && pageLoaded) {
            webView.evaluateJavascript("(function(){return window.__tvBack ? window.__tvBack() : (window.__onAndroidBack ? window.__onAndroidBack() : false);})()", val -> {
                if (!"true".equals(val)) {
                    if (webView.canGoBack()) webView.goBack();
                    else finish();
                }
            });
            return;
        }
        super.onBackPressed();
    }

    private void fetchGpsAndSend() {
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
            String provider = lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)
                ? LocationManager.NETWORK_PROVIDER
                : (lm.isProviderEnabled(LocationManager.GPS_PROVIDER) ? LocationManager.GPS_PROVIDER : null);
            if (provider == null) {
                if (best != null) deliverGps(best.getLatitude(), best.getLongitude());
                else deliverGpsError("يرجى تفعيل خدمة الموقع (GPS) على الهاتف");
                return;
            }
            LocationListener listener = new LocationListener() {
                @Override public void onLocationChanged(Location loc) {
                    lm.removeUpdates(this);
                    deliverGps(loc.getLatitude(), loc.getLongitude());
                }
                @Override public void onStatusChanged(String s, int i, Bundle b) {}
                @Override public void onProviderEnabled(String s) {}
                @Override public void onProviderDisabled(String s) {}
            };
            lm.requestSingleUpdate(provider, listener, Looper.getMainLooper());
        } catch (Exception e) {
            deliverGpsError("تعذر قراءة موقع الهاتف");
        }
    }

    private void deliverGps(double lat, double lng) {
        mainHandler.post(() -> webView.evaluateJavascript(
            "if(window.__onGpsResult)window.__onGpsResult(" + lat + "," + lng + ");"
            + "else if(window.__onAndroidGps)window.__onAndroidGps(" + lat + "," + lng + ");", null));
    }

    private void deliverGpsError(String msg) {
        String safe = msg.replace("'", "");
        mainHandler.post(() -> webView.evaluateJavascript(
            "if(window.__onGpsError)window.__onGpsError('" + safe + "');"
            + "else if(window.__onAndroidGpsError)window.__onAndroidGpsError('" + safe + "');", null));
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE && filePathCallback != null) {
            Uri[] result = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            filePathCallback.onReceiveValue(result);
            filePathCallback = null;
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_LOC) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                fetchGpsAndSend();
            } else {
                deliverGpsError("تم رفض إذن الموقع");
            }
        } else if (requestCode == REQ_CAM) {
            boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (pendingWebPerm != null) {
                PermissionRequest req = pendingWebPerm;
                pendingWebPerm = null;
                if (granted) req.grant(new String[]{ PermissionRequest.RESOURCE_VIDEO_CAPTURE });
                else req.deny();
            }
            if (pendingQrOpen) {
                pendingQrOpen = false;
                if (granted) {
                    mainHandler.post(() -> webView.evaluateJavascript("if(window.__openQrScanner)window.__openQrScanner();", null));
                } else {
                    mainHandler.post(() -> Toast.makeText(this, "يرجى السماح بإذن الكاميرا لمسح رمز QR", Toast.LENGTH_LONG).show());
                }
            }
        }
    }

    private void sendWakeOnLanNative(String rawMac, String targetIp) {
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
                if (targetIp != null && targetIp.matches("\\d+\\.\\d+\\.\\d+\\.\\d+")) {
                    String[] p = targetIp.split("\\.");
                    targets.add(p[0] + "." + p[1] + "." + p[2] + ".255");
                }
                String lan = detectLanPrefix();
                if (lan != null && !targets.contains(lan + "255")) targets.add(lan + "255");
                try (DatagramSocket sock = new DatagramSocket()) {
                    sock.setBroadcast(true);
                    int[] ports = new int[]{ 9, 7 };
                    for (int burst = 0; burst < 3; burst++) {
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

    private void downloadAndInstallOtaApk(String apkUrl) {
        pool.execute(() -> {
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
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(25000);
                if (conn.getResponseCode() != 200) throw new Exception("HTTP " + conn.getResponseCode());
                File out = new File(getCacheDir(), "update.apk");
                try (InputStream in = conn.getInputStream(); FileOutputStream fos = new FileOutputStream(out)) {
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = in.read(buf)) > 0) fos.write(buf, 0, n);
                }
                Uri contentUri = Uri.parse("content://" + ApkFileProvider.AUTHORITY + "/update.apk");
                Intent install = new Intent(Intent.ACTION_VIEW);
                install.setDataAndType(contentUri, "application/vnd.android.package-archive");
                install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                mainHandler.post(() -> startActivity(install));
            } catch (Exception e) {
                mainHandler.post(() -> Toast.makeText(this, "تعذر تحميل التحديث: " + e.getMessage(), Toast.LENGTH_LONG).show());
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    private class AndroidBridge {
        @JavascriptInterface
        public int getAppVersionCode() { return APP_VERSION_CODE; }

        @JavascriptInterface
        public String getAppVersionName() { return APP_VERSION_NAME; }

        @JavascriptInterface
        public void haptic(String style) {
            mainHandler.post(() -> {
                if (webView != null) {
                    int flag = "heavy".equals(style) ? HapticFeedbackConstants.LONG_PRESS : HapticFeedbackConstants.KEYBOARD_TAP;
                    webView.performHapticFeedback(flag);
                }
            });
        }

        @JavascriptInterface
        public void requestGps() {
            mainHandler.post(() -> fetchGpsAndSend());
        }

        @JavascriptInterface
        public boolean isNative() { return true; }

        @JavascriptInterface
        public void scanQr() {
            mainHandler.post(() -> {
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
            sendWakeOnLanNative(mac, ip);
            return true;
        }

        @JavascriptInterface
        public void setThemeColors(String bgHex, boolean lightBars) {
            mainHandler.post(() -> {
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
            });
        }

        @JavascriptInterface
        public void installApk(String url) {
            if (url == null) return;
            String target = url.startsWith("http://") ? url : (currentTvBase + (url.startsWith("/") ? url : "/" + url));
            if (target.startsWith("http://")) {
                downloadAndInstallOtaApk(target);
            }
        }

        @JavascriptInterface
        public void connectIp(String rawIp) {
            String clean = rawIp == null ? "" : rawIp.trim().replace("http://", "").replace("https://", "").split("/")[0].split(":")[0];
            if (!clean.isEmpty()) {
                String base = "http://" + clean + ":8085";
                saveTvBase(base);
                loadLiveUrl(base + "/customize");
            }
        }

        @JavascriptInterface
        public void rescanLan() {
            autoDiscoverAndLoad();
        }
    }

    @Override
    protected void onDestroy() {
        pool.shutdownNow();
        super.onDestroy();
    }
}
