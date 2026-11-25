package de.schachwaechter;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.WebView;

/** Startbildschirm: Punkte, Einstellungen, Einrichtung. */
public class MainActivity extends Activity {
    private WebView web;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setStatusBarColor(0xff16161d);
        getWindow().setNavigationBarColor(0xff16161d);
        web = WebHost.create(this, new Bridge(this));
        setContentView(web);
        web.loadUrl(WebHost.ORIGIN + "home.html");
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.evaluateJavascript("window.refresh && window.refresh()", null);
    }
}
