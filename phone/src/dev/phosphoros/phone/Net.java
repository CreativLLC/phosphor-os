package dev.phosphoros.phone;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/** JSON calls to the PC with the login cookie of the page. Never on the main thread. */
final class Net {
    static final String AGENT = "PhosphorPhone/1";

    static final class Refused extends IOException {
        final int status;

        Refused(int status, String why) {
            super(why);
            this.status = status;
        }
    }

    private Net() {}

    static JSONObject call(Store s, String path, JSONObject body) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(s.address() + path).openConnection();
        try {
            c.setConnectTimeout(5000);
            c.setReadTimeout(6000);
            c.setInstanceFollowRedirects(false);
            c.setRequestProperty("Cookie", s.get("cookie"));
            c.setRequestProperty("User-Agent", AGENT + " (Android " + android.os.Build.VERSION.RELEASE + ")");
            if (body != null) {
                c.setDoOutput(true);
                c.setRequestProperty("Content-Type", "application/json");
                c.getOutputStream().write(body.toString().getBytes(StandardCharsets.UTF_8));
            }
            int status = c.getResponseCode();
            InputStream in = status < 400 ? c.getInputStream() : c.getErrorStream();
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            if (in != null) {
                byte[] b = new byte[8192];
                for (int n; (n = in.read(b)) > 0 && out.size() < 1 << 20; ) out.write(b, 0, n);
            }
            JSONObject data;
            try {
                data = new JSONObject(new String(out.toByteArray(), StandardCharsets.UTF_8));
            } catch (org.json.JSONException e) {
                data = new JSONObject();
            }
            if (status != 200) throw new Refused(status, data.optString("error", "The PC said " + status + "."));
            return data;
        } finally {
            c.disconnect();
        }
    }
}
