package com.streamplus.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

import java.util.List;

/** Keeps downloads alive in the background and shows one progress notification for them. */
public class DownloadService extends Service {

    private static final String CHANNEL = "downloads";
    private static final int ONGOING_ID = 4711;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean foreground = false;

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            List<DownloadEngine.Job> active = DownloadEngine.active();
            if (active.isEmpty()) {
                stopForeground(true);
                stopSelf();
                return;
            }
            show(active);
            handler.postDelayed(this, 1000);
        }
    };

    static void start(Context context) {
        try {
            Intent intent = new Intent(context, DownloadService.class);
            if (Build.VERSION.SDK_INT >= 26) {
                context.startForegroundService(intent);
            } else {
                context.startService(intent);
            }
        } catch (Exception ignored) {
            // The app was in the background: the transfer still runs while the process lives.
        }
    }

    static void finished(Context context, DownloadEngine.Job job, boolean ok) {
        try {
            NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager == null) return;
            channel(manager);
            Notification.Builder builder = Build.VERSION.SDK_INT >= 26
                    ? new Notification.Builder(context, CHANNEL)
                    : new Notification.Builder(context);
            builder.setSmallIcon(R.drawable.notification_icon)
                    .setContentTitle(job.title == null || job.title.isEmpty() ? "Download" : job.title)
                    .setContentText(ok ? "Download complete" : "Download failed")
                    .setAutoCancel(true);
            manager.notify((int) (job.id % 1_000_000L) + 10, builder.build());
        } catch (Exception ignored) {
            // Notifications may be switched off.
        }
    }

    private static void channel(NotificationManager manager) {
        if (Build.VERSION.SDK_INT >= 26 && manager.getNotificationChannel(CHANNEL) == null) {
            manager.createNotificationChannel(
                    new NotificationChannel(CHANNEL, "Downloads", NotificationManager.IMPORTANCE_LOW));
        }
    }

    private Notification build(List<DownloadEngine.Job> active) {
        long done = 0;
        long total = 0;
        boolean known = true;
        for (DownloadEngine.Job job : active) {
            done += job.downloaded();
            if (job.total > 0) total += job.total;
            else known = false;
        }
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(this, CHANNEL)
                : new Notification.Builder(this);
        String title = active.size() == 1 && active.get(0).title != null && !active.get(0).title.isEmpty()
                ? active.get(0).title
                : active.size() + " downloads";
        builder.setSmallIcon(R.drawable.notification_icon)
                .setContentTitle(title)
                .setOngoing(true)
                .setOnlyAlertOnce(true);
        if (known && total > 0) {
            builder.setProgress(1000, (int) Math.min(1000, done * 1000 / total), false)
                    .setContentText((int) (done * 100 / total) + "%");
        } else {
            builder.setProgress(0, 0, true);
        }
        return builder.build();
    }

    private void show(List<DownloadEngine.Job> active) {
        Notification notification = build(active);
        if (!foreground) {
            foreground = true;
            if (Build.VERSION.SDK_INT >= 29) {
                startForeground(ONGOING_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
            } else {
                startForeground(ONGOING_ID, notification);
            }
        } else {
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) manager.notify(ONGOING_ID, notification);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) channel(manager);
        // After the system restarts the service, unfinished downloads pick up where they stopped.
        DownloadEngine.init(getApplicationContext());
        List<DownloadEngine.Job> active = DownloadEngine.active();
        if (active.isEmpty()) {
            // Started before the first job registered: still must call startForeground promptly.
            Notification.Builder builder = Build.VERSION.SDK_INT >= 26
                    ? new Notification.Builder(this, CHANNEL)
                    : new Notification.Builder(this);
            builder.setSmallIcon(R.drawable.notification_icon).setContentTitle("Downloads");
            if (!foreground) {
                foreground = true;
                if (Build.VERSION.SDK_INT >= 29) {
                    startForeground(ONGOING_ID, builder.build(), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
                } else {
                    startForeground(ONGOING_ID, builder.build());
                }
            }
        } else {
            show(active);
        }
        handler.removeCallbacks(tick);
        handler.postDelayed(tick, 1000);
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(tick);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
