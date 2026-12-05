package com.streamplus.app;

import android.content.Intent;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * What the web app asked the native player to play, parsed once from the launch intent. Both
 * engines (ExoPlayer in {@link NativePlayerActivity}, libmpv in {@link NativeMpvActivity}) read
 * the same extras and report back with the same result keys, so the plugin can swap one for the
 * other without the web app noticing.
 */
final class NativePlayerArgs {

    static final String EXTRA_URL = "url";
    static final String EXTRA_TITLE = "title";
    static final String EXTRA_START_MS = "startMs";
    static final String EXTRA_HEADERS = "headers";
    static final String EXTRA_SUBTITLES = "subtitles";
    static final String EXTRA_SEGMENTS = "segments";
    static final String EXTRA_AUTO_SKIP = "autoSkip";
    static final String EXTRA_NEXT_LABEL = "nextLabel";
    /** ExoPlayer only: when playback fails, close and ask the plugin to retry in libmpv. */
    static final String EXTRA_ALLOW_MPV_FALLBACK = "allowMpvFallback";

    static final String RESULT_PLAY_NEXT = "playNext";
    static final String RESULT_POSITION_MS = "positionMs";
    static final String RESULT_DURATION_MS = "durationMs";
    static final String RESULT_ERROR = "error";
    static final String RESULT_RETRY_WITH_MPV = "retryWithMpv";

    /** Many hosts refuse unknown player user agents, so streams start with a browser one. */
    static final String BROWSER_USER_AGENT =
            "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 "
                    + "(KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
    /** Tried once when a host answers 403/428 to the browser user agent. */
    static final String FALLBACK_USER_AGENT = "StreamPlayer/1.0";

    static final class Subtitle {
        final String url;
        final String lang;
        final String label;

        Subtitle(String url, String lang, String label) {
            this.url = url;
            this.lang = lang;
            this.label = label;
        }
    }

    static final class Segment {
        final String type;
        final double start;
        final double end;

        Segment(String type, double start, double end) {
            this.type = type;
            this.start = start;
            this.end = end;
        }
    }

    final String url;
    final String title;
    final long startMs;
    final boolean autoSkip;
    final String nextLabel;
    final boolean allowMpvFallback;
    final Map<String, String> headers = new LinkedHashMap<>();
    final List<Subtitle> subtitles = new ArrayList<>();
    final List<Segment> segments = new ArrayList<>();

    private NativePlayerArgs(Intent intent) {
        url = intent.getStringExtra(EXTRA_URL);
        title = intent.getStringExtra(EXTRA_TITLE);
        startMs = intent.getLongExtra(EXTRA_START_MS, 0L);
        autoSkip = intent.getBooleanExtra(EXTRA_AUTO_SKIP, false);
        nextLabel = intent.getStringExtra(EXTRA_NEXT_LABEL);
        allowMpvFallback = intent.getBooleanExtra(EXTRA_ALLOW_MPV_FALLBACK, false);

        try {
            JSONObject json = new JSONObject(orDefault(intent.getStringExtra(EXTRA_HEADERS), "{}"));
            Iterator<String> keys = json.keys();
            while (keys.hasNext()) {
                String key = keys.next();
                String value = json.optString(key, "");
                if (!key.trim().isEmpty() && !value.trim().isEmpty()) headers.put(key.trim(), value.trim());
            }
        } catch (JSONException ignored) {
            // Bad headers: play without them.
        }
        try {
            JSONArray array = new JSONArray(orDefault(intent.getStringExtra(EXTRA_SUBTITLES), "[]"));
            for (int i = 0; i < array.length(); i++) {
                JSONObject sub = array.getJSONObject(i);
                String subUrl = sub.optString("url", "");
                if (subUrl.isEmpty()) continue;
                String lang = sub.has("lang") ? sub.optString("lang", null) : null;
                String label = sub.optString("label", lang == null ? "Subtitle" : lang);
                subtitles.add(new Subtitle(subUrl, lang, label));
            }
        } catch (JSONException ignored) {
            // Bad subtitle list: play without subtitles.
        }
        try {
            JSONArray array = new JSONArray(orDefault(intent.getStringExtra(EXTRA_SEGMENTS), "[]"));
            for (int i = 0; i < array.length(); i++) {
                JSONObject seg = array.getJSONObject(i);
                double start = seg.optDouble("start", -1);
                double end = seg.optDouble("end", -1);
                if (start >= 0 && end > start) segments.add(new Segment(seg.optString("type", "intro"), start, end));
            }
        } catch (JSONException ignored) {
            // No skip segments: the skip button simply never shows.
        }
    }

    static NativePlayerArgs from(Intent intent) {
        return new NativePlayerArgs(intent);
    }

    boolean isValid() {
        return url != null && !url.isEmpty();
    }

    /** The add-on's own User-Agent if it sent one. */
    String customUserAgent() {
        for (Map.Entry<String, String> entry : headers.entrySet()) {
            if ("user-agent".equalsIgnoreCase(entry.getKey())) return entry.getValue();
        }
        return null;
    }

    String userAgent() {
        String custom = customUserAgent();
        return custom != null ? custom : BROWSER_USER_AGENT;
    }

    /** Request headers without the User-Agent, which each engine sets through its own option. */
    Map<String, String> headersWithoutUserAgent() {
        Map<String, String> out = new LinkedHashMap<>();
        for (Map.Entry<String, String> entry : headers.entrySet()) {
            if (!"user-agent".equalsIgnoreCase(entry.getKey())) out.put(entry.getKey(), entry.getValue());
        }
        return out;
    }

    static boolean isUserAgentRejection(int httpStatus) {
        return httpStatus == 403 || httpStatus == 428;
    }

    private static String orDefault(String value, String fallback) {
        return value == null ? fallback : value;
    }
}
