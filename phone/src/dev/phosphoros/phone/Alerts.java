package dev.phosphoros.phone;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.BitmapFactory;
import android.graphics.drawable.Icon;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import org.json.JSONObject;

/** The alerts themselves. Three kinds, each with its own sound and buzz; the owner can change them in Android's settings. */
final class Alerts {
    // Android fixes a channel's sound when it is made: a new sound needs a new name here (and the old one deleted).
    static final String NEEDS = "needs-1";
    static final String DONE = "done-1";
    static final String OTHER = "other-1";
    private static final int ID = 1; // the tag tells them apart: one alert per chat
    private static final int SMALL_VIEW = 34; // characters of a command that fit in the small view of an alert
    private static final int RED = 0xFFC8101E;
    private static final int GREEN = 0xFF126E30;

    private Alerts() {}

    static NotificationManager manager(Context c) {
        return c.getSystemService(NotificationManager.class);
    }

    static void channels(Context c) {
        AudioAttributes how = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
        NotificationChannel needs = new NotificationChannel(NEEDS, "A chat needs you", NotificationManager.IMPORTANCE_HIGH);
        needs.setDescription("Claude asks a question or waits for your OK");
        needs.setSound(sound(c, R.raw.needs), how);
        needs.setVibrationPattern(new long[] {0, 300, 120, 300, 120, 500});
        needs.enableLights(true);
        needs.setLightColor(RED);
        NotificationChannel done = new NotificationChannel(DONE, "A chat is done", NotificationManager.IMPORTANCE_DEFAULT);
        done.setDescription("Claude finished a turn");
        done.setSound(sound(c, R.raw.done), how);
        done.setVibrationPattern(new long[] {0, 60});
        NotificationChannel other = new NotificationChannel(OTHER, "Jobs, comments and other news", NotificationManager.IMPORTANCE_DEFAULT);
        other.setSound(sound(c, R.raw.done), how);
        other.setVibrationPattern(new long[] {0, 60});
        for (NotificationChannel ch : new NotificationChannel[] {needs, done, other}) manager(c).createNotificationChannel(ch);
    }

    private static Uri sound(Context c, int raw) {
        return Uri.parse("android.resource://" + c.getPackageName() + "/" + raw);
    }

    static String tag(String kind, String tab, String title) {
        if (!tab.isEmpty()) return "tab-" + tab;
        return kind.equals("jobs") ? "jobs-" + title : kind;
    }

    static void show(Context c, JSONObject d) {
        show(c, d, false);
    }

    /** sure: ALLOW was pressed on a command that the small view cannot show whole; now it is all there, with YES. */
    static void show(Context c, JSONObject d, boolean sure) {
        String kind = d.optString("k");
        String tab = d.optString("tab");
        String title = d.optString("title", "PHOSPHOR-OS");
        String body = d.optString("body");
        String tag = tag(kind, tab, title);
        if (kind.equals("clear")) {
            drop(c, tab, NEEDS); // a DONE that came after it stays
            return;
        }
        channels(c);
        boolean needs = kind.equals("needs");
        boolean done = kind.equals("done");
        JSONObject ask = needs ? d.optJSONObject("ask") : null;
        PendingIntent open = open(c, tab, needs || done ? "" : kind);
        Notification.Builder b =
                new Notification.Builder(c, needs ? NEEDS : done ? DONE : OTHER)
                        .setSmallIcon(needs ? R.drawable.ic_needs : done ? R.drawable.ic_done : R.drawable.ic_note)
                        .setColor(needs ? RED : done ? GREEN : 0xFFFFB000)
                        .setOnlyAlertOnce(sure)
                        .setContentTitle(sure ? "SURE? READ IT FIRST" : needs ? "NEEDS YOU: " + body : done ? "Done: " + body : title)
                        .setContentText(sure ? "Tap the arrow to see the whole command" : needs ? (ask == null ? "Claude has a question for you" : "OK? " + ask.optString("text").replaceAll("\\s+", " ")) // the small view has the buttons too: show what they answer
                         : done ? "Tap to read the answer" : body)
                        .setContentIntent(open)
                        .setAutoCancel(!needs) // NEEDS YOU stays until it is answered, here or anywhere ('clear')
                        .setWhen(d.optLong("at", System.currentTimeMillis()))
                        .setShowWhen(true)
                        .setCategory(needs ? Notification.CATEGORY_REMINDER : Notification.CATEGORY_STATUS);
        if (needs || done) b.setLargeIcon(BitmapFactory.decodeResource(c.getResources(), needs ? R.drawable.alert_needs : R.drawable.alert_done));
        if (!needs && !done) b.setStyle(new Notification.BigTextStyle().bigText(body));
        if (ask != null) {
            String why = ask.optString("why");
            b.setStyle(new Notification.BigTextStyle().bigText(ask.optString("title") + "\n" + ask.optString("text") + (why.isEmpty() ? "" : "\n\n" + why)));
            // On a locked screen only this, without the command.
            b.setVisibility(Notification.VISIBILITY_PRIVATE)
                    .setPublicVersion(new Notification.Builder(c, NEEDS).setSmallIcon(R.drawable.ic_needs).setColor(RED).setContentTitle("NEEDS YOU: " + body).setContentText("Claude waits for your OK").build());
            String id = ask.optString("id");
            boolean whole = ask.optString("text").length() <= SMALL_VIEW && ask.optString("text").indexOf('\n') < 0;
            if (!ask.optBoolean("cut")) b.addAction(answer(c, sure ? "YES, ALLOW" : "ALLOW", tab, id, body, true, sure || whole ? null : d.toString()));
            b.addAction(answer(c, "DENY", tab, id, body, false, null));
            b.addAction(new Notification.Action.Builder(null, "OPEN", open).build());
        }
        manager(c).notify(tag, ID, b.build());
    }

    /** Takes a chat's alert away, if it is of this kind: answered somewhere else, or (DONE) the chat is on the screen now. */
    static void drop(Context c, String tab, String channel) {
        String tag = tag("", tab, "");
        for (android.service.notification.StatusBarNotification n : manager(c).getActiveNotifications())
            if (tag.equals(n.getTag()) && channel.equals(n.getNotification().getChannelId())) manager(c).cancel(tag, ID);
    }

    /** A line in place of the alert, for an answer that did not arrive. */
    static void problem(Context c, String tab, String chat, String text) {
        channels(c);
        manager(c)
                .notify(
                        tag("needs", tab, ""),
                        ID,
                        new Notification.Builder(c, NEEDS)
                                .setSmallIcon(R.drawable.ic_needs)
                                .setColor(RED)
                                .setContentTitle("NOT SENT: " + chat)
                                .setContentText(text)
                                .setStyle(new Notification.BigTextStyle().bigText(text))
                                .setContentIntent(open(c, tab, ""))
                                .setAutoCancel(true)
                                .build());
    }

    private static PendingIntent open(Context c, String tab, String screen) {
        Intent i = new Intent(c, MainActivity.class).setAction("dev.phosphoros.phone.OPEN").setData(Uri.fromParts("phosphor", "open/" + tab + "/" + screen, null));
        i.putExtra("tab", tab).putExtra("screen", screen).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static Notification.Action answer(Context c, String label, String tab, String id, String chat, boolean allow, String askFirst) {
        Intent i = new Intent(c, AnswerReceiver.class).setData(Uri.fromParts("phosphor", (allow ? "allow/" : "deny/") + tab + "/" + id, null));
        i.putExtra("tab", tab).putExtra("id", id).putExtra("chat", chat).putExtra("allow", allow).putExtra("askFirst", askFirst).addFlags(Intent.FLAG_RECEIVER_FOREGROUND);
        Notification.Action.Builder b = new Notification.Action.Builder((Icon) null, label, PendingIntent.getBroadcast(c, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        // A locked phone asks for the fingerprint or code first. (The step that only shows the command answers nothing.)
        if (Build.VERSION.SDK_INT >= 31 && askFirst == null) b.setAuthenticationRequired(true);
        return b.build();
    }
}
