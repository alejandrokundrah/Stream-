package com.streamplus.app;

import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.WebSettings;

import android.view.View;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private String insetsJs;

    private void injectInsets() {
        if (insetsJs == null || getBridge() == null || getBridge().getWebView() == null) return;
        getBridge().getWebView().evaluateJavascript(insetsJs, null);
    }

    @Override
    public void onResume() {
        super.onResume();
        injectInsets();
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ImmersiveModePlugin.class);
        registerPlugin(BackgroundAudioPlugin.class);
        registerPlugin(NativePlayerPlugin.class);
        registerPlugin(DownloadsPlugin.class);
        registerPlugin(TorrentEnginePlugin.class);
        super.onCreate(savedInstanceState);

        // Draw behind the status and navigation bars so the webview owns the
        // whole display. The player hides those bars for true fullscreen.
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);

        // Tell the page how tall the status bar, navigation bar and cutout are, so the header
        // and bottom bar sit inside them on every phone (Galaxy S23 Ultra included) instead of
        // relying on the WebView to report env(safe-area-inset-*).
        final View root = getWindow().getDecorView();
        ViewCompat.setOnApplyWindowInsetsListener(root, (view, insets) -> {
            Insets bars = insets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            float density = getResources().getDisplayMetrics().density;
            String js = "(function(){var s=document.documentElement.style;"
                    + "s.setProperty('--safe-area-inset-top','" + Math.round(bars.top / density) + "px');"
                    + "s.setProperty('--safe-area-inset-bottom','" + Math.round(bars.bottom / density) + "px');"
                    + "s.setProperty('--safe-area-inset-left','" + Math.round(bars.left / density) + "px');"
                    + "s.setProperty('--safe-area-inset-right','" + Math.round(bars.right / density) + "px');})();";
            insetsJs = js;
            injectInsets();
            // The page may still be loading when the first insets arrive; apply again shortly after.
            for (int delay : new int[] {400, 1500, 4000}) {
                view.postDelayed(this::injectInsets, delay);
            }
            return ViewCompat.onApplyWindowInsets(view, insets);
        });
        ViewCompat.requestApplyInsets(root);

        // Android WebView drops third-party cookies unless this is turned on. The
        // video embeds run in cross-site iframes that need their own session
        // cookie before the stream starts, so without this they load a frame that
        // never plays.
        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(getBridge().getWebView(), true);

        applyMobileUserAgent();

        // JavaScript, DOM storage, gesture-free media playback and mixed content
        // are left as Capacitor enables them in Bridge#onCreate; restating them
        // here would only create a second place to keep in sync.
    }

    /**
     * Presents the WebView as regular mobile Chrome instead of as an embedded
     * WebView.
     *
     * A number of stream providers refuse to play inside an Android WebView and
     * render "Remove sandbox attributes on the iframe tag" instead. The wording is
     * a red herring: our player iframe carries no sandbox attribute, and the
     * provider rejects the environment, not the markup. The giveaway is the user
     * agent, which the system WebView brands with a "; wv" token and a
     * "Version/4.0" segment that real Chrome never sends.
     *
     * Stripping both tokens leaves an honest user agent for this device - the
     * Android version, model and Chrome build stay real, so nothing about the
     * stream request is misrepresented. Setting this after super.onCreate still
     * covers every remote load, because the app itself is served from the local
     * asset bundle and the providers only load once a stream is picked.
     */
    private void applyMobileUserAgent() {
        WebSettings settings = getBridge().getWebView().getSettings();
        String patched = settings.getUserAgentString()
                .replace("; wv", "")
                .replace("Version/4.0 ", "");
        if (!patched.equals(settings.getUserAgentString())) {
            settings.setUserAgentString(patched);
        }
    }
}