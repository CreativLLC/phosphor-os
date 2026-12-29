package dev.phosphoros.phone;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.util.Log;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/** An alert arrives (also with the app closed), or Google gives this phone a new push address. */
public final class PushReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent in) {
        Bundle x = in.getExtras();
        if (x == null) return;
        PendingResult result = goAsync();
        if (isOrderedBroadcast()) result.setResultCode(android.app.Activity.RESULT_OK); // "it arrived"
        new Thread(
                        () -> {
                            try {
                                Store s = new Store(c);
                                if ("com.google.android.c2dm.intent.RECEIVE".equals(in.getAction())) message(c, s, x);
                                else if (x.getString("registration_id") != null && s.get("off").isEmpty() && !s.get("device").isEmpty()) Push.tell(s, Gms.address(x.getString("registration_id")), true);
                                Gms.received(c, x);
                            } catch (Exception e) {
                                Log.w("Phosphor", "push: " + e);
                            } finally {
                                result.finish();
                            }
                        })
                .start();
    }

    private static void message(Context c, Store s, Bundle x) throws Exception {
        byte[] raw = x.getByteArray("rawData");
        if (raw == null || !("wp:" + s.get("channel")).equals(x.getString("subtype"))) return;
        byte[] plain = WebPush.decrypt(raw, Store.unb64(s.get("priv")), Store.unb64(s.get("pub")), Store.unb64(s.get("auth")));
        Alerts.show(c, new JSONObject(new String(plain, StandardCharsets.UTF_8)));
    }
}
