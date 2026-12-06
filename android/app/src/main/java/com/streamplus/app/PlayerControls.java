package com.streamplus.app;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.StateListDrawable;
import android.os.Handler;
import android.os.Looper;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.GestureDetector;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.SeekBar;
import android.widget.TextView;

import java.util.Locale;

/**
 * The on-screen controls of the ExoPlayer screen, drawn to match the STREAM+ app: black, white
 * round play button, soft translucent pills. Tapping the video toggles them, double-tapping the
 * sides skips 10 seconds, and a TV remote works too. The player itself is reached through
 * {@link Host}, so this class knows nothing about ExoPlayer.
 */
final class PlayerControls {

    interface Host {
        boolean isPlaying();

        boolean isLoading();

        long positionMs();

        long durationMs();

        void togglePause();

        void seekToMs(long positionMs);

        void close();

        void chooseTracks(boolean subtitles);

        /** Moves to the next playback speed and returns its label, e.g. "1.5×". */
        String cycleSpeed();

        /** Moves to the next picture fit and returns its label, e.g. "Fill". */
        String cycleFit();
    }

    private static final long HIDE_AFTER_MS = 4000L;

    private final Context context;
    private final Host host;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final FrameLayout overlay;
    private final ProgressBar spinner;
    private final TextView playButton;
    private final TextView timeText;
    private final TextView durationText;
    private final SeekBar seekBar;
    private boolean userSeeking = false;
    private final Runnable hide = () -> setVisible(false);

    PlayerControls(Context context, FrameLayout root, String title, Host host) {
        this.context = context;
        this.host = host;

        // A full-screen layer under the controls that catches every tap on the picture.
        final View tapLayer = new View(context);
        tapLayer.setClickable(true);
        root.addView(tapLayer, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        spinner = new ProgressBar(context);
        spinner.setIndeterminateTintList(ColorStateList.valueOf(Color.WHITE));
        root.addView(spinner, new FrameLayout.LayoutParams(dp(48), dp(48), Gravity.CENTER));

        overlay = new FrameLayout(context);
        overlay.setBackgroundColor(0x80000000);
        root.addView(overlay, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));

        // Top: close and the title.
        LinearLayout top = new LinearLayout(context);
        top.setOrientation(LinearLayout.HORIZONTAL);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setPadding(dp(20), dp(20), dp(20), 0);
        top.addView(round("✕", 18, false, v -> host.close()), new LinearLayout.LayoutParams(dp(48), dp(48)));
        TextView titleView = new TextView(context);
        titleView.setText(title == null ? "" : title);
        titleView.setTextColor(Color.WHITE);
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        titleView.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        titleView.setSingleLine(true);
        titleView.setEllipsize(TextUtils.TruncateAt.END);
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        titleParams.setMargins(dp(16), 0, 0, 0);
        top.addView(titleView, titleParams);
        overlay.addView(top, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.TOP));

        // Middle: back 10, play/pause, forward 10.
        LinearLayout middle = new LinearLayout(context);
        middle.setOrientation(LinearLayout.HORIZONTAL);
        middle.setGravity(Gravity.CENTER);
        TextView back = round("−10", 15, false, v -> seekBy(-10_000));
        playButton = round("▶", 28, true, v -> host.togglePause());
        TextView forward = round("+10", 15, false, v -> seekBy(10_000));
        LinearLayout.LayoutParams small = new LinearLayout.LayoutParams(dp(56), dp(56));
        LinearLayout.LayoutParams big = new LinearLayout.LayoutParams(dp(76), dp(76));
        small.setMargins(dp(28), 0, dp(28), 0);
        big.setMargins(dp(28), 0, dp(28), 0);
        middle.addView(back, small);
        middle.addView(playButton, big);
        middle.addView(forward, small);
        overlay.addView(middle, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.CENTER));

        // Bottom: seek bar with times, then the options.
        LinearLayout bottom = new LinearLayout(context);
        bottom.setOrientation(LinearLayout.VERTICAL);
        bottom.setPadding(dp(24), 0, dp(24), dp(16));

        LinearLayout seekRow = new LinearLayout(context);
        seekRow.setOrientation(LinearLayout.HORIZONTAL);
        seekRow.setGravity(Gravity.CENTER_VERTICAL);
        timeText = label("0:00");
        durationText = label("0:00");
        seekBar = new SeekBar(context);
        seekBar.setMax(1000);
        seekBar.setFocusable(true);
        style(context, seekBar);
        seekBar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override
            public void onProgressChanged(SeekBar bar, int progress, boolean fromUser) {
                if (fromUser) timeText.setText(formatTime(host.durationMs() * progress / 1000));
            }

            @Override
            public void onStartTrackingTouch(SeekBar bar) {
                userSeeking = true;
                handler.removeCallbacks(hide);
            }

            @Override
            public void onStopTrackingTouch(SeekBar bar) {
                userSeeking = false;
                host.seekToMs(host.durationMs() * bar.getProgress() / 1000);
                scheduleHide();
            }
        });
        seekRow.addView(timeText);
        seekRow.addView(seekBar, new LinearLayout.LayoutParams(0, dp(28), 1f));
        seekRow.addView(durationText);
        bottom.addView(seekRow);

        LinearLayout options = new LinearLayout(context);
        options.setOrientation(LinearLayout.HORIZONTAL);
        options.setGravity(Gravity.END);
        TextView speedPill = pill("1×", v -> ((TextView) v).setText(host.cycleSpeed()));
        TextView fitPill = pill("Fit", v -> ((TextView) v).setText(host.cycleFit()));
        options.addView(pill("Audio", v -> host.chooseTracks(false)), pillParams());
        options.addView(pill("Subtitles", v -> host.chooseTracks(true)), pillParams());
        options.addView(speedPill, pillParams());
        options.addView(fitPill, pillParams());
        bottom.addView(options);
        overlay.addView(bottom, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM));

        // Tapping the picture shows or hides the controls; double-tap the sides to skip.
        final GestureDetector gestures = new GestureDetector(context, new GestureDetector.SimpleOnGestureListener() {
            @Override
            public boolean onDown(MotionEvent event) {
                return true;
            }

            @Override
            public boolean onSingleTapConfirmed(MotionEvent event) {
                setVisible(!isShown());
                return true;
            }

            @Override
            public boolean onDoubleTap(MotionEvent event) {
                float third = root.getWidth() / 3f;
                if (event.getX() < third) {
                    seekBy(-10_000);
                } else if (event.getX() > 2 * third) {
                    seekBy(10_000);
                } else {
                    host.togglePause();
                }
                return true;
            }
        });
        tapLayer.setOnTouchListener((v, event) -> gestures.onTouchEvent(event));
        update();
        setVisible(true);
    }

    /** A slim rounded track with a small round thumb, instead of the stock chunky seek bar. */
    static void style(Context context, SeekBar bar) {
        final float density = context.getResources().getDisplayMetrics().density;
        final int track = Math.round(3 * density);
        final int height = Math.round(28 * density);
        final int inset = (height - track) / 2;

        GradientDrawable background = new GradientDrawable();
        background.setColor(0x40FFFFFF);
        background.setCornerRadius(track);
        GradientDrawable fill = new GradientDrawable();
        fill.setColor(Color.WHITE);
        fill.setCornerRadius(track);
        android.graphics.drawable.ClipDrawable clip = new android.graphics.drawable.ClipDrawable(
                fill, Gravity.START, android.graphics.drawable.ClipDrawable.HORIZONTAL);
        android.graphics.drawable.LayerDrawable layers =
                new android.graphics.drawable.LayerDrawable(new Drawable[] {background, clip});
        layers.setId(0, android.R.id.background);
        layers.setId(1, android.R.id.progress);
        layers.setLayerInset(0, 0, inset, 0, inset);
        layers.setLayerInset(1, 0, inset, 0, inset);
        bar.setProgressDrawable(layers);

        GradientDrawable thumb = new GradientDrawable();
        thumb.setShape(GradientDrawable.OVAL);
        thumb.setColor(Color.WHITE);
        int size = Math.round(12 * density);
        thumb.setSize(size, size);
        bar.setThumb(thumb);
        bar.setThumbOffset(0);
        bar.setSplitTrack(false);
        bar.setPadding(Math.round(8 * density), 0, Math.round(8 * density), 0);
        bar.setMinimumHeight(height);
    }

    boolean isShown() {
        return overlay.getVisibility() == View.VISIBLE;
    }

    void setVisible(boolean visible) {
        overlay.setVisibility(visible ? View.VISIBLE : View.GONE);
        handler.removeCallbacks(hide);
        if (visible) {
            scheduleHide();
            if (!playButton.hasFocus()) playButton.requestFocus();
        }
    }

    /** Keeps the controls up while the viewer is busy, and lets them fade once playback runs. */
    void scheduleHide() {
        handler.removeCallbacks(hide);
        if (host.isPlaying() && !userSeeking) handler.postDelayed(hide, HIDE_AFTER_MS);
    }

    /** Holds the controls open while a dialog is showing. */
    void hold() {
        handler.removeCallbacks(hide);
    }

    /** Call a couple of times a second. */
    void update() {
        long duration = Math.max(0L, host.durationMs());
        long position = Math.max(0L, host.positionMs());
        if (!userSeeking) {
            seekBar.setProgress(duration > 0 ? (int) Math.min(1000, position * 1000 / duration) : 0);
            timeText.setText(formatTime(position));
        }
        durationText.setText(formatTime(duration));
        playButton.setText(host.isPlaying() ? "❚❚" : "▶");
        spinner.setVisibility(host.isLoading() ? View.VISIBLE : View.GONE);
        // Pausing keeps the controls up; resuming starts the countdown again.
        if (isShown() && !host.isPlaying()) handler.removeCallbacks(hide);
    }

    private void seekBy(long offsetMs) {
        long target = Math.max(0L, host.positionMs() + offsetMs);
        long duration = host.durationMs();
        if (duration > 0) target = Math.min(target, duration);
        host.seekToMs(target);
        update();
    }

    /** TV remote and keyboard keys. Returns true when the key was used. */
    boolean onKey(KeyEvent event) {
        if (event.getAction() != KeyEvent.ACTION_DOWN) return false;
        switch (event.getKeyCode()) {
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
            case KeyEvent.KEYCODE_MEDIA_PLAY:
            case KeyEvent.KEYCODE_MEDIA_PAUSE:
                host.togglePause();
                return true;
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD:
                seekBy(10_000);
                return true;
            case KeyEvent.KEYCODE_MEDIA_REWIND:
                seekBy(-10_000);
                return true;
            default:
                break;
        }
        if (!isShown()) {
            switch (event.getKeyCode()) {
                case KeyEvent.KEYCODE_DPAD_RIGHT:
                    seekBy(10_000);
                    return true;
                case KeyEvent.KEYCODE_DPAD_LEFT:
                    seekBy(-10_000);
                    return true;
                case KeyEvent.KEYCODE_DPAD_CENTER:
                case KeyEvent.KEYCODE_ENTER:
                case KeyEvent.KEYCODE_DPAD_UP:
                case KeyEvent.KEYCODE_DPAD_DOWN:
                    setVisible(true);
                    return true;
                default:
                    return false;
            }
        }
        scheduleHide();
        return false;
    }

    // ---------------------------------------------------------------- drawing

    private int dp(int value) {
        return (int) TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP, value, context.getResources().getDisplayMetrics());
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

    private Drawable background(int rest, int pressed, boolean oval) {
        StateListDrawable states = new StateListDrawable();
        states.addState(new int[] {android.R.attr.state_focused}, shape(0xFFFFFFFF, oval));
        states.addState(new int[] {android.R.attr.state_pressed}, shape(pressed, oval));
        states.addState(new int[] {}, shape(rest, oval));
        return states;
    }

    /** A round button: white with a black glyph when {@code primary}, otherwise soft translucent. */
    private TextView round(String text, int sizeSp, boolean primary, View.OnClickListener onClick) {
        TextView view = new TextView(context);
        view.setText(text);
        view.setTextSize(TypedValue.COMPLEX_UNIT_SP, sizeSp);
        view.setGravity(Gravity.CENTER);
        view.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        view.setClickable(true);
        view.setFocusable(true);
        view.setTextColor(primary ? Color.BLACK : Color.WHITE);
        view.setBackground(primary
                ? background(0xFFFFFFFF, 0xCCFFFFFF, true)
                : background(0x2EFFFFFF, 0x66FFFFFF, true));
        view.setOnClickListener(v -> {
            onClick.onClick(v);
            if (isShown()) scheduleHide();
        });
        return view;
    }

    private TextView pill(String text, View.OnClickListener onClick) {
        TextView view = round(text, 14, false, onClick);
        view.setBackground(background(0x2EFFFFFF, 0x66FFFFFF, false));
        view.setPadding(dp(18), dp(10), dp(18), dp(10));
        return view;
    }

    private LinearLayout.LayoutParams pillParams() {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        params.setMargins(dp(8), dp(6), 0, 0);
        return params;
    }

    private TextView label(String text) {
        TextView view = new TextView(context);
        view.setText(text);
        view.setTextColor(0xCCFFFFFF);
        view.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
        view.setMinWidth(dp(44));
        view.setGravity(Gravity.CENTER);
        return view;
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
}
