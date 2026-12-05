package com.streamplus.app;

import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.WebSettings;

import androidx.core.view.WindowCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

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