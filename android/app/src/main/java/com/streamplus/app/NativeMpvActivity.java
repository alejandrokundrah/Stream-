package com.streamplus.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.StateListDrawable;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.text.TextUtils;
import android.util.Log;
import android.util.TypedValue;
import android.view.GestureDetector;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.Surface;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import android.view.View;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.SeekBar;
import android.widget.TextView;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import is.xyz.mpv.MPV;
import is.xyz.mpv.MPVNode;
import is.xyz.mpv.Utils;

import org.json.JSONObject;

import java.io.File;
import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Full-screen libmpv player (the same engine and setup Nuvio uses), the counterpart of
 * {@link NativePlayerActivity}. mpv plays almost any codec or container (AC-3/DTS audio, MKV with
 * styled subtitles, odd HLS) that ExoPlayer cannot decode on some devices. libmpv only draws the
 * video, so this screen has its own controls: tap to show them, double-tap the sides to skip 10
 * seconds, and a TV remote's arrows, centre and media keys work too.
 *
 * It reads the same launch extras and returns the same results as the ExoPlayer screen.
 */
public class NativeMpvActivity extends Activity
        implements MPV.EventObserver, MPV.LogObserver, SurfaceHolder.Callback {

    private static final String TAG = "StreamMpv";
    private static final String VIDEO_OUTPUT = "gpu-next";
    private static final Pattern HTTP_ERROR = Pattern.compile("HTTP error (\\d{3})", Pattern.CASE_INSENSITIVE);
    private static final float[] SPEEDS = {0.5f, 0.75f, 1f, 1.25f, 1.5f, 2f};
    private static final String[] ASPECT_LABELS = {"Fit", "Fill", "Zoom"};
    private static final double[] ASPECT_PANSCAN = {0.0, 1.0, 0.5};
    private static final long CONTROLS_HIDE_MS = 4000L;

    private static final class Track {
        final int id;
        final String label;
        final String lang;
        final boolean selected;

        Track(int id, String label, String lang, boolean selected) {
            this.id = id;
            this.label = label;
            this.lang = lang;
            this.selected = selected;
        }
    }

    private NativePlayerArgs args;
    private SharedPreferences prefs;
    private MPV mpv;
    private ExecutorService mpvThread;
    private final AtomicBoolean released = new AtomicBoolean(false);
    private final Handler handler = new Handler(Looper.getMainLooper());

    // Playback state: written on mpv's threads, read by the UI.
    private volatile boolean paused = true;
    private volatile boolean pausedForCache = false;
    private volatile boolean seeking = false;
    private volatile boolean fileLoaded = false;
    private volatile double positionSec = 0.0;
    private volatile double durationSec = 0.0;
    private volatile int lastHttpStatus = -1;
    private volatile List<Track> audioTracks = new ArrayList<>();
    private volatile List<Track> subtitleTracks = new ArrayList<>();

    // Touched only on the mpv thread.
    private boolean started = false;
    private boolean surfaceAttached = false;
    private ParcelFileDescriptor contentFd;

    // Touched only on the main thread.
    private String userAgent;
    private boolean userAgentRetried = false;
    private boolean finishing = false;
    private boolean playNext = false;
    private boolean userSeeking = false;
    private String errorMessage;
    private int speedIndex = 2;
    private int aspectIndex = 0;

    private AudioManager audioManager;
    private AudioManager.OnAudioFocusChangeListener focusListener;

    private FrameLayout root;
    private SurfaceView surfaceView;
    private ProgressBar spinner;
    private View controls;
    private TextView playButton;
    private TextView timeText;
    private TextView durationText;
    private SeekBar seekBar;
    private TextView speedButton;
    private TextView aspectButton;
    private SkipOverlay skipOverlay;
    private GestureDetector gestures;

    private final Runnable hideControls = () -> setControlsVisible(false);
    private final Runnable ticker = new Runnable() {
        @Override
        public void run() {
            updateUi();
            if (skipOverlay != null) skipOverlay.tick();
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
        userAgent = args.userAgent();

        buildUi();
        setContentView(root);
        hideSystemBars();

        mpvThread = Executors.newSingleThreadExecutor(runnable -> {
            Thread thread = new Thread(runnable, "StreamMpv");
            thread.setDaemon(true);
            return thread;
        });
        try {
            Utils.INSTANCE.copyAssets(this);
            mpv = new MPV(this, getFilesDir().getPath(), getCacheDir().getPath());
            configureMpv();
        } catch (Throwable error) {
            Log.e(TAG, "libmpv failed to start", error);
            errorMessage = "The mpv player could not start";
            finishWithResult();
            return;
        }
        mpv.addObserver(this);
        mpv.addLogObserver(this);
        observeProperties();
        surfaceView.getHolder().addCallback(this);
        requestAudioFocus();
        setControlsVisible(true);
        handler.post(ticker);
    }

    // ---------------------------------------------------------------- libmpv setup

    /** The options Nuvio starts libmpv with, for a phone or TV streaming over the network. */
    private void configureMpv() {
        mpv.setOptionString("vo", VIDEO_OUTPUT);
        mpv.command("apply-profile", "fast");
        mpv.setOptionString("hwdec", "auto");
        mpv.setOptionString("msg-level", "all=warn");
        mpv.setOptionString("user-agent", userAgent);
        // Android has no youtube-dl, so mpv's fallback to it can only fail and bury the real error.
        mpv.setOptionString("ytdl", "no");
        mpv.setOptionString("tls-verify", "yes");
        mpv.setOptionString("tls-ca-file", getFilesDir().getPath() + "/cacert.pem");
        int cacheBytes = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1 ? 64 * 1024 * 1024 : 32 * 1024 * 1024;
        mpv.setOptionString("demuxer-max-bytes", String.valueOf(cacheBytes));
        mpv.setOptionString("demuxer-max-back-bytes", String.valueOf(cacheBytes));
        // Live channels: read well ahead and reconnect by itself when the host drops the link.
        mpv.setOptionString("cache", "yes");
        mpv.setOptionString("cache-secs", "60");
        mpv.setOptionString("demuxer-readahead-secs", "30");
        mpv.setOptionString("network-timeout", "30");
        mpv.setOptionString("stream-lavf-o", "reconnect=1,reconnect_streamed=1,reconnect_delay_max=5");
        mpv.setOptionString("volume-max", "100");
        mpv.setOptionString("vd-lavc-film-grain", "cpu");
        mpv.setOptionString("sub-ass-override", "no");
        mpv.setPropertyBoolean("keep-open", true);
        mpv.setPropertyBoolean("input-default-bindings", true);
        mpv.setPropertyBoolean("audio-fallback-to-null", true);
        String audioLang = prefs.getString("mpvAudioLang", null);
        String textLang = prefs.getString("mpvTextLang", null);
        if (audioLang != null) mpv.setOptionString("alang", audioLang);
        if ("off".equals(textLang)) {
            mpv.setOptionString("sid", "no");
        } else if (textLang != null) {
            mpv.setOptionString("slang", textLang);
        }
        mpv.setOptionString("force-window", "no");
        // Keep libmpv alive after an end-file error so the user-agent retry can load again.
        mpv.setOptionString("idle", "yes");
    }

    private void observeProperties() {
        mpv.observeProperty("pause", MPV.mpvFormat.MPV_FORMAT_FLAG);
        mpv.observeProperty("paused-for-cache", MPV.mpvFormat.MPV_FORMAT_FLAG);
        mpv.observeProperty("eof-reached", MPV.mpvFormat.MPV_FORMAT_FLAG);
        mpv.observeProperty("seeking", MPV.mpvFormat.MPV_FORMAT_FLAG);
        mpv.observeProperty("duration", MPV.mpvFormat.MPV_FORMAT_DOUBLE);
        mpv.observeProperty("time-pos", MPV.mpvFormat.MPV_FORMAT_DOUBLE);
        mpv.observeProperty("track-list", MPV.mpvFormat.MPV_FORMAT_NODE);
    }

    /** Runs [task] on the single thread that talks to libmpv. */
    private void postMpv(Runnable task) {
        if (released.get() || mpvThread == null) return;
        try {
            mpvThread.execute(() -> {
                if (released.get()) return;
                try {
                    task.run();
                } catch (Throwable error) {
                    Log.w(TAG, "libmpv call failed", error);
                }
            });
        } catch (RejectedExecutionException ignored) {
            // Shutting down.
        }
    }

    private void loadNow(long startMs) {
        lastHttpStatus = -1;
        fileLoaded = false;
        applyHeaders();
        mpv.setPropertyString("aid", "auto");
        String source = resolveSource(args.url);
        if (startMs > 0) {
            mpv.command("loadfile", source, "replace", "-1",
                    String.format(Locale.US, "start=+%.3f", startMs / 1000.0));
        } else {
            mpv.command("loadfile", source, "replace");
        }
        mpv.setPropertyBoolean("pause", false);
    }

    private void applyHeaders() {
        mpv.setPropertyString("user-agent", userAgent);
        List<String> parts = new ArrayList<>();
        List<String> keys = new ArrayList<>(args.headersWithoutUserAgent().keySet());
        java.util.Collections.sort(keys, String.CASE_INSENSITIVE_ORDER);
        for (String key : keys) {
            String value = args.headersWithoutUserAgent().get(key);
            parts.add((key + ": " + value).replace("\\", "\\\\").replace(",", "\\,"));
        }
        mpv.setPropertyString("http-header-fields", TextUtils.join(",", parts));
    }

    /** Downloads are file: or content: uris; mpv wants a path (or an open descriptor). */
    private String resolveSource(String url) {
        try {
            if (url.regionMatches(true, 0, "file:", 0, 5)) {
                return new File(URI.create(url)).getAbsolutePath();
            }
            if (url.regionMatches(true, 0, "content:", 0, 8)) {
                contentFd = getContentResolver().openFileDescriptor(Uri.parse(url), "r");
                if (contentFd != null) {
                    String path = Utils.INSTANCE.findRealPath(contentFd.getFd());
                    return path != null ? path : "fd://" + contentFd.getFd();
                }
            }
        } catch (Exception error) {
            Log.w(TAG, "Could not resolve local source", error);
        }
        return url;
    }

    // ---------------------------------------------------------------- libmpv events

    @Override
    public void eventProperty(String property) {
        // The property became unavailable (between files); keep the last values.
    }

    @Override
    public void eventProperty(String property, long value) {
    }

    @Override
    public void eventProperty(String property, String value) {
    }

    @Override
    public void eventProperty(String property, boolean value) {
        switch (property) {
            case "pause":
                paused = value;
                break;
            case "paused-for-cache":
                pausedForCache = value;
                break;
            case "seeking":
                seeking = value;
                break;
            case "eof-reached":
                // keep-open holds the last frame instead of ending, so the end is detected here.
                if (value && fileLoaded && durationSec > 0) runOnUiThread(this::finishWithResult);
                break;
            default:
                break;
        }
    }

    @Override
    public void eventProperty(String property, double value) {
        if ("time-pos".equals(property)) {
            positionSec = value;
        } else if ("duration".equals(property)) {
            durationSec = value;
        }
    }

    @Override
    public void eventProperty(String property, MPVNode value) {
        if ("track-list".equals(property)) postMpv(this::refreshTracks);
    }

    @Override
    public void event(int eventId, MPVNode data) {
        if (eventId == MPV.mpvEvent.MPV_EVENT_START_FILE) {
            fileLoaded = false;
        } else if (eventId == MPV.mpvEvent.MPV_EVENT_FILE_LOADED) {
            fileLoaded = true;
            postMpv(() -> {
                addExternalSubtitles();
                refreshTracks();
            });
        } else if (eventId == MPV.mpvEvent.MPV_EVENT_END_FILE) {
            onEndFile(data);
        }
    }

    @Override
    public void logMessage(String prefix, int level, String text) {
        Matcher matcher = HTTP_ERROR.matcher(text);
        if (matcher.find()) {
            try {
                lastHttpStatus = Integer.parseInt(matcher.group(1));
            } catch (NumberFormatException ignored) {
                // Not a status code after all.
            }
        }
        if (level <= MPV.mpvLogLevel.MPV_LOG_LEVEL_ERROR) Log.w(TAG, prefix + ": " + text);
    }

    private void onEndFile(MPVNode data) {
        String reason = null;
        String fileError = null;
        try {
            JSONObject json = new JSONObject(data.toJson());
            reason = json.optString("reason", null);
            fileError = json.optString("file_error", null);
        } catch (Exception ignored) {
            // Unreadable event: treated as a normal end below.
        }
        if (!"error".equalsIgnoreCase(reason)) return;
        final int status = lastHttpStatus;
        final String detail = fileError;
        runOnUiThread(() -> handleFileError(status, detail));
    }

    private void handleFileError(int httpStatus, String detail) {
        if (finishing || released.get()) return;
        // A host that turns away the browser user agent often accepts a plain player one.
        if (!userAgentRetried && args.customUserAgent() == null && NativePlayerArgs.isUserAgentRejection(httpStatus)) {
            userAgentRetried = true;
            userAgent = NativePlayerArgs.FALLBACK_USER_AGENT;
            final long resumeMs = positionSec > 0 ? (long) (positionSec * 1000) : args.startMs;
            postMpv(() -> loadNow(resumeMs));
            return;
        }
        if (httpStatus > 0) {
            errorMessage = "The server answered with HTTP " + httpStatus;
        } else if (detail != null && !detail.isEmpty()) {
            errorMessage = "Playback failed: " + detail;
        } else {
            errorMessage = "Playback failed";
        }
        finishWithResult();
    }

    private void addExternalSubtitles() {
        for (int i = 0; i < args.subtitles.size(); i++) {
            NativePlayerArgs.Subtitle sub = args.subtitles.get(i);
            String flag = i == 0 ? "auto" : "cached";
            if (sub.lang != null && !sub.lang.isEmpty()) {
                mpv.command("sub-add", sub.url, flag, sub.label, sub.lang);
            } else {
                mpv.command("sub-add", sub.url, flag, sub.label);
            }
        }
    }

    /** Reads the audio and subtitle tracks of the loaded file (on the mpv thread). */
    private void refreshTracks() {
        List<Track> audio = new ArrayList<>();
        List<Track> subs = new ArrayList<>();
        Integer count = mpv.getPropertyInt("track-list/count");
        for (int i = 0; count != null && i < count; i++) {
            String base = "track-list/" + i + "/";
            String type = mpv.getPropertyString(base + "type");
            Integer id = mpv.getPropertyInt(base + "id");
            if (type == null || id == null) continue;
            if (!"audio".equals(type) && !"sub".equals(type)) continue;
            String title = mpv.getPropertyString(base + "title");
            String lang = mpv.getPropertyString(base + "lang");
            String codec = mpv.getPropertyString(base + "codec");
            Boolean selected = mpv.getPropertyBoolean(base + "selected");
            List<Track> target = "audio".equals(type) ? audio : subs;
            String label = trackLabel(title, lang, codec, target.size() + 1);
            target.add(new Track(id, label, lang, selected != null && selected));
        }
        audioTracks = audio;
        subtitleTracks = subs;
    }

    private static String trackLabel(String title, String lang, String codec, int number) {
        StringBuilder label = new StringBuilder();
        if (lang != null && !lang.isEmpty()) {
            String name = new Locale(lang).getDisplayLanguage();
            label.append(name == null || name.isEmpty() ? lang : name);
        }
        if (title != null && !title.isEmpty() && label.indexOf(title) < 0) {
            if (label.length() > 0) label.append(" – ");
            label.append(title);
        }
        if (label.length() == 0) label.append("Track ").append(number);
        if (codec != null && !codec.isEmpty()) label.append(" (").append(codec).append(")");
        return label.toString();
    }

    // ---------------------------------------------------------------- surface

    @Override
    public void surfaceCreated(SurfaceHolder holder) {
        final Surface surface = holder.getSurface();
        postMpv(() -> {
            mpv.attachSurface(surface);
            surfaceAttached = true;
            mpv.setOptionString("force-window", "yes");
            mpv.setPropertyString("vo", VIDEO_OUTPUT);
            if (!started) {
                started = true;
                loadNow(args.startMs);
            }
        });
    }

    @Override
    public void surfaceChanged(SurfaceHolder holder, int format, int width, int height) {
        postMpv(() -> mpv.setPropertyString("android-surface-size", width + "x" + height));
    }

    @Override
    public void surfaceDestroyed(SurfaceHolder holder) {
        // The surface is gone as soon as this returns, so libmpv must let go of it first.
        if (released.get() || mpvThread == null) return;
        try {
            Future<?> detached = mpvThread.submit(this::detachSurface);
            detached.get(2, TimeUnit.SECONDS);
        } catch (Exception ignored) {
            // Timed out or shutting down; nothing more to do here.
        }
    }

    private void detachSurface() {
        if (!surfaceAttached) return;
        surfaceAttached = false;
        try {
            mpv.setPropertyString("vo", "null");
            mpv.setPropertyString("force-window", "no");
        } catch (Throwable error) {
            Log.w(TAG, "Could not stop video output", error);
        } finally {
            mpv.detachSurface();
        }
    }

    // ---------------------------------------------------------------- controls

    private void setPaused(boolean value) {
        paused = value;
        postMpv(() -> mpv.setPropertyBoolean("pause", value));
        updateUi();
        if (value) {
            handler.removeCallbacks(hideControls);
        } else {
            scheduleHide();
        }
    }

    private void togglePause() {
        setPaused(!paused);
    }

    private void seekToMs(long positionMs) {
        final double seconds = Math.max(0, positionMs) / 1000.0;
        positionSec = seconds;
        postMpv(() -> mpv.command("seek", String.valueOf(seconds), "absolute"));
    }

    private void seekByMs(long offsetMs) {
        final double seconds = offsetMs / 1000.0;
        positionSec = Math.max(0.0, positionSec + seconds);
        postMpv(() -> mpv.command("seek", String.valueOf(seconds), "relative"));
    }

    private void setControlsVisible(boolean visible) {
        if (controls == null) return;
        controls.setVisibility(visible ? View.VISIBLE : View.GONE);
        handler.removeCallbacks(hideControls);
        if (visible) {
            scheduleHide();
            if (playButton != null && !playButton.hasFocus()) playButton.requestFocus();
        }
    }

    private void scheduleHide() {
        handler.removeCallbacks(hideControls);
        if (!paused && !userSeeking) handler.postDelayed(hideControls, CONTROLS_HIDE_MS);
    }

    private boolean controlsShown() {
        return controls != null && controls.getVisibility() == View.VISIBLE;
    }

    private void updateUi() {
        if (controls == null) return;
        long positionMs = (long) (positionSec * 1000);
        long durationMs = (long) (durationSec * 1000);
        if (!userSeeking) {
            seekBar.setProgress(durationMs > 0 ? (int) Math.min(1000, positionMs * 1000 / durationMs) : 0);
            timeText.setText(formatTime(positionMs));
        }
        durationText.setText(formatTime(durationMs));
        playButton.setText(paused ? "▶" : "❚❚");
        boolean loading = !fileLoaded || pausedForCache || seeking;
        spinner.setVisibility(loading && !paused ? View.VISIBLE : View.GONE);
    }

    private static String formatTime(long ms) {
        long total = Math.max(0, ms) / 1000;
        long hours = total / 3600;
        long minutes = (total % 3600) / 60;
        long seconds = total % 60;
        return hours > 0
                ? String.format(Locale.US, "%d:%02d:%02d", hours, minutes, seconds)
                : String.format(Locale.US, "%d:%02d", minutes, seconds);
    }

    private void cycleSpeed() {
        speedIndex = (speedIndex + 1) % SPEEDS.length;
        final double speed = SPEEDS[speedIndex];
        speedButton.setText(SPEEDS[speedIndex] + "×");
        postMpv(() -> mpv.setPropertyDouble("speed", speed));
        scheduleHide();
    }

    private void cycleAspect() {
        aspectIndex = (aspectIndex + 1) % ASPECT_LABELS.length;
        final double panscan = ASPECT_PANSCAN[aspectIndex];
        aspectButton.setText(ASPECT_LABELS[aspectIndex]);
        postMpv(() -> {
            mpv.setPropertyDouble("panscan", panscan);
            mpv.setPropertyString("video-aspect-override", "no");
        });
        scheduleHide();
    }

    private void showTrackDialog(final boolean subtitles) {
        final List<Track> tracks = subtitles ? subtitleTracks : audioTracks;
        List<String> labels = new ArrayList<>();
        int checked = 0;
        if (subtitles) labels.add("Off");
        for (int i = 0; i < tracks.size(); i++) {
            labels.add(tracks.get(i).label);
            if (tracks.get(i).selected) checked = i + (subtitles ? 1 : 0);
        }
        if (labels.isEmpty()) return;
        handler.removeCallbacks(hideControls);
        new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                .setTitle(subtitles ? "Subtitles" : "Audio")
                .setSingleChoiceItems(labels.toArray(new String[0]), checked, (dialog, which) -> {
                    int index = subtitles ? which - 1 : which;
                    chooseTrack(subtitles, index < 0 ? null : tracks.get(index));
                    dialog.dismiss();
                })
                .setOnDismissListener(dialog -> scheduleHide())
                .show();
    }

    private void chooseTrack(boolean subtitles, Track track) {
        final String property = subtitles ? "sid" : "aid";
        SharedPreferences.Editor edit = prefs.edit();
        if (track == null) {
            postMpv(() -> mpv.setPropertyString(property, "no"));
            edit.putString("mpvTextLang", "off");
        } else {
            final int id = track.id;
            postMpv(() -> mpv.setPropertyInt(property, id));
            if (track.lang != null && !track.lang.isEmpty()) {
                edit.putString(subtitles ? "mpvTextLang" : "mpvAudioLang", track.lang);
            }
        }
        edit.apply();
        postMpv(this::refreshTracks);
    }

    // ---------------------------------------------------------------- audio focus

    private void requestAudioFocus() {
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        if (audioManager == null) return;
        focusListener = change -> {
            if (change == AudioManager.AUDIOFOCUS_LOSS || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
                runOnUiThread(() -> setPaused(true));
            }
        };
        audioManager.requestAudioFocus(focusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);
    }

    // ---------------------------------------------------------------- layout

    private int dp(int value) {
        return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics());
    }

    private Drawable shape(int color, boolean oval) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(color);
        if (oval) {
            drawable.setShape(GradientDrawable.OVAL);
        } else {
            drawable.setCornerRadius(dp(40));
        }
        return drawable;
    }

    /** Dim by default, brighter when pressed or focused (a TV remote's focus shows on it). */
    private Drawable buttonBackground(boolean oval) {
        StateListDrawable states = new StateListDrawable();
        states.addState(new int[] {android.R.attr.state_focused}, shape(0xFFFFFFFF, oval));
        states.addState(new int[] {android.R.attr.state_pressed}, shape(0x66FFFFFF, oval));
        states.addState(new int[] {}, shape(0x2EFFFFFF, oval));
        return states;
    }

    /** The play button is white with a black glyph, like the app's own. */
    private Drawable playBackground() {
        StateListDrawable states = new StateListDrawable();
        states.addState(new int[] {android.R.attr.state_pressed}, shape(0xCCFFFFFF, true));
        states.addState(new int[] {}, shape(0xFFFFFFFF, true));
        return states;
    }

    private TextView button(String text, int sizeSp, boolean oval, View.OnClickListener onClick) {
        TextView view = new TextView(this);
        view.setText(text);
        view.setTextColor(Color.WHITE);
        view.setTextSize(sizeSp);
        view.setGravity(Gravity.CENTER);
        view.setBackground(buttonBackground(oval));
        view.setClickable(true);
        view.setFocusable(true);
        view.setOnClickListener(v -> {
            onClick.onClick(v);
            if (controlsShown()) scheduleHide();
        });
        return view;
    }

    private void buildUi() {
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);

        surfaceView = new SurfaceView(this);
        root.addView(surfaceView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        final View tapLayer = new View(this);
        tapLayer.setClickable(true);
        root.addView(tapLayer, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        spinner = new ProgressBar(this);
        root.addView(spinner, new FrameLayout.LayoutParams(dp(56), dp(56), Gravity.CENTER));

        FrameLayout overlay = new FrameLayout(this);
        overlay.setBackgroundColor(0x80000000);
        controls = overlay;
        root.addView(overlay, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        // Top: close and the title.
        LinearLayout top = new LinearLayout(this);
        top.setOrientation(LinearLayout.HORIZONTAL);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setPadding(dp(16), dp(16), dp(16), 0);
        TextView close = button("✕", 18, true, v -> finishWithResult());
        top.addView(close, new LinearLayout.LayoutParams(dp(48), dp(48)));
        TextView title = new TextView(this);
        title.setText(args.title == null ? "" : args.title);
        title.setTextColor(Color.WHITE);
        title.setTextSize(16);
        title.setSingleLine(true);
        title.setEllipsize(TextUtils.TruncateAt.END);
        LinearLayout.LayoutParams titleParams =
                new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        titleParams.setMargins(dp(16), 0, 0, 0);
        top.addView(title, titleParams);
        overlay.addView(top, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.TOP));

        // Middle: back 10 seconds, play/pause, forward 10 seconds.
        LinearLayout middle = new LinearLayout(this);
        middle.setOrientation(LinearLayout.HORIZONTAL);
        middle.setGravity(Gravity.CENTER);
        TextView back = button("−10", 16, true, v -> seekByMs(-10_000));
        playButton = button("▶", 26, true, v -> togglePause());
        playButton.setTextColor(Color.BLACK);
        playButton.setBackground(playBackground());
        TextView forward = button("+10", 16, true, v -> seekByMs(10_000));
        LinearLayout.LayoutParams small = new LinearLayout.LayoutParams(dp(56), dp(56));
        LinearLayout.LayoutParams big = new LinearLayout.LayoutParams(dp(72), dp(72));
        small.setMargins(dp(24), 0, dp(24), 0);
        big.setMargins(dp(24), 0, dp(24), 0);
        middle.addView(back, small);
        middle.addView(playButton, big);
        middle.addView(forward, small);
        overlay.addView(middle, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.CENTER));

        // Bottom: seek bar with times, then the track and display options.
        LinearLayout bottom = new LinearLayout(this);
        bottom.setOrientation(LinearLayout.VERTICAL);
        bottom.setPadding(dp(24), 0, dp(24), dp(16));

        LinearLayout seekRow = new LinearLayout(this);
        seekRow.setOrientation(LinearLayout.HORIZONTAL);
        seekRow.setGravity(Gravity.CENTER_VERTICAL);
        timeText = label("0:00");
        durationText = label("0:00");
        seekBar = new SeekBar(this);
        seekBar.setMax(1000);
        seekBar.setFocusable(true);
        PlayerControls.style(this, seekBar);
        seekBar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override
            public void onProgressChanged(SeekBar bar, int progress, boolean fromUser) {
                if (fromUser) timeText.setText(formatTime((long) (durationSec * 1000) * progress / 1000));
            }

            @Override
            public void onStartTrackingTouch(SeekBar bar) {
                userSeeking = true;
                handler.removeCallbacks(hideControls);
            }

            @Override
            public void onStopTrackingTouch(SeekBar bar) {
                userSeeking = false;
                seekToMs((long) (durationSec * 1000) * bar.getProgress() / 1000);
                scheduleHide();
            }
        });
        seekRow.addView(timeText);
        seekRow.addView(seekBar, new LinearLayout.LayoutParams(0, dp(28), 1f));
        seekRow.addView(durationText);
        bottom.addView(seekRow);

        LinearLayout options = new LinearLayout(this);
        options.setOrientation(LinearLayout.HORIZONTAL);
        options.setGravity(Gravity.END);
        TextView audio = pill("Audio", v -> showTrackDialog(false));
        TextView subs = pill("Subtitles", v -> showTrackDialog(true));
        speedButton = pill(SPEEDS[speedIndex] + "×", v -> cycleSpeed());
        aspectButton = pill(ASPECT_LABELS[aspectIndex], v -> cycleAspect());
        options.addView(audio, pillParams());
        options.addView(subs, pillParams());
        options.addView(speedButton, pillParams());
        options.addView(aspectButton, pillParams());
        bottom.addView(options);
        overlay.addView(bottom, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM));

        skipOverlay = new SkipOverlay(this, root, args, new SkipOverlay.Host() {
            @Override
            public long positionMs() {
                return (long) (positionSec * 1000);
            }

            @Override
            public long durationMs() {
                return (long) (durationSec * 1000);
            }

            @Override
            public void seekToMs(long positionMs) {
                NativeMpvActivity.this.seekToMs(positionMs);
            }

            @Override
            public void onPlayNext() {
                playNext = true;
                finishWithResult();
            }
        });

        gestures = new GestureDetector(this, new GestureDetector.SimpleOnGestureListener() {
            @Override
            public boolean onSingleTapConfirmed(MotionEvent event) {
                setControlsVisible(!controlsShown());
                return true;
            }

            @Override
            public boolean onDoubleTap(MotionEvent event) {
                float third = root.getWidth() / 3f;
                if (event.getX() < third) {
                    seekByMs(-10_000);
                } else if (event.getX() > 2 * third) {
                    seekByMs(10_000);
                } else {
                    togglePause();
                }
                return true;
            }
        });
        tapLayer.setOnTouchListener((v, event) -> gestures.onTouchEvent(event));
    }

    private TextView label(String text) {
        TextView view = new TextView(this);
        view.setText(text);
        view.setTextColor(0xCCFFFFFF);
        view.setTextSize(12);
        view.setMinWidth(dp(44));
        view.setGravity(Gravity.CENTER);
        return view;
    }

    private TextView pill(String text, View.OnClickListener onClick) {
        TextView view = button(text, 14, false, onClick);
        view.setPadding(dp(16), dp(8), dp(16), dp(8));
        return view;
    }

    private LinearLayout.LayoutParams pillParams() {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        params.setMargins(dp(8), dp(4), 0, 0);
        return params;
    }

    // ---------------------------------------------------------------- remote control

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event.getAction() == KeyEvent.ACTION_DOWN) {
            switch (event.getKeyCode()) {
                case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
                    togglePause();
                    return true;
                case KeyEvent.KEYCODE_MEDIA_PLAY:
                    setPaused(false);
                    return true;
                case KeyEvent.KEYCODE_MEDIA_PAUSE:
                    setPaused(true);
                    return true;
                case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD:
                    seekByMs(10_000);
                    return true;
                case KeyEvent.KEYCODE_MEDIA_REWIND:
                    seekByMs(-10_000);
                    return true;
                default:
                    break;
            }
            // With the controls hidden, the arrows skip and anything else brings the controls up.
            if (!controlsShown()) {
                switch (event.getKeyCode()) {
                    case KeyEvent.KEYCODE_DPAD_RIGHT:
                        seekByMs(10_000);
                        return true;
                    case KeyEvent.KEYCODE_DPAD_LEFT:
                        seekByMs(-10_000);
                        return true;
                    case KeyEvent.KEYCODE_DPAD_CENTER:
                    case KeyEvent.KEYCODE_ENTER:
                    case KeyEvent.KEYCODE_DPAD_UP:
                    case KeyEvent.KEYCODE_DPAD_DOWN:
                        setControlsVisible(true);
                        return true;
                    default:
                        break;
                }
            } else {
                scheduleHide();
            }
        }
        return super.dispatchKeyEvent(event);
    }

    // ---------------------------------------------------------------- window and lifecycle

    private void hideSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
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
        result.putExtra(NativePlayerArgs.RESULT_POSITION_MS, Math.max(0L, (long) (positionSec * 1000)));
        result.putExtra(NativePlayerArgs.RESULT_DURATION_MS, Math.max(0L, (long) (durationSec * 1000)));
        if (errorMessage != null) result.putExtra(NativePlayerArgs.RESULT_ERROR, errorMessage);
        result.putExtra(NativePlayerArgs.RESULT_PLAY_NEXT, playNext);
        setResult(RESULT_OK, result);
        finish();
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (mpv != null) setPaused(true);
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        handler.removeCallbacksAndMessages(null);
        if (audioManager != null && focusListener != null) audioManager.abandonAudioFocus(focusListener);
        if (!released.compareAndSet(false, true)) return;
        final MPV instance = mpv;
        if (instance != null && mpvThread != null) {
            instance.removeObserver(this);
            instance.removeLogObserver(this);
            try {
                mpvThread.execute(() -> {
                    try {
                        detachSurface();
                        instance.close();
                    } catch (Throwable error) {
                        Log.w(TAG, "libmpv did not close cleanly", error);
                    } finally {
                        mpvThread.shutdown();
                    }
                });
            } catch (RejectedExecutionException ignored) {
                // Already shut down.
            }
        } else if (mpvThread != null) {
            mpvThread.shutdown();
        }
        if (contentFd != null) {
            try {
                contentFd.close();
            } catch (Exception ignored) {
                // Already closed.
            }
        }
    }
}
