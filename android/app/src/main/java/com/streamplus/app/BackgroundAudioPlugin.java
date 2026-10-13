package com.streamplus.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.MediaMetadata;
import android.media.session.MediaController;
import android.media.session.MediaSession;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.os.PowerManager;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.media3.common.MediaItem;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.session.MediaSessionService;
import androidx.media3.session.MediaSession;
import androidx.media3.session.DefaultMediaNotificationProvider;
import androidx.media3.session.MediaNotification;
import androidx.media3.session.MediaNotificationManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONException;

@CapacitorPlugin(name = "BackgroundAudio")
public class BackgroundAudioPlugin extends Plugin {

    private static final String CHANNEL_ID = "background_audio_channel";
    private static final int NOTIFICATION_ID = 1001;
    private static final String ACTION_PLAY = "play";
    private static final String ACTION_PAUSE = "pause";
    private static final String ACTION_NEXT = "next";
    private static final String ACTION_PREVIOUS = "previous";
    private static final String ACTION_STOP = "stop";
    private static final String ACTION_SEEK = "seek";

    @PluginMethod
    public void initialize(PluginCall call) {
        Context context = getContext();
        createNotificationChannel(context);
        
        Intent serviceIntent = new Intent(context, BackgroundAudioService.class);
        serviceIntent.setAction(ACTION_PLAY);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.startForegroundService(serviceIntent);
        } else {
            context.startService(serviceIntent);
        }
        
        JSObject result = new JSObject();
        result.put("initialized", true);
        call.resolve(result);
    }

    @PluginMethod
    public void play(PluginCall call) {
        String url = call.getString("url");
        String title = call.getString("title", "");
        String artist = call.getString("artist", "");
        String artworkUrl = call.getString("artworkUrl", "");
        double position = call.getDouble("position", 0);

        Intent intent = new Intent(getContext(), BackgroundAudioService.class);
        intent.setAction(ACTION_PLAY);
        intent.putExtra("url", url);
        intent.putExtra("title", title);
        intent.putExtra("artist", artist);
        intent.putExtra("artworkUrl", artworkUrl);
        intent.putExtra("position", position);
        
        Context context = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.startForegroundService(intent);
        } else {
            context.startService(intent);
        }

        JSObject result = new JSObject();
        result.put("playing", true);
        call.resolve(result);
    }

    @PluginMethod
    public void pause(PluginCall call) {
        sendActionToService(ACTION_PAUSE);
        JSObject result = new JSObject();
        result.put("paused", true);
        call.resolve(result);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        sendActionToService(ACTION_STOP);
        JSObject result = new JSObject();
        result.put("stopped", true);
        call.resolve(result);
    }

    @PluginMethod
    public void seek(PluginCall call) {
        double position = call.getDouble("position", 0);
        Intent intent = new Intent(getContext(), BackgroundAudioService.class);
        intent.setAction(ACTION_SEEK);
        intent.putExtra("position", position);
        getContext().startService(intent);
        
        JSObject result = new JSObject();
        result.put("seeking", true);
        call.resolve(result);
    }

    @PluginMethod
    public void next(PluginCall call) {
        sendActionToService(ACTION_NEXT);
        JSObject result = new JSObject();
        result.put("next", true);
        call.resolve(result);
    }

    @PluginMethod
    public void previous(PluginCall call) {
        sendActionToService(ACTION_PREVIOUS);
        JSObject result = new JSObject();
        result.put("previous", true);
        call.resolve(result);
    }

    @PluginMethod
    public void getState(PluginCall call) {
        // State would be retrieved from the service
        JSObject result = new JSObject();
        result.put("playing", false);
        result.put("position", 0);
        result.put("duration", 0);
        call.resolve(result);
    }

    private void sendActionToService(String action) {
        Intent intent = new Intent(getContext(), BackgroundAudioService.class);
        intent.setAction(action);
        getContext().startService(intent);
    }

    private void createNotificationChannel(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Background Audio",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Background audio playback");
            NotificationManager manager = context.getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    @UnstableApi
    public static class BackgroundAudioService extends MediaSessionService {
        private ExoPlayer player;
        private MediaSession mediaSession;
        private String currentUrl;
        private String currentTitle;
        private String currentArtist;
        private String currentArtworkUrl;

        @Override
        public void onCreate() {
            super.onCreate();
            
            player = new ExoPlayer.Builder(this).build();
            
            mediaSession = new MediaSession(this, player);
            
            MediaNotificationManager notificationManager = new MediaNotificationManager(
                this,
                new DefaultMediaNotificationProvider(this, R.drawable.notification_icon)
            );
            
            // Start as foreground service
            startForeground(NOTIFICATION_ID, createNotification(), 
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q ? 
                Service.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK : 0);
        }

        @Override
        public int onStartCommand(Intent intent, int flags, int startId) {
            if (intent != null && intent.getAction() != null) {
                String action = intent.getAction();
                
                switch (action) {
                    case ACTION_PLAY:
                        String url = intent.getStringExtra("url");
                        if (url != null) {
                            currentUrl = url;
                            currentTitle = intent.getStringExtra("title");
                            currentArtist = intent.getStringExtra("artist");
                            currentArtworkUrl = intent.getStringExtra("artworkUrl");
                            double position = intent.getDoubleExtra("position", 0);
                            playMedia(url, position);
                        } else if (player != null) {
                            player.playWhenReady = true;
                        }
                        break;
                    case ACTION_PAUSE:
                        if (player != null) {
                            player.playWhenReady = false;
                        }
                        break;
                    case ACTION_STOP:
                        if (player != null) {
                            player.stop();
                        }
                        stopForeground(true);
                        stopSelf();
                        break;
                    case ACTION_SEEK:
                        double seekPosition = intent.getDoubleExtra("position", 0);
                        if (player != null) {
                            player.seekTo((long) (seekPosition * 1000));
                        }
                        break;
                    case ACTION_NEXT:
                        // Handle next track
                        break;
                    case ACTION_PREVIOUS:
                        // Handle previous track
                        break;
                }
            }
            return START_STICKY;
        }

        private void playMedia(String url, double position) {
            MediaItem mediaItem = new MediaItem.Builder()
                .setUri(url)
                .setMediaMetadata(new androidx.media3.common.MediaMetadata.Builder()
                    .setTitle(currentTitle != null ? currentTitle : "Unknown Title")
                    .setArtist(currentArtist != null ? currentArtist : "Unknown Artist")
                    .setArtworkUri(currentArtworkUrl != null ? Uri.parse(currentArtworkUrl) : null)
                    .build())
                .build();
            
            player.setMediaItem(mediaItem);
            player.prepare();
            player.seekTo((long) (position * 1000));
            player.playWhenReady = true;
            
            updateNotification();
        }

        private void updateNotification() {
            if (player == null) return;
            
            androidx.media3.common.MediaMetadata metadata = new androidx.media3.common.MediaMetadata.Builder()
                .setTitle(currentTitle != null ? currentTitle : "Unknown Title")
                .setArtist(currentArtist != null ? currentArtist : "Unknown Artist")
                .setArtworkUri(currentArtworkUrl != null ? Uri.parse(currentArtworkUrl) : null)
                .build();
            
            mediaSession.setMetadata(metadata);
            
            PlaybackState state = new PlaybackState.Builder()
                .setState(player.playWhenReady ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                    player.getCurrentPosition(), player.playWhenReady ? 1.0f : 0.0f)
                .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE |
                    PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS |
                    PlaybackState.ACTION_SEEK_TO)
                .build();
            mediaSession.setPlaybackState(state);
        }

        private Notification createNotification() {
            Intent openAppIntent = new Intent(this, MainActivity.class);
            PendingIntent pendingIntent = PendingIntent.getActivity(
                this, 0, openAppIntent, 
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            
            return new NotificationCompat.Builder(this, CHANNEL_ID)
                .setContentTitle(currentTitle != null ? currentTitle : "STREAM+")
                .setContentText(currentArtist != null ? currentArtist : "Playing...")
                .setSmallIcon(R.drawable.notification_icon)
                .setContentIntent(pendingIntent)
                .setOngoing(true)
                .setCategory(NotificationCompat.CATEGORY_TRANSPORT)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .build();
        }

        @Override
        public void onDestroy() {
            if (player != null) {
                player.release();
                player = null;
            }
            if (mediaSession != null) {
                mediaSession.release();
                mediaSession = null;
            }
            stopForeground(true);
            super.onDestroy();
        }

        @Nullable
        @Override
        public IBinder onBind(Intent intent) {
            return null;
        }
    }
}