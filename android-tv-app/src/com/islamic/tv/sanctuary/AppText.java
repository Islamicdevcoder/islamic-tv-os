package com.islamic.tv.sanctuary;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import java.util.Locale;

/** The native messages, in the language the page last reported (before that, the TV's own language). */
final class AppText {
    private static final String LANG = "lang";

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("app", Context.MODE_PRIVATE);
    }

    static void saveLanguage(Context context, String lang) {
        if (lang.matches("[a-z]{2}") && !lang.equals(prefs(context).getString(LANG, "")))
            prefs(context).edit().putString(LANG, lang).apply();
    }

    static String get(Context context, int id, Object... args) {
        String lang = prefs(context).getString(LANG, "");
        if (!lang.isEmpty()) {
            Configuration config = new Configuration(context.getResources().getConfiguration());
            config.setLocale(Locale.forLanguageTag(lang));
            context = context.createConfigurationContext(config);
        }
        return context.getString(id, args);
    }
}
