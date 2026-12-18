package com.islamic.tv.sanctuary;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.net.URI;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

final class OtaUpdater {
    private static final URI LATEST = URI.create(
            "https://api.github.com/repos/Islamicdevcoder/islamic-tv-os/releases/latest");
    private static final long DAY = 24L * 60 * 60 * 1000;
    private static final String SNOOZE_UNTIL = "ota_snooze_until_ms";
    private static final String SNOOZE_TAG = "ota_snooze_tag";
    private final Activity activity;
    private final SharedPreferences prefs;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private boolean startupPending = true;
    private final Runnable startup = () -> {
        startupPending = false;
        check(false);
    };
    private final Runnable reminder = () -> {
        startupPending = true;
        onInteraction();
    };
    private AlertDialog dialog;
    private boolean resumed, busy, waitingForPermission;
    private Runnable pending;

    OtaUpdater(Activity activity) {
        this.activity = activity;
        prefs = activity.getSharedPreferences("ota", Activity.MODE_PRIVATE);
    }

    void onResume() {
        resumed = true;
        if (waitingForPermission) {
            waitingForPermission = false;
            install(false);
        } else if (pending != null) {
            Runnable action = pending;
            pending = null;
            action.run();
        }
        scheduleReminder();
        onInteraction();
    }

    // TVs can stay open for weeks. Re-arm on resume using wall time because
    // Handler delays stop advancing while the device is asleep.
    private void scheduleReminder() {
        main.removeCallbacks(reminder);
        long until = prefs.getLong(SNOOZE_UNTIL, 0);
        if (!resumed || until <= prefs.getLong("checked", 0)) return;
        long remaining = until - System.currentTimeMillis();
        if (remaining > 0) main.postDelayed(reminder, remaining);
        else startupPending = true;
    }

    void onInteraction() {
        if (!resumed || !startupPending) return;
        main.removeCallbacks(startup);
        main.postDelayed(startup, 10000);
    }

    void onPause() {
        resumed = false;
        main.removeCallbacks(startup);
        main.removeCallbacks(reminder);
    }

    void destroy() {
        worker.shutdownNow();
        main.removeCallbacksAndMessages(null);
        if (dialog != null) dialog.dismiss();
    }

    // Do not display a dialog or launch another activity while the TV is on Home.
    private void foreground(Runnable action) {
        main.post(() -> {
            if (activity.isDestroyed() || activity.isFinishing()) return;
            if (resumed) action.run();
            else pending = action;
        });
    }

    void checkNow() {
        if (resumed) check(true);
    }

    private void check(boolean manual) {
        if (busy || dialog != null || activity.isFinishing()) return;
        long now = System.currentTimeMillis();
        long last = prefs.getLong("checked", 0);
        long until = prefs.getLong(SNOOZE_UNTIL, 0);
        // A daily check just before expiry must not postpone a due reminder.
        boolean reminderDue = last < until && now >= until;
        if (!manual && !reminderDue && now >= last && now - last < DAY) return;
        busy = true;
        worker.execute(() -> {
            try {
                OtaRelease release = latest();
                prefs.edit().putLong("checked", now).apply();
                foreground(() -> {
                    busy = false;
                    if (release == null) {
                        if (manual) toast("التطبيق محدّث · Up to date");
                    } else if (manual || System.currentTimeMillis() >= until
                            || !release.tag.equals(prefs.getString(SNOOZE_TAG, ""))) {
                        offer(release);
                    }
                });
            } catch (Exception failure) {
                foreground(() -> {
                    busy = false;
                    if (manual) toast("تعذّر البحث عن تحديثات · Update check failed");
                });
            }
        });
    }

    private OtaRelease latest() throws Exception {
        JSONObject json = new JSONObject(OtaRelease.text(LATEST, 1024 * 1024));
        String tag = json.getString("tag_name");
        PackageInfo current = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0);
        if (json.optBoolean("draft") || json.optBoolean("prerelease")
                || !OtaRelease.newer(tag, current.versionName)) return null;
        JSONArray assets = json.getJSONArray("assets");
        String apk = null, sums = null;
        for (int i = 0; i < assets.length(); i++) {
            JSONObject asset = assets.getJSONObject(i);
            String name = asset.getString("name");
            if (OtaRelease.APK.equals(name)) apk = asset.getString("browser_download_url");
            if (OtaRelease.SUMS.equals(name)) sums = asset.getString("browser_download_url");
        }
        if (apk == null || sums == null) throw new IOException("Incomplete release");
        return new OtaRelease(tag, apk, sums);
    }

    private void offer(OtaRelease release) {
        Runnable later = () -> {
            prefs.edit().putString(SNOOZE_TAG, release.tag)
                    .putLong(SNOOZE_UNTIL, System.currentTimeMillis() + 7 * DAY)
                    .remove("dismissed").apply();
            scheduleReminder();
        };
        dialog = new AlertDialog.Builder(activity)
                .setTitle("تحديث جديد متاح · Update Available: v" + release.version())
                .setMessage("نبحث عن التحديثات تلقائيًا. بعد التنزيل، سيطلب منك Android الموافقة على التثبيت."
                        + "\n\nWe check for updates automatically. After download, Android will ask you to approve installation.")
                .setPositiveButton("تنزيل · Download", (d, button) -> download(release))
                .setNegativeButton("بعد ٧ أيام · Later (7 days)", (d, button) -> later.run())
                .setOnCancelListener(d -> later.run())
                .setOnDismissListener(d -> dialog = null)
                .show();
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).requestFocus();
    }

    private void download(OtaRelease release) {
        busy = true;
        toast("جارٍ تنزيل التحديث · Downloading update");
        worker.execute(() -> {
            File partial = null;
            try {
                byte[] expected = OtaRelease.expectedDigest(OtaRelease.text(release.sums, 256 * 1024));
                File target = ApkFileProvider.verifiedFile(activity);
                File dir = target.getParentFile();
                if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("Cache unavailable");
                partial = File.createTempFile("pending-", ".apk", dir);
                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                try (FileOutputStream out = new FileOutputStream(partial)) {
                    OtaRelease.download(release.apk, out, OtaRelease.MAX_APK, digest);
                }
                if (!MessageDigest.isEqual(expected, digest.digest())
                        || !matchesApp(partial, release.version())) {
                    throw new IOException("Unverified package");
                }
                if (worker.isShutdown() || !partial.renameTo(target)) throw new IOException("Staging failed");
                foreground(() -> install(true));
            } catch (Exception failure) {
                foreground(() -> {
                    busy = false;
                    toast("تعذّر تنزيل التحديث أو التحقق منه · Update download or verification failed");
                });
            } finally {
                if (partial != null) partial.delete();
            }
        });
    }

    // Verify identity independently of the checksum published alongside the APK.
    @SuppressWarnings("deprecation")
    private boolean matchesApp(File apk, String version) throws PackageManager.NameNotFoundException {
        PackageManager pm = activity.getPackageManager();
        boolean modern = Build.VERSION.SDK_INT >= 28;
        int flags = modern ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo current = pm.getPackageInfo(activity.getPackageName(), flags);
        PackageInfo next = pm.getPackageArchiveInfo(apk.getPath(), flags);
        if (next == null || !current.packageName.equals(next.packageName)
                || !version.equals(next.versionName)) return false;
        if (modern) {
            return next.getLongVersionCode() > current.getLongVersionCode()
                    && current.signingInfo != null && next.signingInfo != null
                    && sameSigners(current.signingInfo.getApkContentsSigners(),
                                   next.signingInfo.getApkContentsSigners());
        }
        return next.versionCode > current.versionCode && sameSigners(current.signatures, next.signatures);
    }

    private static boolean sameSigners(Signature[] current, Signature[] next) {
        return current != null && current.length > 0 && Arrays.equals(current, next);
    }

    private boolean launch(Intent intent) {
        try {
            activity.startActivity(intent);
            return true;
        } catch (ActivityNotFoundException | SecurityException unavailable) {
            return false;
        }
    }

    private void install(boolean allowSettings) {
        busy = false;
        if (Build.VERSION.SDK_INT >= 26 && !activity.getPackageManager().canRequestPackageInstalls()) {
            toast("اسمح بالتثبيت من هذا التطبيق · Allow installs from this app in Settings");
            if (allowSettings) {
                Intent settings = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + activity.getPackageName()));
                waitingForPermission = launch(settings)
                        || launch(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES))
                        || launch(new Intent(Settings.ACTION_SECURITY_SETTINGS));
                busy = waitingForPermission;
            }
            return;
        }
        Intent install = new Intent(Intent.ACTION_INSTALL_PACKAGE)
                .setDataAndType(ApkFileProvider.URI, ApkFileProvider.MIME)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        if (!ApkFileProvider.verifiedFile(activity).isFile()
                || !(launch(install) || launch(install.setAction(Intent.ACTION_VIEW)))) {
            toast("تعذّر فتح مثبّت الحزم · Package installer unavailable");
        }
    }

    private void toast(String text) {
        Toast.makeText(activity, text, Toast.LENGTH_LONG).show();
    }
}
