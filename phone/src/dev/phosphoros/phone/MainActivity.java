package dev.phosphoros.phone;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Message;
import android.provider.Settings;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The Phosphor-OS page of the owner's PC, full screen. The page is the same one a browser gets; what only an app can do
 * goes over one message port to the top page (web/src/phoneapp.ts), never to a frame inside it (CANVAS and LAB show
 * pages nobody has checked).
 */
public final class MainActivity extends Activity {
    private static final int ASK_MIC = 1, ASK_ALERTS = 2, PICK_FILES = 3;

    private Store store;
    private FrameLayout root;
    private WebView web;
    private WebView popup; // a page of the PC in its own window (LAB result, CANVAS page): BACK closes it
    private View cover; // "can't reach the PC", or the address question
    private View full; // a video in full screen
    private WebChromeClient.CustomViewCallback fullDone;
    private ValueCallback<Uri[]> picking;
    private PermissionRequest micFor;
    private WebMessagePort port;
    private Speaker speaker; // made when the page first asks for voices
    private boolean failed; // this load did not reach the PC
    private boolean signedUp; // tried since the app opened

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        store = new Store(this);
        Alerts.channels(this);
        if (store.address().startsWith("http://localhost")) WebView.setWebContentsDebuggingEnabled(true); // the tests look inside
        root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.screen));
        root.setFitsSystemWindows(true);
        setContentView(root);
        makeWeb();
        go(getIntent(), true);
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        go(i, false);
    }

    private void go(Intent i, boolean fresh) {
        String action = i == null ? null : i.getAction();
        if (store.address().isEmpty() || "dev.phosphoros.phone.ADDRESS".equals(action)) {
            askAddress("");
            return;
        }
        String tab = i == null || i.getStringExtra("tab") == null ? "" : i.getStringExtra("tab");
        String screen = i == null || i.getStringExtra("screen") == null ? "" : i.getStringExtra("screen");
        closePopup();
        if (!fresh && port != null && cover == null) {
            if (!tab.isEmpty() || !screen.isEmpty()) tell("open", "tab", tab, "screen", screen);
            return;
        }
        load(!tab.isEmpty() ? "/?tab=" + Uri.encode(tab) : screen.matches("comments|jobs|review") ? "/?" + screen : "/");
    }

    private void load(String path) {
        uncover();
        failed = false;
        web.loadUrl(store.address() + path);
    }

    // ---------------------------------------------------------------- the page

    private void makeWeb() {
        web = newWeb();
        web.setWebViewClient(
                new Client() {
                    @Override
                    public void onPageStarted(WebView v, String url, android.graphics.Bitmap icon) {
                        port = null;
                    }

                    @Override
                    public void onPageFinished(WebView v, String url) {
                        if (failed || !store.ours(Uri.parse(url))) return;
                        CookieManager.getInstance().flush();
                        String cookie = CookieManager.getInstance().getCookie(store.address());
                        if (cookie != null) store.set("cookie", cookie);
                        if ("/login.html".equals(Uri.parse(url).getPath())) return;
                        v.clearHistory(); // BACK must not lead to the login page
                        v.requestFocus();
                        connect();
                        signUp();
                    }

                    @Override
                    public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                        if (!r.isForMainFrame()) return;
                        failed = true;
                        cantReach();
                    }

                    @Override
                    public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                        recreate(); // Android took the page's memory: start it again
                        return true;
                    }
                });
        web.setWebChromeClient(new Chrome());
        root.addView(web, 0, fill());
    }

    private WebView newWeb() {
        WebView w = new WebView(this);
        w.setBackgroundColor(getColor(R.color.screen));
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportMultipleWindows(true);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setTextZoom(100); // the page has its own text size setting
        s.setUserAgentString(s.getUserAgentString() + " " + Net.AGENT);
        CookieManager.getInstance().setAcceptThirdPartyCookies(w, false);
        w.setDownloadListener((url, agent, disposition, mime, length) -> download(url, agent, disposition, mime, w));
        return w;
    }

    /** Pages of the PC stay here; everything else goes to the phone's browser or app for it. */
    private class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (!r.isForMainFrame()) return !("https".equals(u.getScheme()) || "http".equals(u.getScheme()));
            if (store.ours(u)) return false;
            outside(u);
            return true;
        }
    }

    private class Chrome extends WebChromeClient {
        @Override
        public void onPermissionRequest(PermissionRequest r) {
            boolean mic = java.util.Arrays.asList(r.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE);
            if (!mic || !store.ours(r.getOrigin())) {
                r.deny();
                return;
            }
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                r.grant(new String[] {PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                return;
            }
            micFor = r;
            requestPermissions(new String[] {Manifest.permission.RECORD_AUDIO}, ASK_MIC);
        }

        @Override
        public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams p) {
            if (picking != null) picking.onReceiveValue(null);
            picking = done;
            Intent i = p.createIntent();
            if (p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            try {
                startActivityForResult(i, PICK_FILES);
            } catch (ActivityNotFoundException e) {
                picking = null;
                return false;
            }
            return true;
        }

        @Override
        public boolean onCreateWindow(WebView v, boolean dialog, boolean gesture, Message m) {
            if (!gesture) return false;
            closePopup();
            popup = newWeb();
            popup.setVisibility(View.INVISIBLE); // shown when a page of the PC starts in it; a link to elsewhere never does
            popup.setWebViewClient(
                    new Client() {
                        @Override
                        public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) {
                            boolean gone = super.shouldOverrideUrlLoading(w, r);
                            if (gone && r.isForMainFrame() && w.getVisibility() != View.VISIBLE) w.post(MainActivity.this::closePopup);
                            return gone;
                        }

                        @Override
                        public void onPageCommitVisible(WebView w, String url) {
                            if (store.ours(Uri.parse(url))) w.setVisibility(View.VISIBLE);
                        }

                        @Override
                        public boolean onRenderProcessGone(WebView w, RenderProcessGoneDetail d) {
                            closePopup();
                            return true;
                        }
                    });
            popup.setWebChromeClient(new Chrome());
            root.addView(popup, fill());
            ((WebView.WebViewTransport) m.obj).setWebView(popup);
            m.sendToTarget();
            return true;
        }

        @Override
        public void onCloseWindow(WebView w) {
            if (w == popup) closePopup();
        }

        @Override
        public void onShowCustomView(View v, CustomViewCallback done) {
            if (full != null) onHideCustomView();
            full = v;
            fullDone = done;
            v.setBackgroundColor(Color.BLACK);
            root.addView(v, fill());
            bars(false);
        }

        @Override
        public void onHideCustomView() {
            if (full == null) return;
            root.removeView(full);
            full = null;
            if (fullDone != null) fullDone.onCustomViewHidden();
            fullDone = null;
            bars(true);
        }
    }

    private void bars(boolean show) {
        getWindow().getDecorView().setSystemUiVisibility(show ? barLook : View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }

    private void closePopup() {
        if (popup == null) return;
        root.removeView(popup);
        popup.destroy();
        popup = null;
    }

    private void outside(Uri u) {
        String s = u.getScheme() == null ? "" : u.getScheme();
        if (!s.matches("https?|mailto|tel|geo|market")) return; // no intent: or file: from a page
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "No app on this phone opens that link.", Toast.LENGTH_LONG).show();
        }
    }

    private void download(String url, String agent, String disposition, String mime, WebView from) {
        Uri u = Uri.parse(url);
        if (from == popup && popup.getVisibility() != View.VISIBLE) popup.post(this::closePopup);
        if (!store.ours(u)) {
            outside(u);
            return;
        }
        String name = URLUtil.guessFileName(url, disposition, mime);
        String asked = u.getQueryParameter("path"); // a file of the PC opened by its path (/api/localfile/raw?path=)
        if (asked != null && !asked.endsWith("/")) name = asked.substring(asked.lastIndexOf('/') + 1);
        DownloadManager.Request r = new DownloadManager.Request(u);
        r.addRequestHeader("Cookie", CookieManager.getInstance().getCookie(url));
        r.addRequestHeader("User-Agent", agent);
        r.setMimeType(mime);
        r.setTitle(name);
        r.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
        r.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
        getSystemService(DownloadManager.class).enqueue(r);
        Toast.makeText(this, "Saving " + name + ". Tap the note above to open it.", Toast.LENGTH_LONG).show();
    }

    // ---------------------------------------------------------------- the port to the page (web/src/phoneapp.ts)

    private void connect() {
        WebMessagePort[] ends = web.createWebMessageChannel();
        port = ends[0];
        port.setWebMessageCallback(
                new WebMessagePort.WebMessageCallback() {
                    @Override
                    public void onMessage(WebMessagePort p, WebMessage m) {
                        try {
                            heard(new JSONObject(m.getData()));
                        } catch (JSONException e) {
                            // not ours
                        }
                    }
                });
        web.postWebMessage(new WebMessage("phosphor-phone", new WebMessagePort[] {ends[1]}), Uri.parse(store.address()));
        state("");
    }

    private void heard(JSONObject m) {
        switch (m.optString("t")) {
            case "color":
                color(m.optString("c"));
                break;
            case "awake":
                if (m.optBoolean("on")) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                break;
            case "alerts-on":
                store.set("off", "");
                signedUp = false;
                if (!alertsAllowed() && Build.VERSION.SDK_INT >= 33 && !shouldAskInSettings()) requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, ASK_ALERTS);
                else if (!alertsAllowed()) sounds();
                else signUp();
                break;
            case "alerts-off":
                new Thread(() -> {
                            Push.signOff(store);
                            state("");
                        })
                        .start();
                break;
            case "seen":
                Alerts.drop(this, m.optString("tab"), Alerts.DONE);
                break;
            case "voices":
                if (speaker == null) speaker = new Speaker(this, m2 -> tell(m2[0], m2[1], m2[2]));
                else speaker.voices();
                break;
            case "say":
                if (speaker != null) speaker.say(m.optString("id"), m.optString("text"), m.optString("voice"), (float) m.optDouble("pitch", 1), (float) m.optDouble("rate", 1));
                break;
            case "hush":
                if (speaker != null) speaker.hush();
                break;
            case "sounds":
                sounds();
                break;
            default:
        }
    }

    private void sounds() {
        startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()));
    }

    private void tell(String type, String... pairs) {
        JSONObject o = new JSONObject();
        try {
            o.put("t", type);
            for (int i = 0; i < pairs.length; i += 2) o.put(pairs[i], pairs[i + 1]);
        } catch (JSONException e) {
            return;
        }
        runOnUiThread(() -> {
            try {
                if (port != null) port.postMessage(new WebMessage(o.toString()));
            } catch (IllegalStateException e) {
                port = null; // the page went away
            }
        });
    }

    private void state(String problem) {
        tell("state", "device", store.get("device"), "allowed", alertsAllowed() ? "1" : "", "problem", problem, "version", version());
    }

    private String version() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (PackageManager.NameNotFoundException e) {
            return "";
        }
    }

    private int barLook = 0;

    private void color(String c) {
        int v;
        try {
            v = Color.parseColor(c) | 0xFF000000;
        } catch (IllegalArgumentException e) {
            return;
        }
        root.setBackgroundColor(v);
        getWindow().setStatusBarColor(v);
        getWindow().setNavigationBarColor(v);
        boolean light = Color.luminance(v) > 0.4;
        barLook = light ? View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR : 0;
        if (full == null) bars(true);
    }

    // ---------------------------------------------------------------- alerts

    private boolean alertsAllowed() {
        return getSystemService(NotificationManager.class).areNotificationsEnabled();
    }

    /** Android stops asking after two times NO: then only its settings can turn alerts on. */
    private boolean shouldAskInSettings() {
        return Build.VERSION.SDK_INT >= 33 && !store.get("asked").isEmpty() && !shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS);
    }

    /** Once per start, when logged in: ask for alerts the first time, and tell the PC where to send them. */
    private void signUp() {
        if (signedUp || !store.get("off").isEmpty()) return;
        signedUp = true;
        if (!alertsAllowed()) {
            if (Build.VERSION.SDK_INT >= 33 && store.get("asked").isEmpty()) {
                store.set("asked", "1");
                requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, ASK_ALERTS);
            }
            return;
        }
        boolean renew = !store.get("device").isEmpty();
        new Thread(() -> {
                    try {
                        Push.signUp(this, store, renew);
                        state("");
                    } catch (Net.Refused e) {
                        if (e.status == 404) store.set("off", "1"); // REMOVE on another device: stay off until ON is pressed
                        state(e.status == 404 ? "" : e.getMessage());
                    } catch (Exception e) {
                        state(e.getMessage() == null ? e.toString() : e.getMessage());
                    }
                })
                .start();
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        boolean yes = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
        if (code == ASK_MIC && micFor != null) {
            if (yes) micFor.grant(new String[] {PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            else micFor.deny();
            micFor = null;
        } else if (code == ASK_ALERTS) {
            store.set("asked", "1");
            signedUp = false;
            if (yes) signUp();
            else state("");
        }
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code != PICK_FILES || picking == null) return;
        Uri[] got = null;
        if (result == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                got = new Uri[data.getClipData().getItemCount()];
                for (int i = 0; i < got.length; i++) got[i] = data.getClipData().getItemAt(i).getUri();
            } else got = WebChromeClient.FileChooserParams.parseResult(result, data);
        }
        picking.onReceiveValue(got);
        picking = null;
    }

    @Override
    public void onWindowFocusChanged(boolean has) {
        super.onWindowFocusChanged(has);
        if (has && cover == null && popup == null) web.requestFocus(); // the page counts as looked at only with the focus (web/src/alerts.ts)
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (port != null) state(""); // alerts may have been turned on or off in Android's settings meanwhile
    }

    @Override
    public void onBackPressed() {
        if (full != null) {
            new Chrome().onHideCustomView();
        } else if (popup != null) {
            if (popup.canGoBack()) popup.goBack();
            else closePopup();
        } else if (cover == null && web.canGoBack()) {
            web.goBack(); // the page closes its open screen (popstate)
        } else moveTaskToBack(true);
    }

    @Override
    protected void onDestroy() {
        closePopup();
        if (speaker != null) speaker.close();
        root.removeView(web);
        web.destroy();
        super.onDestroy();
    }

    // ---------------------------------------------------------------- screens of the app itself

    private void cantReach() {
        LinearLayout box = coverBox();
        box.addView(text("NO SIGNAL", 22, true));
        box.addView(text("Can't reach the PC at " + Uri.parse(store.address()).getHost() + ".\n\nIs the PC on and awake, and is Tailscale on here?", 16, false));
        box.addView(button("RETRY", () -> load("/")));
        box.addView(button("CHANGE ADDRESS", () -> askAddress("")));
        cover(box);
    }

    private void askAddress(String problem) {
        LinearLayout box = coverBox();
        box.addView(text("PHOSPHOR-OS", 22, true));
        box.addView(text("The address of your PC. On the PC, `tailscale serve status` shows it." + (problem.isEmpty() ? "" : "\n\n" + problem), 16, false));
        EditText in = new EditText(this);
        in.setText(store.address().replace("https://", ""));
        in.setHint("my-pc.my-net.ts.net");
        in.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        in.setTypeface(Typeface.MONOSPACE);
        in.setTextColor(getColor(R.color.amber));
        in.setHintTextColor(0xFF6E4C00);
        box.addView(in, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        box.addView(
                button("CONNECT", () -> {
                    String a = Store.cleanAddress(in.getText().toString());
                    if (a.isEmpty()) {
                        askAddress("That is not an https address.");
                        return;
                    }
                    if (!a.equals(store.address())) {
                        // Another PC: nothing of the old one goes to it.
                        for (String k : new String[] {"cookie", "device", "off"}) store.set(k, "");
                        signedUp = false;
                    }
                    store.set("address", a);
                    load("/");
                }));
        cover(box);
    }

    private LinearLayout coverBox() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(getColor(R.color.screen));
        int p = Math.round(28 * getResources().getDisplayMetrics().density);
        box.setPadding(p, p, p, p);
        box.setClickable(true);
        return box;
    }

    private TextView text(String s, int size, boolean bold) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(size);
        t.setTextColor(getColor(R.color.amber));
        t.setTypeface(Typeface.MONOSPACE, bold ? Typeface.BOLD : Typeface.NORMAL);
        t.setGravity(Gravity.CENTER);
        t.setPadding(0, 0, 0, Math.round(20 * getResources().getDisplayMetrics().density));
        return t;
    }

    private Button button(String label, Runnable go) {
        Button b = new Button(this);
        b.setText(label);
        b.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
        b.setOnClickListener(v -> go.run());
        return b;
    }

    private void cover(View v) {
        uncover();
        cover = v;
        root.addView(v, fill());
    }

    private void uncover() {
        if (cover != null) root.removeView(cover);
        cover = null;
    }

    private static FrameLayout.LayoutParams fill() {
        return new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
    }
}
