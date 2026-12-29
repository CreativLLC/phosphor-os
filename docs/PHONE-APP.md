# The phone app (Android)

The same page as in a phone's browser, in an app of its own. What the app adds, because a website on Android cannot do it:

- **Each kind of alert has its own sound and buzz.** NEEDS YOU is loud (two rising calls), DONE is one soft tone. Change them in SETTINGS > ALERTS > SOUNDS (Android's own page).
- **Buttons on the alert.** When Claude waits for an OK, the alert shows the command and why it asks, with ALLOW, DENY and OPEN. A command that does not fit in the small view takes two taps: ALLOW, then YES, ALLOW. A command too long for the alert has no ALLOW, only DENY and OPEN. A locked phone asks for the fingerprint or code first, and its lock screen does not show the command.
- **The alert goes away by itself** when the chat is answered on the PC (NEEDS YOU) or opened in the app (DONE).

## Install

1. On the PC: `phone/build.sh`. It needs a JDK (17 or newer) and the Android SDK (`sdkmanager "platforms;android-35" "build-tools;34.0.0"`); no Gradle, no libraries. The result is `data/phone/phosphor-os.apk` with this PC's Tailscale address in it. The app is made on your PC, for your PC: it is in no store.
2. On the phone, in the browser where you are logged in: `https://<pc>.<tailnet>.ts.net/phone.html`, or SETTINGS > ALERTS > GET THE PHONE APP. The page has the steps.
3. Turn the alerts of the browser OFF, or each alert comes twice.

A change to the page needs nothing on the phone. A change in `phone/` needs a new build: raise `phone/VERSION`, run `phone/build.sh`, and the app's SETTINGS > ALERTS shows UPDATE THE APP. Keep `data/phone/key.p12`: Android takes an update only when the same key signed it (without it: uninstall, install, log in again).

## How it works

- `phone/` is plain Java, about 60 KB built. `MainActivity`: a WebView that stays on the PC's address (other links go to the phone's browser), microphone and file picking for that address only, downloads, BACK, full-screen video, the "can't reach the PC" and address screens. https only.
- **Page and app talk over one message port** (`web/src/phoneapp.ts`), given to the top page after each load. A page inside a frame (CANVAS, LAB) never gets it. Over it: the color of the phone's bars, screen on during DICTATE, the state of the alerts, which chat to open, and VOICE OUT (an app's page has no speech of its own; `Speaker.java` uses the phone's).
- **Alerts** use the same Web Push as a browser (`server/push.ts`). `Gms.java` asks Google Play services for an address with the server's own VAPID key, so there is no Google account, project or library. `WebPush.java` decrypts on the phone: Google carries the alert and cannot read it. The way to ask Play services follows UnifiedPush's embedded FCM distributor (Apache-2.0). No Play services on the phone: no alerts, the rest works.
- The server knows the app by its user agent (`PhosphorPhone/1`). Only the app gets the OK card (`ask`) and `clear`; a PRIVATE chat's card is never sent. `POST /api/push/answer { tab, id, allow }` (login, JSON only) answers exactly the card that was shown: another id gets 409.
- Differences from the browser: no fingerprint login in the app (password once; it stays logged in), no home-screen service worker.

## Test

- `npx tsx tests/phoneapp.ts`: what the app is sent, ALLOW and DENY, and the app's Java decryption (skipped without a JDK).
- By hand on a pretend phone: an emulator with a `google_apis` image, `adb reverse tcp:<port> tcp:<port>`, and a build with `PHOSPHOR_APP_ADDRESS=http://localhost:<port> OUT=/tmp/t.apk phone/build.sh` (only then the page can be inspected from the PC). A pretend phone that was just started can hold back the first alert until its network is turned off and on.
