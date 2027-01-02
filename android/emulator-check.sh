#!/usr/bin/env bash
# Opens the app on a running emulator and checks that the website shows full screen inside it.
# usage: emulator-check.sh <apk> <folder for pictures>
set -uo pipefail
APK=$1; OUT=$2; PKG=com.alfrzoilm.app; SITE=https://alfrzo-ilm.onrender.com; mkdir -p "$OUT"
shot() { echo "== $1: $(adb shell dumpsys activity activities | grep -m1 topResumed)"; adb exec-out screencap -p > "$OUT/$1.png";
  # a small copy in the log, to look at without downloading
  echo "PIC $1"; python3 -c 'import sys,io;from PIL import Image;i=Image.open(sys.argv[1]).convert("RGB");i.thumbnail((400,900));i.save(sys.stdout.buffer,"JPEG",quality=65)' "$OUT/$1.png" | base64 -w 4000; echo "END $1"; adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb exec-out cat /sdcard/ui.xml > "$OUT/$1.xml" 2>/dev/null; }

curl -s -o /dev/null -m 90 "$SITE/"       # the free server sleeps: wake it, so the app is what is measured
adb shell dumpsys package com.android.chrome | grep -m1 versionName | tee "$OUT/chrome.txt"
# no welcome pages of Chrome; the emulator's debug build is not in the site's link file, so that one check is set aside
adb shell "echo 'chrome --disable-fre --no-first-run --no-default-browser-check --disable-digital-asset-link-verification-for-url=\"$SITE\"' > /data/local/tmp/chrome-command-line"
adb shell am set-debug-app --persistent com.android.chrome
adb shell am force-stop com.android.chrome

adb install -r "$APK" || exit 1
adb logcat -c
adb shell am start -W -n $PKG/.LauncherActivity | tee "$OUT/start.txt"
sleep 4;  shot 1-start
if adb logcat -d | grep -A12 "FATAL EXCEPTION" | grep -q "$PKG"; then echo "::error::the app crashed"; adb logcat -d | grep "AndroidRuntime" | head -30; exit 1; fi
sleep 25; shot 2-home
adb shell input swipe 540 1700 540 600 300; sleep 4; shot 3-scrolled
adb shell am start -a android.intent.action.VIEW -d "$SITE/quran" -p $PKG; sleep 14; shot 4-quran
adb shell dumpsys activity activities | grep -E "ResumedActivity|topResumed" | tee "$OUT/top.txt"
adb logcat -d > "$OUT/logcat.txt"; grep -E "FATAL EXCEPTION|TWALauncher|TrustedWeb|AndroidRuntime|DEBUG   :|am_crash|$PKG|Force finishing|has died" "$OUT/logcat.txt" | tail -60 | tee "$OUT/log.txt"

grep -A3 "FATAL EXCEPTION" "$OUT/logcat.txt" | grep -q "$PKG" && { echo "::error::the app crashed"; cat "$OUT/log.txt"; exit 1; }
grep -qE "chrome|$PKG" "$OUT/top.txt" || { echo "::error::the app is not in front"; exit 1; }
if grep -q "url_bar" "$OUT/2-home.xml"; then echo "::error::the address bar is showing"; exit 1; fi
echo "the app opens the site full screen"
