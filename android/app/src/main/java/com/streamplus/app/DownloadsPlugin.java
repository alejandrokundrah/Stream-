package com.streamplus.app;

import android.app.DownloadManager;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.os.Environment;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Iterator;

/**
 * Offline downloads through Android's DownloadManager: it keeps going in the background, shows a
 * system notification, resumes after a lost connection, and saves into the app's own storage.
 */
@CapacitorPlugin(name = "Downloads")
public class DownloadsPlugin extends Plugin {

    @Override
    public void load() {
        // Downloads that were running when the app closed carry on.
        DownloadEngine.init(getContext());
    }

    private DownloadManager manager() {
        return (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
    }

    @PluginMethod
    public void start(PluginCall call) {
        String url = call.getString("url");
        String fileName = call.getString("fileName");
        if (url == null || url.isEmpty() || fileName == null || fileName.isEmpty()) {
            call.reject("url and fileName are required");
            return;
        }
        try {
            java.util.Map<String, String> headerMap = new java.util.LinkedHashMap<>();
            JSObject headers = call.getObject("headers");
            if (headers != null) {
                Iterator<String> keys = headers.keys();
                while (keys.hasNext()) {
                    String key = keys.next();
                    headerMap.put(key, headers.optString(key));
                }
            }
            String safe = fileName.replaceAll("[\\\\/:*?\"<>|]", "_");
            long id = DownloadEngine.enqueue(getContext(), url, safe, call.getString("title", safe), headerMap);
            JSObject out = new JSObject();
            out.put("id", id);
            call.resolve(out);
        } catch (Exception error) {
            call.reject("Could not start the download");
        }
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSArray ids = call.getArray("ids");
        JSArray results = new JSArray();
        if (ids != null) {
            for (int i = 0; i < ids.length(); i++) {
                long id = ids.optLong(i, -1);
                if (id < 0) continue;
                JSObject item = new JSObject();
                item.put("id", id);
                String state = "missing";
                long downloaded = 0;
                long total = 0;
                String uri = null;
                DownloadEngine.Job job = DownloadEngine.get(id);
                if (job != null) {
                    item.put("state", job.state);
                    item.put("downloaded", job.downloaded());
                    item.put("total", Math.max(job.total, 0));
                    if (DownloadEngine.STATE_COMPLETE.equals(job.state)) item.put("uri", DownloadEngine.fileUri(job));
                    results.put(item);
                    continue;
                }
                try (Cursor cursor = manager().query(new DownloadManager.Query().setFilterById(id))) {
                    if (cursor != null && cursor.moveToFirst()) {
                        int status = cursor.getInt(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                        downloaded = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                        total = cursor.getLong(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
                        uri = cursor.getString(cursor.getColumnIndexOrThrow(DownloadManager.COLUMN_LOCAL_URI));
                        switch (status) {
                            case DownloadManager.STATUS_SUCCESSFUL: state = "complete"; break;
                            case DownloadManager.STATUS_FAILED: state = "failed"; break;
                            case DownloadManager.STATUS_PAUSED: state = "paused"; break;
                            case DownloadManager.STATUS_PENDING: state = "pending"; break;
                            default: state = "running";
                        }
                    }
                } catch (Exception ignored) {
                    // Treated as missing.
                }
                item.put("state", state);
                item.put("downloaded", downloaded);
                item.put("total", total);
                if (uri != null) item.put("uri", uri);
                results.put(item);
            }
        }
        JSObject out = new JSObject();
        out.put("items", results);
        call.resolve(out);
    }

    @PluginMethod
    public void remove(PluginCall call) {
        JSArray ids = call.getArray("ids");
        if (ids != null) {
            for (int i = 0; i < ids.length(); i++) {
                long id = ids.optLong(i, -1);
                if (id < 0) continue;
                if (DownloadEngine.owns(id)) DownloadEngine.remove(getContext(), id);
                else manager().remove(id);
            }
        }
        call.resolve();
    }
}
