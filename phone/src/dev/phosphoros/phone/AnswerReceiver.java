package dev.phosphoros.phone;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import org.json.JSONObject;

/** ALLOW or DENY on an alert: tell the PC. */
public final class AnswerReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent in) {
        String tab = in.getStringExtra("tab");
        String chat = in.getStringExtra("chat");
        String askFirst = in.getStringExtra("askFirst");
        if (askFirst != null) {
            try {
                Alerts.show(c, new JSONObject(askFirst), true);
            } catch (org.json.JSONException e) {
                // made by show(): cannot happen
            }
            return;
        }
        PendingResult result = goAsync();
        new Thread(
                        () -> {
                            try {
                                JSONObject b = new JSONObject().put("tab", tab).put("id", in.getStringExtra("id")).put("allow", in.getBooleanExtra("allow", false));
                                Alerts.manager(c).cancel(Alerts.tag("needs", tab, ""), 1); // before the answer: the chat's next question may come right after it
                                Net.call(new Store(c), "/api/push/answer", b);
                            } catch (Net.Refused e) {
                                Alerts.problem(c, tab, chat, e.status == 409 ? "That question is already closed." : e.status == 401 ? "Log in again in the app." : e.getMessage());
                            } catch (Exception e) {
                                Alerts.problem(c, tab, chat, "The PC did not answer. Is Tailscale on? Tap to open the chat.");
                            } finally {
                                result.finish();
                            }
                        })
                .start();
    }
}
