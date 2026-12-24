package com.islamic.tv.remote;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import java.util.Locale;

/**
 * The web app's language and theme, for the screens, notices and messages that Java draws.
 * MainActivity saves them whenever the page reports a change, so services and alarms can read them too.
 */
final class AppLook {
    /** Royal Navy, the theme of a first run (--navy-950 and --gold in app/css/theme.css). */
    static final String NAVY = "#08111F";
    static final String NAVY_GOLD = "#D4AF37";
    private static final String LANG = "app_lang", THEME = "app_theme", BG = "app_bg", GOLD = "app_gold", LIGHT = "app_light";

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(MainActivity.PREFS, Context.MODE_PRIVATE);
    }

    static String theme(Context context) { return prefs(context).getString(THEME, "royal-navy"); }
    static String background(Context context) { return prefs(context).getString(BG, NAVY); }
    static String gold(Context context) { return prefs(context).getString(GOLD, NAVY_GOLD); }
    static boolean light(Context context) { return prefs(context).getBoolean(LIGHT, false); }

    static void saveColours(Context context, String background, boolean light) {
        prefs(context).edit().putString(BG, background).putBoolean(LIGHT, light).apply();
    }

    /** Saves "language|theme|gold" as read from the page. Returns true when the language or theme is new. */
    static boolean save(Context context, String report) {
        String[] part = report == null ? new String[0] : report.replace("\"", "").split("\\|", -1);
        if (part.length != 3 || !part[0].matches("[a-z]{2}") || !part[1].matches("[a-z-]{1,40}")) return false;
        SharedPreferences prefs = prefs(context);
        boolean changed = !part[0].equals(prefs.getString(LANG, "")) || !part[1].equals(prefs.getString(THEME, ""));
        SharedPreferences.Editor edit = prefs.edit().putString(LANG, part[0]).putString(THEME, part[1]);
        if (part[2].matches("#[0-9a-fA-F]{6}")) edit.putString(GOLD, part[2]);
        edit.apply();
        return changed;
    }

    /** A context whose string resources follow the app's language. Before the first report: the phone's language. */
    static Context words(Context context) {
        String lang = prefs(context).getString(LANG, "");
        if (lang.isEmpty()) return context;
        Configuration config = new Configuration(context.getResources().getConfiguration());
        config.setLocale(Locale.forLanguageTag(lang));
        return context.createConfigurationContext(config);
    }

    static String text(Context context, int id, Object... args) {
        return words(context).getString(id, args);
    }

    static boolean rtl(Context context) { return PairingPage.rtl(text(context, R.string.lang)); }
}
