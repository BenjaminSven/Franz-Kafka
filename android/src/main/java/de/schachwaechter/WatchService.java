package de.schachwaechter;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.AccessibilityServiceInfo;
import android.content.Context;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.view.accessibility.AccessibilityEvent;
import android.view.inputmethod.InputMethodInfo;
import android.view.inputmethod.InputMethodManager;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Bedienungshilfe-Dienst: erkennt, welche App im Vordergrund ist.
 * Liest keine Inhalte, nur den Paketnamen der geöffneten App.
 */
public class WatchService extends AccessibilityService {
    /** Instagram und Instagram Lite */
    static boolean isInstagram(String pkg) {
        return "com.instagram.android".equals(pkg) || "com.instagram.lite".equals(pkg);
    }
    private static final long TICK_MS = 2000;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Set<String> ignored = new HashSet<String>();
    private Prefs prefs;
    private PowerManager power;
    private String current = "";
    private boolean ticking = false;
    private long lastTick = 0;
    private long lastLaunch = 0;

    private final Runnable tick = new Runnable() {
        @Override public void run() {
            if (!isInstagram(current)) { ticking = false; return; }
            onTick();
            handler.postDelayed(this, TICK_MS);
        }
    };

    @Override
    protected void onServiceConnected() {
        prefs = new Prefs(this);
        power = (PowerManager) getSystemService(Context.POWER_SERVICE);
        AccessibilityServiceInfo info = new AccessibilityServiceInfo();
        info.eventTypes = AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED;
        info.feedbackType = AccessibilityServiceInfo.FEEDBACK_GENERIC;
        info.notificationTimeout = 200;
        setServiceInfo(info);

        ignored.add("com.android.systemui");
        ignored.add("android");
        try {
            InputMethodManager imm = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
            List<InputMethodInfo> list = imm.getEnabledInputMethodList();
            for (InputMethodInfo i : list) ignored.add(i.getPackageName());
        } catch (Exception ignoredEx) { /* egal */ }
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event == null || event.getEventType() != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return;
        CharSequence p = event.getPackageName();
        if (p == null) return;
        String pkg = p.toString();
        if (ignored.contains(pkg)) return; // Tastatur, Benachrichtigungsleiste …
        current = pkg;
        if (isInstagram(pkg)) {
            if (prefs != null && prefs.enabled() && prefs.locked()) launchPuzzle();
            if (!ticking) {
                ticking = true;
                lastTick = SystemClock.elapsedRealtime();
                handler.postDelayed(tick, TICK_MS);
            }
        }
    }

    private void onTick() {
        long now = SystemClock.elapsedRealtime();
        long dt = Math.min(now - lastTick, 5000);
        lastTick = now;
        if (prefs == null || !prefs.enabled()) return;
        if (power != null && !power.isInteractive()) return; // Bildschirm aus
        if (prefs.locked()) { launchPuzzle(); return; }
        long used = prefs.usedMs() + dt;
        if (used >= prefs.intervalMin() * 60_000L) {
            prefs.setUsedMs(0);
            prefs.setLocked(true);
            launchPuzzle();
        } else {
            prefs.setUsedMs(used);
        }
    }

    private void launchPuzzle() {
        long now = SystemClock.elapsedRealtime();
        if (now - lastLaunch < 1500) return;
        lastLaunch = now;
        Intent i = new Intent(this, PuzzleActivity.class);
        i.putExtra("mode", "lock");
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        startActivity(i);
    }

    @Override public void onInterrupt() { }
}
