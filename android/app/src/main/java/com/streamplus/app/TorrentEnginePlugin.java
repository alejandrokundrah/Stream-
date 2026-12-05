package com.streamplus.app;

import android.util.Log;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;

/**
 * Streams torrents: runs TorrServer (a torrent-to-HTTP streaming server, built into the APK as
 * libtorrserver.so) bound to this device only, adds a torrent by info hash, and returns a local
 * http url that ExoPlayer or mpv can play while the torrent is still downloading.
 *
 * The binary is added at build time for the ABIs the app ships; without it {@code isAvailable}
 * is false and the web app does not offer torrent streams.
 */
@CapacitorPlugin(name = "TorrentEngine")
public class TorrentEnginePlugin extends Plugin {

    private static final String TAG = "TorrentEngine";
    private static final int PORT = 8090;
    private static final String BASE = "http://127.0.0.1:" + PORT;
    private static final long START_TIMEOUT_MS = 20_000L;
    private static final long METADATA_TIMEOUT_MS = 60_000L;
    private static final Pattern VIDEO = Pattern.compile(
            ".*\\.(mkv|mp4|m4v|avi|mov|wmv|webm|ts|m2ts|mpg|mpeg|flv)$", Pattern.CASE_INSENSITIVE);
    private static final Pattern INFO_HASH = Pattern.compile("^[0-9a-fA-F]{40}$");

    private final ExecutorService io = Executors.newCachedThreadPool();
    private final Object lock = new Object();
    private Process process;
    private boolean configuredUpload;
    private boolean configured;

    private File binary() {
        return new File(getContext().getApplicationInfo().nativeLibraryDir, "libtorrserver.so");
    }

    @PluginMethod
    public void isAvailable(PluginCall call) {
        JSObject out = new JSObject();
        out.put("available", binary().exists());
        call.resolve(out);
    }

    /**
     * Adds the torrent and resolves with a playable url once its file list is known.
     * Options: infoHash, trackers[], fileIdx (0-based, optional), filename, season, episode,
     * upload (share while streaming).
     */
    @PluginMethod
    public void resolve(PluginCall call) {
        final String infoHash = call.getString("infoHash", "");
        if (infoHash == null || !INFO_HASH.matcher(infoHash).matches()) {
            call.reject("That torrent has no valid info hash");
            return;
        }
        final Integer fileIdx = call.hasOption("fileIdx") ? call.getInt("fileIdx") : null;
        final String filename = call.getString("filename");
        final Integer season = call.hasOption("season") ? call.getInt("season") : null;
        final Integer episode = call.hasOption("episode") ? call.getInt("episode") : null;
        final boolean upload = !Boolean.FALSE.equals(call.getBoolean("upload", true));
        final List<String> trackers = new ArrayList<>();
        JSArray trackerArray = call.getArray("trackers");
        if (trackerArray != null) {
            for (int i = 0; i < trackerArray.length(); i++) {
                String tracker = trackerArray.optString(i, "");
                if (!tracker.isEmpty()) trackers.add(tracker);
            }
        }
        io.execute(() -> {
            try {
                ensureServer(upload);
                String hash = infoHash.toLowerCase(Locale.ROOT);
                JSONObject torrent = addAndWait(hash, trackers);
                JSONArray files = torrent.optJSONArray("file_stats");
                int id = pickFile(files, fileIdx, filename, season, episode);
                String path = pathOf(files, id);
                String name = path.substring(path.lastIndexOf('/') + 1);
                String encoded = URLEncoder.encode(name, "UTF-8").replace("+", "%20");
                JSObject out = new JSObject();
                out.put("url", BASE + "/stream/" + encoded + "?link=" + hash + "&index=" + id + "&play");
                out.put("infoHash", hash);
                out.put("fileName", name);
                call.resolve(out);
            } catch (Exception error) {
                Log.w(TAG, "Could not start the torrent", error);
                call.reject(error.getMessage() == null ? "Could not start the torrent" : error.getMessage());
            }
        });
    }

    /** Stops downloading a torrent once playback has ended. */
    @PluginMethod
    public void release(PluginCall call) {
        final String infoHash = call.getString("infoHash", "");
        call.resolve();
        if (infoHash == null || !INFO_HASH.matcher(infoHash).matches()) return;
        io.execute(() -> {
            try {
                if (!serverAlive()) return;
                post("/torrents", new JSONObject()
                        .put("action", "drop").put("hash", infoHash.toLowerCase(Locale.ROOT)).toString(), 8000);
            } catch (Exception ignored) {
                // The server is going away anyway.
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        synchronized (lock) {
            if (process != null) {
                process.destroy();
                process = null;
            }
        }
        io.shutdownNow();
        super.handleOnDestroy();
    }

    // ---------------------------------------------------------------- server

    private void ensureServer(boolean upload) throws Exception {
        synchronized (lock) {
            File bin = binary();
            if (!bin.exists()) throw new IOException("Torrent streaming is not included in this build");
            boolean running = process != null && process.isAlive() && serverAlive();
            if (!running) {
                if (process != null) process.destroy();
                File dir = new File(getContext().getFilesDir(), "torrserver");
                if (!dir.exists() && !dir.mkdirs()) throw new IOException("Could not create the torrent folder");
                ProcessBuilder builder = new ProcessBuilder(
                        bin.getAbsolutePath(), "-d", dir.getAbsolutePath(), "-p", String.valueOf(PORT),
                        "--ip", "127.0.0.1");
                builder.directory(dir);
                builder.redirectErrorStream(true);
                process = builder.start();
                drain(process);
                configured = false;
                long deadline = System.currentTimeMillis() + START_TIMEOUT_MS;
                while (!serverAlive()) {
                    if (!process.isAlive()) throw new IOException("The torrent engine stopped unexpectedly");
                    if (System.currentTimeMillis() > deadline) throw new IOException("The torrent engine did not start");
                    Thread.sleep(300);
                }
            }
            if (!configured || configuredUpload != upload) {
                configure(upload);
                configured = true;
                configuredUpload = upload;
            }
        }
    }

    private static void drain(final Process started) {
        Thread thread = new Thread(() -> {
            try (BufferedReader reader = new BufferedReader(
                    new InputStreamReader(started.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) Log.d(TAG, line);
            } catch (IOException ignored) {
                // Process ended.
            }
        }, "TorrentEngineLog");
        thread.setDaemon(true);
        thread.start();
    }

    private boolean serverAlive() {
        try {
            HttpURLConnection connection = (HttpURLConnection) new URL(BASE + "/echo").openConnection();
            connection.setConnectTimeout(800);
            connection.setReadTimeout(800);
            int code = connection.getResponseCode();
            connection.disconnect();
            return code == 200;
        } catch (IOException ignored) {
            return false;
        }
    }

    /** Reads the engine's current settings and changes only what streaming needs. */
    private void configure(boolean upload) {
        try {
            String current = post("/settings", "{\"action\":\"get\"}", 8000);
            JSONObject sets = new JSONObject(current);
            sets.put("CacheSize", 128L * 1024 * 1024);
            sets.put("UseDisk", false);
            sets.put("RemoveCacheOnDrop", true);
            sets.put("DisableUpload", !upload);
            post("/settings", new JSONObject().put("action", "set").put("sets", sets).toString(), 8000);
        } catch (Exception error) {
            // The defaults still stream; keep going.
            Log.w(TAG, "Could not apply torrent settings", error);
        }
    }

    // ---------------------------------------------------------------- torrents

    private JSONObject addAndWait(String hash, List<String> trackers) throws Exception {
        StringBuilder magnet = new StringBuilder("magnet:?xt=urn:btih:").append(hash);
        for (String tracker : trackers) magnet.append("&tr=").append(URLEncoder.encode(tracker, "UTF-8"));
        JSONObject add = new JSONObject()
                .put("action", "add")
                .put("link", magnet.toString())
                .put("title", "")
                .put("poster", "")
                .put("save_to_db", false);
        long deadline = System.currentTimeMillis() + METADATA_TIMEOUT_MS;
        JSONObject torrent = new JSONObject(post("/torrents", add.toString(), 70_000));
        String id = torrent.optString("hash", hash);
        // The file list appears once peers have sent the torrent's metadata.
        while (torrent.optJSONArray("file_stats") == null || torrent.optJSONArray("file_stats").length() == 0) {
            if (System.currentTimeMillis() > deadline) {
                try {
                    post("/torrents", new JSONObject().put("action", "drop").put("hash", id).toString(), 8000);
                } catch (Exception ignored) {
                    // Best effort.
                }
                throw new IOException("No peers found for this torrent. Try another source.");
            }
            Thread.sleep(1000);
            torrent = new JSONObject(post("/torrents",
                    new JSONObject().put("action", "get").put("hash", id).toString(), 8000));
        }
        return torrent;
    }

    /** The file to play: the add-on's index, else the episode's file, else the biggest video. */
    private static int pickFile(JSONArray files, Integer fileIdx, String filename, Integer season, Integer episode)
            throws JSONException, IOException {
        if (files == null || files.length() == 0) throw new IOException("The torrent has no files");
        if (fileIdx != null && fileIdx >= 0 && fileIdx < files.length()) {
            return files.getJSONObject(fileIdx).optInt("id", fileIdx + 1);
        }
        if (filename != null && !filename.isEmpty()) {
            for (int i = 0; i < files.length(); i++) {
                String path = files.getJSONObject(i).optString("path", "");
                if (path.endsWith(filename)) return files.getJSONObject(i).optInt("id", i + 1);
            }
        }
        if (season != null && episode != null) {
            Pattern episodePattern = Pattern.compile(String.format(Locale.US,
                    "(?i)(s0*%1$d[ ._-]*e0*%2$d(?!\\d))|(\\b0*%1$dx0*%2$d(?!\\d))", season, episode));
            for (int i = 0; i < files.length(); i++) {
                JSONObject file = files.getJSONObject(i);
                String path = file.optString("path", "");
                if (VIDEO.matcher(path).matches() && episodePattern.matcher(path).find()) {
                    return file.optInt("id", i + 1);
                }
            }
        }
        int best = -1;
        long bestSize = -1;
        for (int i = 0; i < files.length(); i++) {
            JSONObject file = files.getJSONObject(i);
            if (!VIDEO.matcher(file.optString("path", "")).matches()) continue;
            long length = file.optLong("length", 0);
            if (length > bestSize) {
                bestSize = length;
                best = file.optInt("id", i + 1);
            }
        }
        if (best < 0) throw new IOException("The torrent has no video file");
        return best;
    }

    private static String pathOf(JSONArray files, int id) throws JSONException {
        for (int i = 0; i < files.length(); i++) {
            JSONObject file = files.getJSONObject(i);
            if (file.optInt("id", i + 1) == id) return file.optString("path", "video");
        }
        return "video";
    }

    private static String post(String path, String body, int timeoutMs) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(BASE + path).openConnection();
        try {
            connection.setRequestMethod("POST");
            connection.setConnectTimeout(5000);
            connection.setReadTimeout(timeoutMs);
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json");
            try (OutputStream out = connection.getOutputStream()) {
                out.write(body.getBytes(StandardCharsets.UTF_8));
            }
            int code = connection.getResponseCode();
            InputStream stream = code >= 400 ? connection.getErrorStream() : connection.getInputStream();
            StringBuilder text = new StringBuilder();
            if (stream != null) {
                try (BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = reader.readLine()) != null) text.append(line);
                }
            }
            if (code >= 400) throw new IOException("Torrent engine error " + code + ": " + text);
            return text.toString();
        } finally {
            connection.disconnect();
        }
    }
}
