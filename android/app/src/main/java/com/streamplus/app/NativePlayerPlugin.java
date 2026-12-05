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
        startActivityForResult(call, intent, "onPlayerClosed");
    }

    @ActivityCallback
    private void onPlayerClosed(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject out = new JSObject();
        Intent data = result.getData();
        if (data != null) {
            out.put("positionSeconds", data.getLongExtra(NativePlayerActivity.RESULT_POSITION_MS, 0L) / 1000.0);
            out.put("durationSeconds", data.getLongExtra(NativePlayerActivity.RESULT_DURATION_MS, 0L) / 1000.0);
            String error = data.getStringExtra(NativePlayerActivity.RESULT_ERROR);
            if (error != null) out.put("error", error);
        }
        call.resolve(out);
    }
}
