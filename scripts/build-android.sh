#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
sdk="${ANDROID_SDK_ROOT:-${ANDROID_HOME:-}}"
: "${sdk:?Defina ANDROID_SDK_ROOT para o Android SDK}"
: "${TERRALUME_SIGNING_KEYSTORE:?Defina o caminho do keystore de assinatura}"
: "${TERRALUME_SIGNING_PASS_FILE:?Defina o caminho do arquivo de senha}"
alias="${TERRALUME_SIGNING_ALIAS:-terralume}"
tools="$sdk/build-tools/35.0.0"
jar="$sdk/platforms/android-35/android.jar"
for dependency in "$jar" "$tools/aapt2" "$tools/d8" "$tools/zipalign" "$tools/apksigner"; do
  if [[ ! -f "$dependency" ]]; then printf 'Dependência ausente: %s\n' "$dependency" >&2; exit 1; fi
done
out="$(pwd)/android/build"
apk="$(pwd)/android/dist/Terralume-Offline.apk"
mkdir -p "$out/classes" "$out/dex" "$(dirname "$apk")"
npm run build:offline
"$tools/aapt2" compile --dir android/res -o "$out/res.zip"
# Android uses a virtual HTTPS origin backed by these assets.
"$tools/aapt2" link -I "$jar" --manifest android/AndroidManifest.xml -o "$out/assets.apk" -A "$out/assets" "$out/res.zip"
javac --release 8 -cp "$jar" -d "$out/classes" android/src/io/github/abelcandy2/terralume/offline/TerralumeActivity.java
jar cf "$out/code.jar" -C "$out/classes" .
"$tools/d8" --lib "$jar" --min-api 26 --output "$out/dex" "$out/code.jar"
(cd "$out/dex" && zip -q "$out/assets.apk" classes.dex)
"$tools/zipalign" -f -p 4 "$out/assets.apk" "$out/aligned.apk"
"$tools/apksigner" sign --ks "$TERRALUME_SIGNING_KEYSTORE" --ks-key-alias "$alias" \
  --ks-pass "file:$TERRALUME_SIGNING_PASS_FILE" \
  --v4-signing-enabled false --out "$apk" "$out/aligned.apk"
"$tools/apksigner" verify "$apk"
printf 'APK: %s\n' "$apk"
