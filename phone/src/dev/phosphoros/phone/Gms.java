package dev.phosphoros.phone;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.Message;
import android.os.Messenger;
import android.os.RemoteException;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/**
 * Asks Google Play services for a Web Push address, with the server's own VAPID key as the sender: no Google account,
 * project or library needed. The messages and their fields follow UnifiedPush's embedded FCM distributor
 * (https://codeberg.org/UnifiedPush/android-embedded_fcm_distributor, Apache-2.0), written anew in Java.
 */
final class Gms {
    static final String PACKAGE = "com.google.android.gms";
    private static final int SEND = 1;
    private static final int BROADCAST_ACK = 2;

    private Gms() {}

    /** The push address for this phone. Blocks up to 15 s: never on the main thread. */
    static String endpoint(Context ctx, String vapidKey, String channel) throws Exception {
        Bundle b = new Bundle();
        b.putString("scope", "GCM");
        for (String k : new String[] {"sender", "subscription", "X-subscription"}) b.putString(k, vapidKey);
        for (String k : new String[] {"subtype", "X-subtype"}) b.putString(k, "wp:" + channel);
        b.putString("kid", "0:" + channel); // a renewed token comes back as "kid:channel:token" (PushReceiver)
        Bundle answer = ask(ctx, SEND, b, false).getBundle("data");
        String id = answer == null ? null : answer.getString("registration_id");
        if (id == null) throw new Exception("Google gave no push address" + (answer == null ? "." : ": " + answer.getString("error", "no reason") + "."));
        return address(id);
    }

    /** "0:channel:token" -> the address the PC sends to. */
    static String address(String registrationId) throws Exception {
        String[] part = registrationId.split(":", 3);
        if (part.length < 3) throw new Exception("Google gave an odd push address.");
        return "https://fcm.googleapis.com/fcm/send/" + part[2];
    }

    /** Tells Play services that a message arrived, as Google's own library does. */
    static void received(Context ctx, Bundle message) {
        Bundle b = new Bundle();
        String id = message.getString("google.message_id");
        if (id == null) return;
        b.putString("google.message_id", id);
        if (message.containsKey("google.product_id")) b.putInt("google.product_id", message.getInt("google.product_id"));
        b.putBoolean("supports_message_handled", true);
        try {
            ask(ctx, BROADCAST_ACK, b, true);
        } catch (Exception e) {
            // only a courtesy
        }
    }

    private static Bundle ask(Context context, int what, Bundle data, boolean oneWay) throws Exception {
        Context ctx = context.getApplicationContext(); // a receiver's own context may not bind
        CountDownLatch done = new CountDownLatch(1);
        Bundle[] answer = new Bundle[1];
        Messenger reply = new Messenger(new Handler(Looper.getMainLooper()) {
            @Override
            public void handleMessage(Message m) {
                answer[0] = m.getData();
                done.countDown();
            }
        });
        ServiceConnection conn = new ServiceConnection() {
            @Override
            public void onServiceConnected(ComponentName name, IBinder binder) {
                Bundle b = new Bundle();
                b.putBoolean("oneWay", oneWay);
                b.putString("pkg", ctx.getPackageName());
                b.putBundle("data", data);
                Message m = Message.obtain();
                m.what = what;
                m.arg1 = 1;
                m.replyTo = reply;
                m.setData(b);
                try {
                    new Messenger(binder).send(m);
                } catch (RemoteException e) {
                    done.countDown();
                }
            }

            @Override
            public void onServiceDisconnected(ComponentName name) {
                done.countDown();
            }

            @Override
            public void onNullBinding(ComponentName name) {
                done.countDown();
            }
        };
        if (!ctx.bindService(new Intent("com.google.android.c2dm.intent.REGISTER").setPackage(PACKAGE), conn, Context.BIND_AUTO_CREATE)) {
            ctx.unbindService(conn);
            throw new Exception("This phone has no Google Play services.");
        }
        try {
            done.await(oneWay ? 3 : 15, TimeUnit.SECONDS);
        } finally {
            ctx.unbindService(conn);
        }
        if (answer[0] == null) throw new Exception("Google Play services did not answer.");
        return answer[0];
    }
}
