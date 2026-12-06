package com.streamplus.app;

import android.content.Intent;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Opens the full-screen ExoPlayer for a direct stream url and resolves with where the viewer
 * stopped, so the web app can save their progress.
 */
@CapacitorPlugin(name = "NativePlayer")
public class NativePlayerPlugin extends Plugin {

    /**
     * Engines: "exoplayer", "mpv", or "auto" (the default), which starts in ExoPlayer and moves
     * to libmpv by itself if ExoPlayer cannot play the stream.
     */
    @PluginMethod
    public void play(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.isEmpty()) {
            call.reject("A stream url is required");
            return;
        }
        String engine = call.getString("engine", "auto");
        boolean mpv = "mpv".equals(engine);
        Intent intent = new Intent(getContext(), mpv ? NativeMpvActivity.class : NativePlayerActivity.class);
        intent.putExtra(NativePlayerArgs.EXTRA_URL, url);
        intent.putExtra(NativePlayerArgs.EXTRA_TITLE, call.getString("title"));
        Double startSeconds = call.getDouble("startSeconds", 0.0);
        intent.putExtra(NativePlayerArgs.EXTRA_START_MS, (long) (startSeconds * 1000));
        if (call.getObject("headers") != null) {
            intent.putExtra(NativePlayerArgs.EXTRA_HEADERS, call.getObject("headers").toString());
        }
        if (call.getArray("subtitles") != null) {
            intent.putExtra(NativePlayerArgs.EXTRA_SUBTITLES, call.getArray("subtitles").toString());
        }
        if (call.getArray("segments") != null) {
            intent.putExtra(NativePlayerArgs.EXTRA_SEGMENTS, call.getArray("segments").toString());
        }
        intent.putExtra(NativePlayerArgs.EXTRA_AUTO_SKIP, Boolean.TRUE.equals(call.getBoolean("autoSkip", false)));
        intent.putExtra(NativePlayerArgs.EXTRA_NEXT_LABEL, call.getString("nextLabel"));
        intent.putExtra(NativePlayerArgs.EXTRA_ALLOW_MPV_FALLBACK, "auto".equals(engine));
        startActivityForResult(call, intent, "onPlayerClosed");
    }

    /** Hands the stream to any installed video app (VLC, MX Player, ...) through the system chooser. */
    @PluginMethod
    public void openExternal(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.isEmpty()) {
            call.reject("A stream url is required");
            return;
        }
        Intent view = new Intent(Intent.ACTION_VIEW);
        android.net.Uri uri = android.net.Uri.parse(url);
        if ("file".equals(uri.getScheme()) && uri.getPath() != null) {
            // Another app cannot open a private file path; give it a shared link to the file.
            try {
                uri = androidx.core.content.FileProvider.getUriForFile(
                        getContext(), getContext().getPackageName() + ".fileprovider",
                        new java.io.File(uri.getPath()));
            } catch (Exception error) {
                call.reject("Could not share this file");
                return;
            }
            view.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            view.setClipData(android.content.ClipData.newRawUri("video", uri));
        }
        view.setDataAndType(uri, "video/*");
        String title = call.getString("title");
        if (title != null) view.putExtra("title", title);
        Intent chooser = Intent.createChooser(view, title == null ? "Open with" : title);
        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(chooser);
            call.resolve();
        } catch (Exception error) {
            call.reject("No video app found");
        }
    }

    @ActivityCallback
    private void onPlayerClosed(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        // ExoPlayer could not play it: open the same stream in libmpv, from where it stopped.
        if (data != null && data.getBooleanExtra(NativePlayerArgs.RESULT_RETRY_WITH_MPV, false)) {
            Intent retry = new Intent(getContext(), NativeMpvActivity.class);
            retry.putExtra(NativePlayerArgs.EXTRA_URL, call.getString("url"));
            retry.putExtra(NativePlayerArgs.EXTRA_TITLE, call.getString("title"));
            long positionMs = data.getLongExtra(NativePlayerArgs.RESULT_POSITION_MS, 0L);
            long startMs = positionMs > 0 ? positionMs : (long) (call.getDouble("startSeconds", 0.0) * 1000);
            retry.putExtra(NativePlayerArgs.EXTRA_START_MS, startMs);
            if (call.getObject("headers") != null) {
                retry.putExtra(NativePlayerArgs.EXTRA_HEADERS, call.getObject("headers").toString());
            }
            if (call.getArray("subtitles") != null) {
                retry.putExtra(NativePlayerArgs.EXTRA_SUBTITLES, call.getArray("subtitles").toString());
            }
            if (call.getArray("segments") != null) {
                retry.putExtra(NativePlayerArgs.EXTRA_SEGMENTS, call.getArray("segments").toString());
            }
            retry.putExtra(NativePlayerArgs.EXTRA_AUTO_SKIP, Boolean.TRUE.equals(call.getBoolean("autoSkip", false)));
            retry.putExtra(NativePlayerArgs.EXTRA_NEXT_LABEL, call.getString("nextLabel"));
            startActivityForResult(call, retry, "onPlayerClosed");
            return;
        }
        JSObject out = new JSObject();
        if (data != null) {
            out.put("positionSeconds", data.getLongExtra(NativePlayerArgs.RESULT_POSITION_MS, 0L) / 1000.0);
            out.put("durationSeconds", data.getLongExtra(NativePlayerArgs.RESULT_DURATION_MS, 0L) / 1000.0);
            out.put("playNext", data.getBooleanExtra(NativePlayerArgs.RESULT_PLAY_NEXT, false));
            String error = data.getStringExtra(NativePlayerArgs.RESULT_ERROR);
            if (error != null) out.put("error", error);
        }
        call.resolve(out);
    }
}
