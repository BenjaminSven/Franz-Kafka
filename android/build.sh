#!/usr/bin/env bash
# Baut die Android-App (APK) ohne Android Studio / Android-SDK.
# Benötigt: Java (JDK 17+), Python 3, curl, zip. Alles Weitere wird von Maven Central geladen.
set -euo pipefail
cd "$(dirname "$0")"
ROOT=$(pwd)
OUT="$ROOT/build"
CACHE="$ROOT/.tools"
M=https://repo1.maven.org/maven2
mkdir -p "$CACHE" "$OUT"

fetch() { [ -f "$CACHE/$2" ] || curl -fL --retry 3 -o "$CACHE/$2" "$M/$1"; }
fetch org/robolectric/android-all/14-robolectric-10818077/android-all-14-robolectric-10818077.jar android-all.jar
fetch com/jakewharton/android/repackaged/dalvik-dx/16.0.1/dalvik-dx-16.0.1.jar dx.jar
fetch com/android/tools/build/apksig/2.3.0/apksig-2.3.0.jar apksig.jar

rm -rf "$OUT/classes" "$OUT/apk" && mkdir -p "$OUT/classes" "$OUT/apk/assets/web/lib"

echo "1/5 Java kompilieren"
javac -nowarn --release 8 -classpath "$CACHE/android-all.jar" -Xlint:-options \
  -d "$OUT/classes" $(find src/main/java -name '*.java')

echo "2/5 Dex erzeugen"
java -cp "$CACHE/dx.jar" com.android.dx.command.Main --dex --min-sdk-version=26 --output="$OUT/apk/classes.dex" "$OUT/classes"

echo "3/5 Manifest + Assets"
python3 buildtools/axml.py src/main/AndroidManifest.xml "$OUT/apk/AndroidManifest.xml"
EXT="$ROOT/../extension"
cp "$EXT"/puzzle.html "$EXT"/puzzle.js "$EXT"/puzzle.css "$EXT"/store.js "$EXT"/pieces.css "$EXT"/puzzles.json "$OUT/apk/assets/web/"
cp "$EXT"/lib/chess.js "$OUT/apk/assets/web/lib/"
cp "$EXT"/board-brown.png "$OUT/apk/assets/web/"
mkdir -p "$OUT/apk/assets/web/sounds" && cp "$EXT"/sounds/*.mp3 "$OUT/apk/assets/web/sounds/"
cp src/main/assets-android/* "$OUT/apk/assets/web/"

echo "4/5 APK packen"
rm -f "$OUT/unsigned.apk"
(cd "$OUT/apk" && zip -qr -X "$OUT/unsigned.apk" AndroidManifest.xml classes.dex assets)

echo "5/5 Signieren"
KS="$ROOT/schachwaechter.keystore"
if [ ! -f "$KS" ]; then
  keytool -genkeypair -keystore "$KS" -storetype PKCS12 -storepass schachwaechter -alias schach \
    -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Schach-Waechter" >/dev/null 2>&1
fi
javac -nowarn -cp "$CACHE/apksig.jar" -d "$OUT" buildtools/Sign.java
java --add-exports java.base/sun.security.x509=ALL-UNNAMED --add-exports java.base/sun.security.pkcs=ALL-UNNAMED --add-exports java.base/sun.security.util=ALL-UNNAMED \
  -cp "$OUT:$CACHE/apksig.jar" Sign "$KS" schachwaechter schach "$OUT/unsigned.apk" "$ROOT/Schach-Waechter.apk"
echo "Fertig: $ROOT/Schach-Waechter.apk"
