package de.schachwaechter;

import android.content.Context;
import android.content.SharedPreferences;

/** Gemeinsamer Zustand: Intervall, verbrauchte Zeit, Sperre. */
final class Prefs {
    private final SharedPreferences sp;

    Prefs(Context c) { sp = c.getSharedPreferences("schachwaechter", Context.MODE_PRIVATE); }

    int intervalMin() { return sp.getInt("intervalMin", 5); }
    void setIntervalMin(int v) { sp.edit().putInt("intervalMin", Math.max(1, Math.min(120, v))).apply(); }

    long usedMs() { return sp.getLong("usedMs", 0); }
    void setUsedMs(long v) { sp.edit().putLong("usedMs", v).apply(); }

    boolean locked() { return sp.getBoolean("locked", false); }
    void setLocked(boolean v) { sp.edit().putBoolean("locked", v).apply(); }

    boolean enabled() { return sp.getBoolean("enabled", true); }
    void setEnabled(boolean v) { sp.edit().putBoolean("enabled", v).apply(); }

    boolean blockReels() { return sp.getBoolean("blockReels", true); }
    void setBlockReels(boolean v) { sp.edit().putBoolean("blockReels", v).apply(); }

    void unlock() { sp.edit().putBoolean("locked", false).putLong("usedMs", 0).apply(); }
}
