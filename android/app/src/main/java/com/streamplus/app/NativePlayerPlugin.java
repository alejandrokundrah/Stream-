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

    @PluginMethod
    public void play(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.isEmpty()) {
            call.reject("A stream url is required");
            return;
        }
        Intent intent = new Intent(getContext(), NativePlayerActivity.class);
        intent.putExtra(NativePlayerActivity.EXTRA_URL, url);
        intent.putExtra(NativePlayerActivity.EXTRA_TITLE, call.getString("title"));
        Double startSeconds = call.getDouble("startSeconds", 0.0);
        intent.putExtra(NativePlayerActivity.EXTRA_START_MS, (long) (startSeconds * 1000));
        if (call.getObject("headers") != null) {
            intent.putExtra(NativePlayerActivity.EXTRA_HEADERS, call.getObject("headers").toString());
        }
        if (call.getArray("subtitles") != null) {
            intent.putExtra(NativePlayerActivity.EXTRA_SUBTITLES, call.getArray("subtitles").toString());
        }
        if (call.getArray("segments") != null) {
            intent.putExtra(NativePlayerActivity.EXTRA_SEGMENTS, call.getArray("segments").toString());
        }
        intent.putExtra(NativePlayerActivity.EXTRA_AUTO_SKIP, Boolean.TRUE.equals(call.getBoolean("autoSkip", false)));
        intent.putExtra(NativePlayerActivity.EXTRA_NEXT_LABEL, call.getString("nextLabel"));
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
        view.setDataAndType(android.net.Uri.parse(url), "video/*");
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
        JSObject out = new JSObject();
        Intent data = result.getData();
        if (data != null) {
            out.put("positionSeconds", data.getLongExtra(NativePlayerActivity.RESULT_POSITION_MS, 0L) / 1000.0);
            out.put("durationSeconds", data.getLongExtra(NativePlayerActivity.RESULT_DURATION_MS, 0L) / 1000.0);
            out.put("playNext", data.getBooleanExtra(NativePlayerActivity.RESULT_PLAY_NEXT, false));
            String error = data.getStringExtra(NativePlayerActivity.RESULT_ERROR);
            if (error != null) out.put("error", error);
        }
        call.resolve(out);
    }
}
