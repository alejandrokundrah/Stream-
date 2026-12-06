package com.streamplus.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Environment;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicLongArray;

/**
 * Offline downloads with several connections at once: the file is cut into pieces that are fetched
 * in parallel (the way download managers get far more speed out of one host than a single
 * connection allows). Each piece resumes where it stopped after a dropped connection, and the
 * progress is saved so a download carries on after the app is closed. Hosts that do not support
 * ranges are downloaded over one connection.
 */
final class DownloadEngine {

    static final String STATE_PENDING = "pending";
    static final String STATE_RUNNING = "running";
    static final String STATE_PAUSED = "paused";
    static final String STATE_COMPLETE = "complete";
    static final String STATE_FAILED = "failed";

    private static final int CONNECTIONS = 8;
    private static final long MIN_SPLIT_BYTES = 4L * 1024 * 1024;
    private static final int MAX_RETRIES = 12;
    private static final String PREFS = "download_engine";
    private static final Map<Long, Job> JOBS = new ConcurrentHashMap<>();
    private static final ExecutorService POOL = Executors.newCachedThreadPool();
    private static boolean loaded = false;

    private DownloadEngine() {}

    static final class Job {
        final long id;
        final String url;
        final Map<String, String> headers;
        final File file;
        final String title;
        volatile String resolvedUrl;
        volatile long total = -1;
        volatile boolean ranged = false;
        volatile String state = STATE_PENDING;
        volatile boolean cancelled = false;
        volatile boolean started = false;
        long[] segStart = new long[0];
        long[] segEnd = new long[0];
        AtomicLongArray segDone = new AtomicLongArray(0);
        volatile String error = "";

        Job(long id, String url, Map<String, String> headers, File file, String title) {
            this.id = id;
            this.url = url;
            this.headers = headers;
            this.file = file;
            this.title = title;
            this.resolvedUrl = url;
        }

        long downloaded() {
            long sum = 0;
            for (int i = 0; i < segDone.length(); i++) sum += segDone.get(i);
            return sum;
        }
    }

    // ---------------------------------------------------------------- public api

    static synchronized void init(Context context) {
        if (loaded) return;
        loaded = true;
        SharedPreferences prefs = context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        for (Map.Entry<String, ?> entry : prefs.getAll().entrySet()) {
            try {
                Job job = fromJson(new JSONObject(String.valueOf(entry.getValue())));
                JOBS.put(job.id, job);
                if (STATE_RUNNING.equals(job.state) || STATE_PAUSED.equals(job.state) || STATE_PENDING.equals(job.state)) {
                    run(context.getApplicationContext(), job);
                }
            } catch (Exception ignored) {
                // A damaged record is skipped.
            }
        }
    }

    static boolean owns(long id) {
        return JOBS.containsKey(id);
    }

    static Job get(long id) {
        return JOBS.get(id);
    }

    static List<Job> active() {
        List<Job> out = new ArrayList<>();
        for (Job job : JOBS.values()) {
            if (STATE_RUNNING.equals(job.state) || STATE_PAUSED.equals(job.state) || STATE_PENDING.equals(job.state)) {
                out.add(job);
            }
        }
        return out;
    }

    static long enqueue(Context context, String url, String fileName, String title, Map<String, String> headers) {
        init(context);
        File dir = new File(context.getExternalFilesDir(Environment.DIRECTORY_MOVIES), "StreamPlus");
        //noinspection ResultOfMethodCallIgnored
        dir.mkdirs();
        File file = new File(dir, fileName);
        long id = 1_000_000_000L + (System.currentTimeMillis() % 1_000_000_000L) * 10 + JOBS.size() % 10;
        while (JOBS.containsKey(id)) id++;
        Job job = new Job(id, url, headers, file, title);
        JOBS.put(id, job);
        persist(context, job);
        run(context.getApplicationContext(), job);
        return id;
    }

    static void remove(Context context, long id) {
        Job job = JOBS.remove(id);
        if (job == null) return;
        job.cancelled = true;
        context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().remove(String.valueOf(id)).apply();
        //noinspection ResultOfMethodCallIgnored
        job.file.delete();
    }

    static String fileUri(Job job) {
        return Uri.fromFile(job.file).toString();
    }

    // ---------------------------------------------------------------- running a job

    private static void run(final Context context, final Job job) {
        if (job.started) return;
        job.started = true;
        DownloadService.start(context);
        POOL.execute(() -> {
            try {
                execute(context, job);
            } catch (Exception error) {
                if (!job.cancelled) fail(context, job, error.getMessage());
            }
        });
    }

    private static void fail(Context context, Job job, String message) {
        job.error = message == null ? "" : message;
        job.state = STATE_FAILED;
        persist(context, job);
        DownloadService.finished(context, job, false);
    }

    private static void execute(final Context context, final Job job) throws Exception {
        if (job.total < 0 || job.segStart.length == 0) probe(job);
        if (job.cancelled) return;
        File parent = job.file.getParentFile();
        if (parent != null) //noinspection ResultOfMethodCallIgnored
            parent.mkdirs();
        if (job.ranged && job.total > 0) {
            try (RandomAccessFile raf = new RandomAccessFile(job.file, "rw")) {
                if (raf.length() != job.total) raf.setLength(job.total);
            }
        }
        job.state = STATE_RUNNING;
        persist(context, job);

        int count = job.segStart.length;
        final boolean[] failed = {false};
        final Thread[] workers = new Thread[count];
        for (int i = 0; i < count; i++) {
            final int index = i;
            workers[i] = new Thread(() -> {
                try {
                    segment(job, index);
                } catch (Exception error) {
                    synchronized (failed) {
                        failed[0] = true;
                        job.error = error.getMessage() == null ? "" : error.getMessage();
                    }
                }
            }, "dl-" + job.id + "-" + i);
            workers[i].start();
        }
        long lastSave = System.currentTimeMillis();
        boolean alive = true;
        while (alive && !job.cancelled) {
            alive = false;
            for (Thread worker : workers) if (worker.isAlive()) alive = true;
            if (failed[0]) {
                job.cancelled = true; // stop the other pieces
                break;
            }
            if (System.currentTimeMillis() - lastSave > 2000) {
                persist(context, job);
                lastSave = System.currentTimeMillis();
            }
            //noinspection BusyWait
            Thread.sleep(300);
        }
        if (failed[0]) {
            job.cancelled = false;
            fail(context, job, job.error);
            return;
        }
        if (job.cancelled) return;
        if (!job.ranged) job.total = job.downloaded();
        job.state = STATE_COMPLETE;
        persist(context, job);
        DownloadService.finished(context, job, true);
    }

    /** Finds the size and whether the host can serve pieces; cuts the file into segments. */
    private static void probe(Job job) throws IOException {
        String current = job.url;
        boolean fallbackAgent = false;
        for (int hops = 0; hops < 8; hops++) {
            HttpURLConnection connection = open(job, current, fallbackAgent);
            connection.setRequestProperty("Range", "bytes=0-0");
            int code = connection.getResponseCode();
            if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                String location = connection.getHeaderField("Location");
                connection.disconnect();
                if (location == null) throw new IOException("Bad redirect");
                current = new URL(new URL(current), location).toString();
                continue;
            }
            if ((code == 403 || code == 428) && !fallbackAgent) {
                connection.disconnect();
                fallbackAgent = true;
                continue;
            }
            try {
                if (code == 206) {
                    String range = connection.getHeaderField("Content-Range");
                    long total = -1;
                    if (range != null && range.contains("/")) {
                        try {
                            total = Long.parseLong(range.substring(range.indexOf('/') + 1).trim());
                        } catch (NumberFormatException ignored) {
                            // Unknown size.
                        }
                    }
                    if (total > 0) {
                        job.resolvedUrl = current;
                        job.ranged = true;
                        job.total = total;
                        int pieces = total < MIN_SPLIT_BYTES ? 1 : CONNECTIONS;
                        long size = (total + pieces - 1) / pieces;
                        job.segStart = new long[pieces];
                        job.segEnd = new long[pieces];
                        for (int i = 0; i < pieces; i++) {
                            job.segStart[i] = i * size;
                            job.segEnd[i] = Math.min(total - 1, (i + 1) * size - 1);
                        }
                        job.segDone = new AtomicLongArray(pieces);
                        return;
                    }
                }
                if (code == 200 || code == 206) {
                    job.resolvedUrl = current;
                    job.ranged = false;
                    job.total = connection.getContentLengthLong();
                    job.segStart = new long[] {0};
                    job.segEnd = new long[] {-1};
                    job.segDone = new AtomicLongArray(1);
                    return;
                }
                throw new IOException("The server answered " + code);
            } finally {
                connection.disconnect();
            }
        }
        throw new IOException("Too many redirects");
    }

    private static HttpURLConnection open(Job job, String address, boolean fallbackAgent) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(address).openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(15_000);
        connection.setReadTimeout(30_000);
        boolean hasAgent = false;
        if (job.headers != null) {
            for (Map.Entry<String, String> header : job.headers.entrySet()) {
                if ("user-agent".equalsIgnoreCase(header.getKey())) hasAgent = true;
                connection.setRequestProperty(header.getKey(), header.getValue());
            }
        }
        if (!hasAgent) {
            connection.setRequestProperty("User-Agent",
                    fallbackAgent ? NativePlayerArgs.FALLBACK_USER_AGENT : NativePlayerArgs.BROWSER_USER_AGENT);
        }
        connection.setRequestProperty("Accept-Encoding", "identity");
        return connection;
    }

    /** One piece: keeps asking for the rest of its range until it is all written. */
    private static void segment(Job job, int index) throws Exception {
        int attempts = 0;
        byte[] buffer = new byte[256 * 1024];
        while (!job.cancelled) {
            long start = job.segStart[index];
            long end = job.segEnd[index];
            long done = job.segDone.get(index);
            if (job.ranged && start + done > end) return;
            HttpURLConnection connection = null;
            try {
                connection = open(job, job.resolvedUrl, false);
                if (job.ranged) {
                    connection.setRequestProperty("Range", "bytes=" + (start + done) + "-" + end);
                }
                int code = connection.getResponseCode();
                if (job.ranged && code != 206) throw new IOException("The server answered " + code);
                if (!job.ranged && code != 200) throw new IOException("The server answered " + code);
                try (InputStream in = connection.getInputStream();
                     RandomAccessFile out = new RandomAccessFile(job.file, "rw")) {
                    out.seek(start + done);
                    int read;
                    while (!job.cancelled && (read = in.read(buffer)) != -1) {
                        long room = job.ranged ? end - (start + job.segDone.get(index)) + 1 : Long.MAX_VALUE;
                        int take = (int) Math.min(read, room);
                        if (take <= 0) break;
                        out.write(buffer, 0, take);
                        job.segDone.addAndGet(index, take);
                        attempts = 0;
                        if (job.state.equals(STATE_PAUSED)) job.state = STATE_RUNNING;
                    }
                }
                if (job.cancelled) return;
                if (!job.ranged) return;
                if (start + job.segDone.get(index) > end) return;
                throw new IOException("Connection closed early");
            } catch (IOException error) {
                if (job.cancelled) return;
                String message = error.getMessage() == null ? "" : error.getMessage();
                // A refusal will not change by asking again.
                if (message.startsWith("The server answered 4") && !message.endsWith("429")
                        && !message.endsWith("408")) {
                    throw error;
                }
                attempts++;
                if (attempts > MAX_RETRIES) throw error;
                job.state = STATE_PAUSED;
                Thread.sleep(Math.min(1500L * attempts, 15_000L));
            } finally {
                if (connection != null) connection.disconnect();
            }
        }
    }

    // ---------------------------------------------------------------- saved state

    private static void persist(Context context, Job job) {
        try {
            context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .edit().putString(String.valueOf(job.id), toJson(job).toString()).apply();
        } catch (Exception ignored) {
            // Progress is only a convenience for resuming.
        }
    }

    private static JSONObject toJson(Job job) throws Exception {
        JSONObject json = new JSONObject();
        json.put("id", job.id);
        json.put("url", job.url);
        json.put("resolved", job.resolvedUrl);
        json.put("path", job.file.getAbsolutePath());
        json.put("title", job.title);
        json.put("total", job.total);
        json.put("ranged", job.ranged);
        json.put("state", job.state);
        JSONObject headers = new JSONObject();
        if (job.headers != null) for (Map.Entry<String, String> e : job.headers.entrySet()) headers.put(e.getKey(), e.getValue());
        json.put("headers", headers);
        JSONArray starts = new JSONArray();
        JSONArray ends = new JSONArray();
        JSONArray dones = new JSONArray();
        for (int i = 0; i < job.segStart.length; i++) {
            starts.put(job.segStart[i]);
            ends.put(job.segEnd[i]);
            dones.put(job.segDone.get(i));
        }
        json.put("starts", starts);
        json.put("ends", ends);
        json.put("dones", dones);
        return json;
    }

    private static Job fromJson(JSONObject json) throws Exception {
        Map<String, String> headers = new LinkedHashMap<>();
        JSONObject saved = json.optJSONObject("headers");
        if (saved != null) {
            Iterator<String> keys = saved.keys();
            while (keys.hasNext()) {
                String key = keys.next();
                headers.put(key, saved.optString(key));
            }
        }
        Job job = new Job(json.getLong("id"), json.getString("url"), headers,
                new File(json.getString("path")), json.optString("title"));
        job.resolvedUrl = json.optString("resolved", job.url);
        job.total = json.optLong("total", -1);
        job.ranged = json.optBoolean("ranged", false);
        job.state = json.optString("state", STATE_PENDING);
        JSONArray starts = json.optJSONArray("starts");
        JSONArray ends = json.optJSONArray("ends");
        JSONArray dones = json.optJSONArray("dones");
        int n = starts == null ? 0 : starts.length();
        job.segStart = new long[n];
        job.segEnd = new long[n];
        job.segDone = new AtomicLongArray(n);
        for (int i = 0; i < n; i++) {
            job.segStart[i] = starts.getLong(i);
            job.segEnd[i] = ends == null ? -1 : ends.getLong(i);
            job.segDone.set(i, dones == null ? 0 : dones.getLong(i));
        }
        return job;
    }
}
