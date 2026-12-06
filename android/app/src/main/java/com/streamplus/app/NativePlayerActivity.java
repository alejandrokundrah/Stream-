package com.streamplus.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.PlaybackParameters;
import androidx.media3.common.TrackSelectionOverride;
import androidx.media3.common.TrackSelectionParameters;
import androidx.media3.common.Tracks;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.datasource.HttpDataSource;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.PlayerView;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Full-screen ExoPlayer (Media3) used by the Cinema skin's "native player" option. It plays a
 * direct HTTP(S) / HLS / DASH / local-file url that a Stremio-style add-on (or a download) gave
 * it, with optional subtitles and request headers, and hands the watched position back to the
 * web app on exit.
 *
 * When it cannot play a stream and the plugin allows it ({@link NativePlayerArgs#allowMpvFallback}),
 * it closes with {@link NativePlayerArgs#RESULT_RETRY_WITH_MPV} so the same stream is opened in
 * libmpv, which handles the codecs and containers that the device's decoders refuse.
 */
@androidx.annotation.OptIn(markerClass = UnstableApi.class)
public class NativePlayerActivity extends Activity {

    private ExoPlayer player;
    private PlayerView playerView;
    private NativePlayerArgs args;
    private DefaultHttpDataSource.Factory dataSourceFactory;
    private MediaItem mediaItem;
    private SkipOverlay skipOverlay;
    private PlayerControls controls;
    private int speedIndex = 2;
    private int fitIndex = 0;
    private SharedPreferences prefs;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private String errorMessage;
    private boolean playNext = false;
    private boolean retryWithMpv = false;
    private boolean userAgentRetried = false;
    private boolean finishing = false;

    private static final float[] SPEEDS = {0.5f, 0.75f, 1f, 1.25f, 1.5f, 2f};
    private static final String[] FIT_LABELS = {"Fit", "Fill", "Zoom"};
    private static final int[] FIT_MODES = {
        androidx.media3.ui.AspectRatioFrameLayout.RESIZE_MODE_FIT,
        androidx.media3.ui.AspectRatioFrameLayout.RESIZE_MODE_ZOOM,
        androidx.media3.ui.AspectRatioFrameLayout.RESIZE_MODE_FILL
    };

    private final Runnable ticker = new Runnable() {
        @Override
        public void run() {
            if (skipOverlay != null) skipOverlay.tick();
            if (controls != null) controls.update();
            handler.postDelayed(this, 500);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setRequestedOrientation(android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(Color.BLACK));

        args = NativePlayerArgs.from(getIntent());
        if (!args.isValid()) {
            finish();
            return;
        }
        prefs = getSharedPreferences("native_player", MODE_PRIVATE);

        // A torrent started on this device answers only once it has found peers: wait longer.
        boolean local = args.url.startsWith("http://127.0.0.1");
        dataSourceFactory = new DefaultHttpDataSource.Factory()
                .setAllowCrossProtocolRedirects(true)
                .setConnectTimeoutMs(local ? 60_000 : 15_000)
                .setReadTimeoutMs(local ? 120_000 : 30_000)
                .setUserAgent(args.userAgent())
                .setDefaultRequestProperties(args.headersWithoutUserAgent());

        mediaItem = buildMediaItem();

        // Decoders: prefer the device's hardware codecs, fall back to any other decoder that can
        // take over when one fails to initialise.
        DefaultRenderersFactory renderers = new DefaultRenderersFactory(this)
                .setExtensionRendererMode(DefaultRenderersFactory.EXTENSION_RENDERER_MODE_ON)
                .setEnableDecoderFallback(true);

        // A longer buffer rides out slow hosts; keeping some played video lets small seeks
        // backwards stay instant.
        DefaultLoadControl loadControl = new DefaultLoadControl.Builder()
                .setBufferDurationsMs(30_000, 90_000, 3_000, 8_000)
                .setBackBuffer(30_000, true)
                .setPrioritizeTimeOverSizeThresholds(true)
                .build();

        player = new ExoPlayer.Builder(this, renderers)
                .setMediaSourceFactory(new DefaultMediaSourceFactory(dataSourceFactory)
                        // Live channels hiccup: ask again more often before giving up on a segment.
                        .setLoadErrorHandlingPolicy(new DefaultLoadErrorHandlingPolicy(8)))
                .setLoadControl(loadControl)
                .setAudioAttributes(new AudioAttributes.Builder()
                        .setUsage(C.USAGE_MEDIA)
                        .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
                        .build(), true)
                .setHandleAudioBecomingNoisy(true)
                .build();

        TrackSelectionParameters.Builder tsp = player.getTrackSelectionParameters().buildUpon();
        String savedAudio = prefs.getString("audioLang", null);
        String savedText = prefs.getString("textLang", null);
        if (savedAudio != null) tsp.setPreferredAudioLanguage(savedAudio);
        if ("off".equals(savedText)) {
            tsp.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true);
        } else if (savedText != null) {
            tsp.setPreferredTextLanguage(savedText);
        }
        player.setTrackSelectionParameters(tsp.build());

        player.addListener(new Player.Listener() {
            @Override
            public void onTracksChanged(Tracks tracks) {
                rememberTracks(tracks);
            }

            @Override
            public void onPlayerError(PlaybackException error) {
                handlePlayerError(error);
            }

            @Override
            public void onPlaybackStateChanged(int state) {
                if (state == Player.STATE_ENDED) finishWithResult();
                if (controls != null) controls.update();
            }
        });

        playerView = new PlayerView(this);
        playerView.setPlayer(player);
        // The app's own controls (PlayerControls) replace the stock ones.
        playerView.setUseController(false);
        playerView.setKeepScreenOn(true);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        root.addView(playerView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        skipOverlay = new SkipOverlay(this, root, args, new SkipOverlay.Host() {
            @Override
            public long positionMs() {
                return player == null ? 0L : Math.max(0L, player.getCurrentPosition());
            }

            @Override
            public long durationMs() {
                return player == null ? 0L : player.getDuration();
            }

            @Override
            public void seekToMs(long positionMs) {
                if (player != null) player.seekTo(positionMs);
            }

            @Override
            public void onPlayNext() {
                playNext = true;
                finishWithResult();
            }
        });

        controls = new PlayerControls(this, root, args.title, new PlayerControls.Host() {
            @Override
            public boolean isPlaying() {
                return player != null && player.getPlayWhenReady()
                        && player.getPlaybackState() != Player.STATE_ENDED;
            }

            @Override
            public boolean isLoading() {
                return player != null && player.getPlayWhenReady()
                        && (player.getPlaybackState() == Player.STATE_BUFFERING
                                || player.getPlaybackState() == Player.STATE_IDLE);
            }

            @Override
            public long positionMs() {
                return player == null ? 0L : Math.max(0L, player.getCurrentPosition());
            }

            @Override
            public long durationMs() {
                long duration = player == null ? 0L : player.getDuration();
                return duration < 0 ? 0L : duration;
            }

            @Override
            public void togglePause() {
                if (player == null) return;
                player.setPlayWhenReady(!player.getPlayWhenReady());
                controls.update();
            }

            @Override
            public void seekToMs(long positionMs) {
                if (player != null) player.seekTo(positionMs);
            }

            @Override
            public void close() {
                finishWithResult();
            }

            @Override
            public void chooseTracks(boolean subtitles) {
                showTrackDialog(subtitles);
            }

            @Override
            public String cycleSpeed() {
                speedIndex = (speedIndex + 1) % SPEEDS.length;
                if (player != null) player.setPlaybackParameters(new PlaybackParameters(SPEEDS[speedIndex]));
                return SPEEDS[speedIndex] + "×";
            }

            @Override
            public String cycleFit() {
                fitIndex = (fitIndex + 1) % FIT_MODES.length;
                playerView.setResizeMode(FIT_MODES[fitIndex]);
                return FIT_LABELS[fitIndex];
            }
        });

        if (skipOverlay != null) skipOverlay.bringToFront();
        setContentView(root);
        hideSystemBars();

        player.setMediaItem(mediaItem);
        if (args.startMs > 0) player.seekTo(args.startMs);
        player.prepare();
        player.setPlayWhenReady(true);
        handler.post(ticker);
    }

    private MediaItem buildMediaItem() {
        MediaItem.Builder item = new MediaItem.Builder().setUri(Uri.parse(args.url));
        String lower = args.url.toLowerCase();
        // Add-on links often have no file extension, so say what an adaptive stream is.
        if (lower.contains(".m3u8")) {
            item.setMimeType(MimeTypes.APPLICATION_M3U8);
        } else if (lower.contains(".mpd")) {
            item.setMimeType(MimeTypes.APPLICATION_MPD);
        } else if (lower.contains(".ism")) {
            item.setMimeType(MimeTypes.APPLICATION_SS);
        }
        // Live channels: stay a little further behind the live edge and never speed up to catch
        // it, which is what makes a shaky channel buffer over and over.
        item.setLiveConfiguration(new MediaItem.LiveConfiguration.Builder()
                .setTargetOffsetMs(15_000)
                .setMinOffsetMs(8_000)
                .setMaxOffsetMs(45_000)
                .setMinPlaybackSpeed(1f)
                .setMaxPlaybackSpeed(1f)
                .build());
        if (args.title != null) {
            item.setMediaMetadata(new MediaMetadata.Builder().setTitle(args.title).build());
        }
        List<MediaItem.SubtitleConfiguration> subtitles = new ArrayList<>();
        for (NativePlayerArgs.Subtitle sub : args.subtitles) {
            String subLower = sub.url.toLowerCase();
            String mime;
            if (subLower.contains(".vtt")) {
                mime = MimeTypes.TEXT_VTT;
            } else if (subLower.contains(".ass") || subLower.contains(".ssa")) {
                mime = MimeTypes.TEXT_SSA;
            } else {
                mime = MimeTypes.APPLICATION_SUBRIP;
            }
            subtitles.add(new MediaItem.SubtitleConfiguration.Builder(Uri.parse(sub.url))
                    .setMimeType(mime)
                    .setLanguage(sub.lang)
                    .setLabel(sub.label)
                    .build());
        }
        if (!subtitles.isEmpty()) item.setSubtitleConfigurations(subtitles);
        return item.build();
    }

    private int liveRetries = 0;

    private void handlePlayerError(PlaybackException error) {
        // Fell too far behind a live stream: jump back to its live edge.
        if (error.errorCode == PlaybackException.ERROR_CODE_BEHIND_LIVE_WINDOW) {
            player.seekToDefaultPosition();
            player.prepare();
            return;
        }
        // A dropped connection on a channel is usually brief: try again a few times first.
        boolean network = error.errorCode == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_FAILED
                || error.errorCode == PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT;
        if (network && liveRetries < 3) {
            liveRetries++;
            handler.postDelayed(() -> {
                if (player == null) return;
                player.setMediaItem(mediaItem, Math.max(0L, args.startMs));
                player.prepare();
                player.setPlayWhenReady(true);
            }, 1500L * liveRetries);
            return;
        }
        int status = httpStatus(error);
        // A host that turns away the browser user agent often accepts a plain player one.
        if (!userAgentRetried && args.customUserAgent() == null && NativePlayerArgs.isUserAgentRejection(status)) {
            userAgentRetried = true;
            long position = Math.max(0L, player.getCurrentPosition());
            dataSourceFactory.setUserAgent(NativePlayerArgs.FALLBACK_USER_AGENT);
            player.setMediaItem(mediaItem, position);
            player.prepare();
            player.setPlayWhenReady(true);
            return;
        }
        errorMessage = error.getMessage() == null ? "Playback failed" : error.getMessage();
        // libmpv copes with many codecs and containers that ExoPlayer refuses on this device.
        retryWithMpv = args.allowMpvFallback;
        finishWithResult();
    }

    private static int httpStatus(Throwable error) {
        Throwable cause = error;
        while (cause != null) {
            if (cause instanceof HttpDataSource.InvalidResponseCodeException) {
                return ((HttpDataSource.InvalidResponseCodeException) cause).responseCode;
            }
            cause = cause.getCause();
        }
        return -1;
    }

    private void showTrackDialog(final boolean subtitles) {
        if (player == null) return;
        final int type = subtitles ? C.TRACK_TYPE_TEXT : C.TRACK_TYPE_AUDIO;
        final List<Tracks.Group> groups = new ArrayList<>();
        final List<Integer> indexes = new ArrayList<>();
        final List<String> labels = new ArrayList<>();
        boolean textOff = player.getTrackSelectionParameters().disabledTrackTypes.contains(C.TRACK_TYPE_TEXT);
        int checked = subtitles && !textOff ? -1 : 0;
        if (subtitles) {
            groups.add(null);
            indexes.add(-1);
            labels.add("Off");
        }
        for (Tracks.Group group : player.getCurrentTracks().getGroups()) {
            if (group.getType() != type) continue;
            for (int i = 0; i < group.length; i++) {
                if (!group.isTrackSupported(i)) continue;
                androidx.media3.common.Format format = group.getTrackFormat(i);
                String name = format.label;
                if (name == null || name.isEmpty()) {
                    if (format.language != null && !"und".equals(format.language)) {
                        name = new Locale(format.language).getDisplayLanguage();
                    }
                }
                if (name == null || name.isEmpty()) name = (subtitles ? "Subtitles " : "Audio ") + (labels.size() + 1);
                if (!subtitles && format.channelCount > 2) name += " · " + format.channelCount + " ch";
                if (group.isTrackSelected(i) && !(subtitles && textOff)) checked = labels.size();
                groups.add(group);
                indexes.add(i);
                labels.add(name);
            }
        }
        if (labels.isEmpty() || (labels.size() == 1 && subtitles)) {
            labels.clear();
            labels.add(subtitles ? "No subtitles in this video" : "No other audio");
            checked = -1;
        }
        controls.hold();
        new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                .setTitle(subtitles ? "Subtitles" : "Audio")
                .setSingleChoiceItems(labels.toArray(new String[0]), checked, (dialog, which) -> {
                    dialog.dismiss();
                    if (which >= groups.size() || player == null) return;
                    TrackSelectionParameters.Builder builder = player.getTrackSelectionParameters().buildUpon();
                    Tracks.Group group = groups.get(which);
                    if (group == null) {
                        builder.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true);
                    } else {
                        builder.setTrackTypeDisabled(type, false)
                                .setOverrideForType(new TrackSelectionOverride(
                                        group.getMediaTrackGroup(), indexes.get(which)));
                    }
                    player.setTrackSelectionParameters(builder.build());
                })
                .setOnDismissListener(dialog -> {
                    if (controls != null) controls.scheduleHide();
                    hideSystemBars();
                })
                .show();
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (controls != null && controls.onKey(event)) return true;
        return super.dispatchKeyEvent(event);
    }

    private void rememberTracks(Tracks tracks) {
        SharedPreferences.Editor edit = prefs.edit();
        boolean textDisabled = player != null
                && player.getTrackSelectionParameters().disabledTrackTypes.contains(C.TRACK_TYPE_TEXT);
        String text = textDisabled ? "off" : null;
        String audio = null;
        for (Tracks.Group group : tracks.getGroups()) {
            if (!group.isSelected() || group.length == 0) continue;
            String lang = group.getTrackFormat(0).language;
            if (lang == null || "und".equals(lang)) continue;
            if (group.getType() == C.TRACK_TYPE_AUDIO) audio = lang;
            if (group.getType() == C.TRACK_TYPE_TEXT && !textDisabled) text = lang;
        }
        if (audio != null) edit.putString("audioLang", audio);
        if (text != null) edit.putString("textLang", text);
        edit.apply();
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

    private void finishWithResult() {
        if (finishing) return;
        finishing = true;
        Intent result = new Intent();
        if (player != null) {
            result.putExtra(NativePlayerArgs.RESULT_POSITION_MS, Math.max(0L, player.getCurrentPosition()));
            long duration = player.getDuration();
            result.putExtra(NativePlayerArgs.RESULT_DURATION_MS, duration < 0 ? 0L : duration);
        }
        if (errorMessage != null) result.putExtra(NativePlayerArgs.RESULT_ERROR, errorMessage);
        result.putExtra(NativePlayerArgs.RESULT_PLAY_NEXT, playNext);
        result.putExtra(NativePlayerArgs.RESULT_RETRY_WITH_MPV, retryWithMpv);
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
        handler.removeCallbacks(ticker);
        if (player != null) {
            player.release();
            player = null;
        }
    }
}
