package dev.phosphoros.phone;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.util.Base64;
import java.io.BufferedReader;
import java.io.InputStreamReader;

/** What the app remembers: the PC's address, the login cookie, this phone's push keys and its device id on the server. */
final class Store {
    private final SharedPreferences p;
    private final Context ctx;

    Store(Context c) {
        ctx = c.getApplicationContext();
        p = ctx.getSharedPreferences("phosphor", Context.MODE_PRIVATE);
    }

    String get(String key) {
        return p.getString(key, "");
    }

    void set(String key, String value) {
        p.edit().putString(key, value).apply();
    }

    /** https://host[:port] with nothing after it. Empty: not set yet. build.sh can put the PC's address in the file. */
    String address() {
        String a = get("address");
        if (!a.isEmpty()) return a;
        try (BufferedReader r = new BufferedReader(new InputStreamReader(ctx.getAssets().open("address.txt")))) {
            String line = r.readLine();
            return cleanAddress(line == null ? "" : line);
        } catch (java.io.IOException e) {
            return "";
        }
    }

    /** What someone typed, as an address the app may open; empty when it is none. https only (http for localhost: tests). */
    static String cleanAddress(String typed) {
        String t = typed.trim();
        if (t.isEmpty()) return "";
        if (!t.contains("://")) t = "https://" + t;
        Uri u = Uri.parse(t);
        String host = u.getHost();
        if (host == null || !host.matches("[A-Za-z0-9.-]+") || u.getUserInfo() != null) return "";
        boolean ok = "https".equals(u.getScheme()) || ("http".equals(u.getScheme()) && "localhost".equals(host));
        return ok ? u.getScheme() + "://" + host.toLowerCase(java.util.Locale.ROOT) + (u.getPort() > 0 ? ":" + u.getPort() : "") : "";
    }

    /** Is this address on the PC itself (same scheme, name and port)? */
    boolean ours(Uri u) {
        Uri a = Uri.parse(address());
        return u != null && a.getHost() != null && a.getScheme().equals(u.getScheme()) && a.getHost().equalsIgnoreCase(u.getHost()) && a.getPort() == u.getPort();
    }

    static String b64(byte[] b) {
        return Base64.encodeToString(b, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
    }

    static byte[] unb64(String s) {
        return Base64.decode(s, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
    }
}
