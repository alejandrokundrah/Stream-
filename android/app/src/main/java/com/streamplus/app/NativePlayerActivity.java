package com.streamplus.app;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.TextView;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.PlayerView;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;

/**
 * Full-screen ExoPlayer (Media3) used by the Cinema skin's "native player" option. It plays a
 * direct HTTP(S) / HLS / DASH url that a Stremio-style add-on returned, with optional add-on
 * subtitles and request headers, and hands the watched position back to the web app on exit.
 */
@androidx.annotation.OptIn(markerClass = UnstableApi.class)
public class NativePlayerActivity extends Activity {

    public static final String EXTRA_URL = "url";
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_START_MS = "startMs";
    public static final String EXTRA_HEADERS = "headers";
    public static final String EXTRA_SUBTITLES = "subtitles";
    public static final String RESULT_POSITION_MS = "positionMs";
    public static final String RESULT_DURATION_MS = "durationMs";
    public static final String RESULT_ERROR = "error";

    private ExoPlayer player;
    private PlayerView playerView;
    private String errorMessage;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(Color.BLACK));

        Intent intent = getIntent();
        String url = intent.getStringExtra(EXTRA_URL);
        if (url == null || url.isEmpty()) {
            finish();
            return;
        }

        Map<String, String> headers = new HashMap<>();
        try {
            JSONObject json = new JSONObject(intent.getStringExtra(EXTRA_HEADERS) == null ? "{}" : intent.getStringExtra(EXTRA_HEADERS));
            Iterator<String> keys = json.keys();
            while (keys.hasNext()) {
                String key = keys.next();
                headers.put(key, json.optString(key));
            }
        } catch (JSONException ignored) {
            // Bad headers: play without them.
        }

        DefaultHttpDataSource.Factory dataSource = new DefaultHttpDataSource.Factory()
                .setAllowCrossProtocolRedirects(true)
                .setDefaultRequestProperties(headers);

        MediaItem.Builder item = new MediaItem.Builder().setUri(Uri.parse(url));
        String title = intent.getStringExtra(EXTRA_TITLE);
        if (title != null) {
            item.setMediaMetadata(new androidx.media3.common.MediaMetadata.Builder().setTitle(title).build());
        }
        List<MediaItem.SubtitleConfiguration> subtitles = new ArrayList<>();
        try {
            JSONArray array = new JSONArray(intent.getStringExtra(EXTRA_SUBTITLES) == null ? "[]" : intent.getStringExtra(EXTRA_SUBTITLES));
            for (int i = 0; i < array.length(); i++) {
                JSONObject sub = array.getJSONObject(i);
                String subUrl = sub.optString("url", "");
                if (subUrl.isEmpty()) continue;
                String mime = subUrl.toLowerCase().contains(".vtt") ? MimeTypes.TEXT_VTT : MimeTypes.APPLICATION_SUBRIP;
                subtitles.add(new MediaItem.SubtitleConfiguration.Builder(Uri.parse(subUrl))
                        .setMimeType(mime)
                        .setLanguage(sub.optString("lang", null))
                        .setLabel(sub.optString("label", sub.optString("lang", "Subtitle")))
                        .build());
            }
        } catch (JSONException ignored) {
            // Bad subtitle list: play without subtitles.
        }
        if (!subtitles.isEmpty()) item.setSubtitleConfigurations(subtitles);

        player = new ExoPlayer.Builder(this)
                .setMediaSourceFactory(new DefaultMediaSourceFactory(dataSource))
                .build();
        player.addListener(new Player.Listener() {
            @Override
            public void onPlayerError(PlaybackException error) {
                errorMessage = error.getMessage() == null ? "Playback failed" : error.getMessage();
                finishWithResult();
            }

            @Override
            public void onPlaybackStateChanged(int state) {
                if (state == Player.STATE_ENDED) finishWithResult();
            }
        });

        playerView = new PlayerView(this);
        playerView.setPlayer(player);
        playerView.setShowSubtitleButton(true);
        playerView.setKeepScreenOn(true);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        root.addView(playerView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        TextView close = new TextView(this);
        close.setText("✕");
        close.setTextColor(Color.WHITE);
        close.setTextSize(20);
        close.setGravity(Gravity.CENTER);
        close.setBackgroundColor(0x66000000);
        close.setOnClickListener(v -> finishWithResult());
        int size = (int) (48 * getResources().getDisplayMetrics().density);
        FrameLayout.LayoutParams closeParams = new FrameLayout.LayoutParams(size, size, Gravity.TOP | Gravity.START);
        int margin = (int) (16 * getResources().getDisplayMetrics().density);
        closeParams.setMargins(margin, margin, 0, 0);
        root.addView(close, closeParams);
        // The close button follows the controller: visible only while the controls are.
        playerView.setControllerVisibilityListener((PlayerView.ControllerVisibilityListener) visibility ->
                close.setVisibility(visibility == View.VISIBLE ? View.VISIBLE : View.GONE));

        setContentView(root);
        hideSystemBars();

        player.setMediaItem(item.build());
        long startMs = intent.getLongExtra(EXTRA_START_MS, 0L);
        if (startMs > 0) player.seekTo(startMs);
        player.prepare();
        player.setPlayWhenReady(true);
    }

    private void hideSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        controller.hide(WindowInsetsCompat.Type.systemBars());
        controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }

    @Override
    public void onBackPressed() {
        finishWithResult();
    }

    private boolean finishing = false;

    private void finishWithResult() {
        if (finishing) return;
        finishing = true;
        Intent result = new Intent();
        if (player != null) {
            result.putExtra(RESULT_POSITION_MS, Math.max(0L, player.getCurrentPosition()));
            long duration = player.getDuration();
            result.putExtra(RESULT_DURATION_MS, duration < 0 ? 0L : duration);
        }
        if (errorMessage != null) result.putExtra(RESULT_ERROR, errorMessage);
        setResult(RESULT_OK, result);
        finish();
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (player != null) player.pause();
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        if (player != null) {
            player.release();
            player = null;
        }
    }
}
