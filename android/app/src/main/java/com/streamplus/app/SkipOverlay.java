package com.streamplus.app;

import android.content.Context;
import android.graphics.Color;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.FrameLayout;

import java.util.List;

/**
 * The "Skip intro / Skip credits" button and the next-episode button that float over a native
 * player. Shared by both engines; the host only has to say where playback is and how to seek.
 */
final class SkipOverlay {

    interface Host {
        long positionMs();

        long durationMs();

        void seekToMs(long positionMs);

        /** The viewer tapped the next-episode button. */
        void onPlayNext();
    }

    private final List<NativePlayerArgs.Segment> segments;
    private final boolean autoSkip;
    private final boolean hasNext;
    private final Host host;
    private final Button skipButton;
    private final Button nextButton;
    private int autoSkippedIndex = -1;

    SkipOverlay(Context context, FrameLayout root, NativePlayerArgs args, Host host) {
        this.segments = args.segments;
        this.autoSkip = args.autoSkip;
        this.hasNext = args.nextLabel != null;
        this.host = host;

        skipButton = button(context, "Skip");
        skipButton.setOnClickListener(v -> skipCurrent());
        root.addView(skipButton, params(context, 96));

        nextButton = button(context, args.nextLabel == null ? "" : args.nextLabel);
        nextButton.setOnClickListener(v -> host.onPlayNext());
        root.addView(nextButton, params(context, 160));
    }

    /** Keeps the buttons above any layer added after them. */
    void bringToFront() {
        skipButton.bringToFront();
        nextButton.bringToFront();
    }

    /** Call a couple of times a second. */
    void tick() {
        long positionMs = host.positionMs();
        int index = segmentAt(positionMs / 1000.0);
        if (index >= 0) {
            if (autoSkip && autoSkippedIndex != index) {
                autoSkippedIndex = index;
                host.seekToMs((long) (segments.get(index).end * 1000));
                return;
            }
            skipButton.setText(label(segments.get(index).type));
            skipButton.setVisibility(View.VISIBLE);
        } else {
            skipButton.setVisibility(View.GONE);
        }
        long duration = host.durationMs();
        boolean nearEnd = duration > 0 && (duration - positionMs) < 40_000L;
        nextButton.setVisibility(hasNext && nearEnd ? View.VISIBLE : View.GONE);
    }

    private void skipCurrent() {
        int index = segmentAt(host.positionMs() / 1000.0);
        if (index >= 0) host.seekToMs((long) (segments.get(index).end * 1000));
    }

    private int segmentAt(double seconds) {
        for (int i = 0; i < segments.size(); i++) {
            NativePlayerArgs.Segment seg = segments.get(i);
            if (seconds >= seg.start && seconds < seg.end - 1) return i;
        }
        return -1;
    }

    private static String label(String type) {
        switch (type) {
            case "recap":
                return "Skip recap";
            case "outro":
            case "post_credits":
                return "Skip credits";
            default:
                return "Skip intro";
        }
    }

    private static Button button(Context context, String text) {
        Button button = new Button(context);
        button.setText(text);
        button.setAllCaps(false);
        button.setTextColor(Color.BLACK);
        button.setBackgroundColor(Color.WHITE);
        button.setVisibility(View.GONE);
        return button;
    }

    private static FrameLayout.LayoutParams params(Context context, int bottomDp) {
        float density = context.getResources().getDisplayMetrics().density;
        FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM | Gravity.END);
        params.setMargins(0, 0, (int) (24 * density), (int) (bottomDp * density));
        return params;
    }
}
