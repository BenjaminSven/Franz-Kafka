package de.schachwaechter;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;
import android.webkit.JavascriptInterface;

/** Wird im JavaScript als window.Android angeboten. */
public class Bridge {
    private final Activity activity;
    private final Prefs prefs;

    Bridge(Activity a) { activity = a; prefs = new Prefs(a); }

    @JavascriptInterface public int getIntervalMin() { return prefs.intervalMin(); }
    @JavascriptInterface public void setIntervalMin(int v) { prefs.setIntervalMin(v); }
    @JavascriptInterface public boolean isEnabled() { return prefs.enabled(); }
    @JavascriptInterface public void setEnabled(boolean v) { prefs.setEnabled(v); }
    @JavascriptInterface public boolean isBlockReels() { return prefs.blockReels(); }
    @JavascriptInterface public void setBlockReels(boolean v) { prefs.setBlockReels(v); }
    @JavascriptInterface public boolean isLocked() { return prefs.locked(); }
    @JavascriptInterface public int getUsedSeconds() { return (int) (prefs.usedMs() / 1000); }

    /** Aufgabe richtig gelöst: Sperre aufheben und zurück zu Instagram. */
    @JavascriptInterface public void unlock() {
        prefs.unlock();
        activity.runOnUiThread(new Runnable() {
            @Override public void run() { if (activity instanceof PuzzleActivity) activity.finish(); }
        });
    }

    @JavascriptInterface public boolean isServiceOn() {
        String list = Settings.Secure.getString(activity.getContentResolver(),
                Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        if (list == null) return false;
        String me = new ComponentName(activity, WatchService.class).flattenToString();
        String meShort = new ComponentName(activity, WatchService.class).flattenToShortString();
        for (String s : list.split(":")) if (s.equalsIgnoreCase(me) || s.equalsIgnoreCase(meShort)) return true;
        return false;
    }

    @JavascriptInterface public void openAccessibilitySettings() {
        start(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS));
    }

    @JavascriptInterface public void openAppInfo() {
        start(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:" + activity.getPackageName())));
    }

    @JavascriptInterface public void train() {
        Intent i = new Intent(activity, PuzzleActivity.class);
        i.putExtra("mode", "train");
        start(i);
    }

    private void start(final Intent i) {
        activity.runOnUiThread(new Runnable() {
            @Override public void run() {
                try { activity.startActivity(i); } catch (Exception ignored) { }
            }
        });
    }
}
