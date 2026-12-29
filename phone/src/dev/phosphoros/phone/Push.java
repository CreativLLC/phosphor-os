package dev.phosphoros.phone;

import android.content.Context;
import org.json.JSONObject;

/** Signs this phone up for alerts at the PC (server/push.ts), like a browser does. Blocks: never on the main thread. */
final class Push {
    private Push() {}

    /** Google renewed the address, or a new start: tell the PC. `renew`: never come back after a REMOVE on another device. */
    static synchronized void signUp(Context ctx, Store s, boolean renew) throws Exception {
        String vapid = Net.call(s, "/api/push", null).getString("publicKey");
        if (s.get("channel").isEmpty()) s.set("channel", java.util.UUID.randomUUID().toString());
        tell(s, Gms.endpoint(ctx, vapid, s.get("channel")), renew);
    }

    static synchronized void tell(Store s, String endpoint, boolean renew) throws Exception {
        if (s.get("priv").isEmpty()) {
            byte[][] k = WebPush.newKeys();
            s.set("pub", Store.b64(k[1]));
            s.set("auth", Store.b64(k[2]));
            s.set("priv", Store.b64(k[0]));
        }
        JSONObject keys = new JSONObject().put("p256dh", s.get("pub")).put("auth", s.get("auth"));
        JSONObject body = new JSONObject().put("subscription", new JSONObject().put("endpoint", endpoint).put("keys", keys)).put("renew", renew);
        if (!s.get("device").isEmpty()) body.put("id", s.get("device"));
        try {
            s.set("device", Net.call(s, "/api/push/subscribe", body).getString("id"));
        } catch (Net.Refused e) {
            if (e.status == 404) s.set("device", ""); // removed on another device
            throw e;
        }
    }

    static void signOff(Store s) {
        String id = s.get("device");
        s.set("device", "");
        s.set("off", "1");
        if (id.isEmpty()) return;
        try {
            Net.call(s, "/api/push/unsubscribe", new JSONObject().put("id", id));
        } catch (Exception e) {
            // the PC forgets the phone when Google says the address is gone
        }
    }
}
