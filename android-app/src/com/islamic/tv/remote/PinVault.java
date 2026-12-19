package com.islamic.tv.remote;

import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import org.json.JSONObject;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Locale;
import java.util.Map;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Called from the Studio bridge thread, never the UI thread. */
final class PinVault {
    private static final String LEGACY = "device_pins";
    private static final String PREFIX = "device_pin_gcm_";
    private static final String HOST = "device_pin_host_";
    private static final String PROVIDER = "AndroidKeyStore";
    private static final String ALIAS = "com.islamic.tv.remote.pins.v1";
    private final SharedPreferences prefs;
    private final Map<String, String> session = new HashMap<>();

    private final Map<String, String> sessionHosts = new HashMap<>();

    PinVault(SharedPreferences prefs) { this.prefs = prefs; }

    static boolean validId(String id) {
        return id != null && id.matches("[a-fA-F0-9]{12,32}");
    }

    private static synchronized SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance(PROVIDER);
        store.load(null);
        SecretKey existing = (SecretKey) store.getKey(ALIAS, null);
        if (existing != null) return existing;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, PROVIDER);
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256).build());
        return generator.generateKey();
    }

    private static String encrypt(String id, String pin) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key()); // Keystore generates a fresh random IV.
        byte[] iv = cipher.getIV();
        if (iv.length != 12) throw new IllegalStateException("Invalid GCM IV");
        cipher.updateAAD(id.getBytes(StandardCharsets.UTF_8));
        byte[] ciphertext = cipher.doFinal(pin.getBytes(StandardCharsets.UTF_8));
        return Base64.encodeToString(iv, Base64.NO_WRAP) + ":" +
                Base64.encodeToString(ciphertext, Base64.NO_WRAP);
    }

    // One atomic edit. If the Keystore is locked, retain valid candidates in RAM
    // and keep legacy storage until every entry encrypts cleanly.
    synchronized void migrate() {
        String raw = prefs.getString(LEGACY, null);
        if (raw == null) return;
        SharedPreferences.Editor edit = prefs.edit();
        boolean allEncrypted = true;
        try {
            JSONObject old = new JSONObject(raw);
            for (Iterator<String> it = old.keys(); it.hasNext();) {
                String name = it.next();
                String id = name.toLowerCase(Locale.ROOT);
                String pin = old.optString(name);
                if (validId(id) && pin.matches("[0-9]{4}") && !prefs.contains(PREFIX + id)) {
                    try {
                        edit.putString(PREFIX + id, encrypt(id, pin));
                    } catch (Exception unavailable) {
                        allEncrypted = false;
                        session.put(id, pin);
                    }
                }
            }
        } catch (org.json.JSONException malformed) {
            // Drop corrupt plaintext too. The user can pair again.
        }
        if (allEncrypted) edit.remove(LEGACY);
        edit.commit();
    }

    // Warm the in-memory session even for TVs that happen to be asleep at launch.
    // Individual failures never prevent restoration of the other vault entries.
    void restoreAll() {
        migrate();
        for (String key : prefs.getAll().keySet()) {
            if (key.startsWith(PREFIX)) get(key.substring(PREFIX.length()));
        }
    }

    // The health endpoint alone cannot establish a pairing. Credentials created
    // before host binding must be confirmed once by the user on that TV.
    synchronized String getForHost(String base, String deviceId) {
        if (base == null || !validId(deviceId)) return "";
        String id = deviceId.toLowerCase(Locale.ROOT);
        String host = sessionHosts.containsKey(id) ? sessionHosts.get(id) : prefs.getString(HOST + id, "");
        return base.equals(host) ? get(id) : "";
    }

    private synchronized String get(String deviceId) {
        if (!validId(deviceId)) return "";
        String id = deviceId.toLowerCase(Locale.ROOT);
        migrate();
        if (session.containsKey(id)) return session.get(id);
        try {
            String value = prefs.getString(PREFIX + id, null);
            if (value == null) return "";
            String[] fields = value.split(":", -1);
            if (fields.length != 2) return "";
            byte[] iv = Base64.decode(fields[0], Base64.NO_WRAP);
            if (iv.length != 12) return "";
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, iv));
            cipher.updateAAD(id.getBytes(StandardCharsets.UTF_8));
            String pin = new String(cipher.doFinal(Base64.decode(fields[1], Base64.NO_WRAP)), StandardCharsets.UTF_8);
            if (!pin.matches("[0-9]{4}")) return "";
            session.put(id, pin);
            return pin;
        } catch (Exception invalid) {
            return ""; // Invalidated key or failed authentication. Allow re-pairing.
        }
    }

    synchronized void saveForHost(String base, String deviceId, String pin) {
        if (base == null || !validId(deviceId) || pin == null || !pin.matches("[0-9]{4}")) return;
        String id = deviceId.toLowerCase(Locale.ROOT);
        migrate();
        try {
            prefs.edit().putString(PREFIX + id, encrypt(id, pin)).putString(HOST + id, base).apply();
            session.remove(id);
            sessionHosts.remove(id);
        } catch (Exception unavailable) {
            sessionHosts.put(id, base);
            session.put(id, pin);
        }
    }
}
