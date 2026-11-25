package de.schachwaechter;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.webkit.WebView;

/** Zeigt die Schachaufgabe. Im Sperr-Modus kommt man nur durch Lösen zurück zu Instagram. */
public class PuzzleActivity extends Activity {
    private WebView web;
    private String mode = "train";
    private Prefs prefs;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        prefs = new Prefs(this);
        getWindow().setStatusBarColor(0xff16161d);
        getWindow().setNavigationBarColor(0xff16161d);
        web = WebHost.create(this, new Bridge(this));
        setContentView(web);
        load(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String m = intent.getStringExtra("mode");
        if (m != null && !m.equals(mode)) load(intent); // sonst laufende Aufgabe behalten
    }

    private void load(Intent intent) {
        String m = intent.getStringExtra("mode");
        mode = "lock".equals(m) ? "lock" : "train";
        web.loadUrl(WebHost.ORIGIN + "puzzle.html?mode=" + mode);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if ("lock".equals(mode) && !prefs.locked()) finish();
    }

    @Override
    public void onBackPressed() {
        if ("lock".equals(mode) && prefs.locked()) {
            // Zurück zu Instagram geht nicht – stattdessen zum Startbildschirm.
            Intent home = new Intent(Intent.ACTION_MAIN);
            home.addCategory(Intent.CATEGORY_HOME);
            home.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(home);
        } else {
            super.onBackPressed();
        }
    }
}
