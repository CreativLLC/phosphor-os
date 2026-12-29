#!/usr/bin/env bash
# Builds the Phosphor-OS app for Android phones: plain Java, no Gradle, no libraries. Result: data/phone/phosphor-os.apk
# (the page /phone.html hands it to a logged-in phone). Needs a JDK (17 or newer) and the Android SDK (ANDROID_HOME) with
# "platforms;android-35" and a "build-tools" version.
#   phone/build.sh                 asks `tailscale serve status` for this PC's address and puts it in the app
#   PHOSPHOR_APP_ADDRESS=https://my-pc.my-net.ts.net phone/build.sh      another address ("none": the app asks for it)
#   OUT=/some/file.apk phone/build.sh                                    another result file
set -euo pipefail
cd "$(dirname "$0")"
SDK=${ANDROID_HOME:-$HOME/.local/share/android-sdk}
JAR=$SDK/platforms/android-35/android.jar
BT=$(find "$SDK/build-tools" -mindepth 1 -maxdepth 1 -type d 2>/dev/null | sort -V | tail -1)
[ -f "$JAR" ] && [ -n "$BT" ] || { echo "No Android SDK in $SDK. Install it, then: sdkmanager 'platforms;android-35' 'build-tools;34.0.0'" >&2; exit 1; }
OUT=${OUT:-../data/phone/phosphor-os.apk}
VERSION=$(cat VERSION)

address=${PHOSPHOR_APP_ADDRESS:-$(tailscale serve status 2>/dev/null | grep -oE 'https://[a-z0-9.-]+\.ts\.net(:[0-9]+)?' | head -1 || true)}
[ "$address" = none ] && address=
W=$(mktemp -d); trap 'rm -rf "${W:?}"' EXIT
mkdir -p "$W/assets" "$W/gen" "$W/classes" "$(dirname "$OUT")"
printf '%s\n' "$address" > "$W/assets/address.txt"

"$BT/aapt2" compile --dir res -o "$W/res.zip"
"$BT/aapt2" link -I "$JAR" --manifest AndroidManifest.xml -A "$W/assets" --java "$W/gen" \
  --min-sdk-version 29 --target-sdk-version 34 --version-code "$VERSION" --version-name "$VERSION" -o "$W/app.apk" "$W/res.zip"
find src "$W/gen" -name '*.java' -print0 | xargs -0 javac --release 11 -Xlint:-options -Xlint:-deprecation -nowarn -encoding UTF-8 -cp "$JAR" -d "$W/classes"
find "$W/classes" -name '*.class' -print0 | xargs -0 "$BT/d8" --release --min-api 29 --lib "$JAR" --output "$W"
(cd "$W" && zip -q app.apk classes.dex)
"$BT/zipalign" -f 4 "$W/app.apk" "$W/aligned.apk"

# Your own signing key, made once. Android installs an update only when it has the same key: keep data/phone/key.p12.
KEY=../data/phone/key.p12
if [ ! -f "$KEY" ]; then
  mkdir -p ../data/phone
  (umask 077; keytool -genkeypair -keystore "$KEY" -storetype PKCS12 -storepass phosphor -alias phosphor -keyalg EC -groupname secp256r1 -validity 36500 -dname CN=Phosphor-OS >/dev/null 2>&1)
fi
"$BT/apksigner" sign --ks "$KEY" --ks-pass pass:phosphor --out "$OUT" "$W/aligned.apk"
rm -f "$OUT.idsig"
printf '%s\n' "$VERSION" > "$(dirname "$OUT")/version.txt"
echo "built: $OUT, version $VERSION, $([ -n "$address" ] && echo "with this PC's address" || echo "it asks for the address")"
