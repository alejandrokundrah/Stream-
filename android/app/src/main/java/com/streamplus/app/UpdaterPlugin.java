package com.streamplus.app;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.util.Log;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "Updater")
public class UpdaterPlugin extends Plugin {

    private static final String TAG = "UpdaterPlugin";
    private static final String GITHUB_API_URL = "https://api.github.com/repos/alejandrokundrah/Stream-/releases/latest";
    private static final String APK_FILE_NAME = "app-debug.apk";
    private static final int REQUEST_INSTALL_PERMISSION = 1001;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private DownloadManager downloadManager;
    private long downloadId = -1;
    private BroadcastReceiver downloadReceiver;
    private PluginCall pendingInstallCall;

    @PluginMethod
    public void checkForUpdate(PluginCall call) {
        executor.execute(() -> {
            try {
                URL url = new URL(GITHUB_API_URL);
                HttpURLConnection conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setRequestProperty("Accept", "application/vnd.github.v3+json");
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(10000);

                int responseCode = conn.getResponseCode();
                if (responseCode != 200) {
                    call.reject("Failed to check for updates: HTTP " + responseCode);
                    return;
                }

                java.io.InputStream is = conn.getInputStream();
                String json = new String(is.readAllBytes());
                is.close();

                JSONObject release = new JSONObject(json);
                String tagName = release.getString("tag_name");
                String assetUrl = null;

                org.json.JSONArray assets = release.getJSONArray("assets");
                for (int i = 0; i < assets.length(); i++) {
                    JSONObject asset = assets.getJSONObject(i);
                    if (APK_FILE_NAME.equals(asset.getString("name"))) {
                        assetUrl = asset.getString("browser_download_url");
                        break;
                    }
                }

                if (assetUrl == null) {
                    call.reject("No APK found in latest release");
                    return;
                }

                int currentVersionCode = getContext().getPackageManager()
                        .getPackageInfo(getContext().getPackageName(), 0).versionCode;

                String[] parts = tagName.replace("v", "").split("-");
                int latestVersionCode = Integer.parseInt(parts[parts.length - 1]);

                JSObject result = new JSObject();
                result.put("hasUpdate", latestVersionCode > currentVersionCode);
                result.put("currentVersion", currentVersionCode);
                result.put("latestVersion", latestVersionCode);
                result.put("tagName", tagName);
                result.put("downloadUrl", assetUrl);
                result.put("releaseNotes", release.optString("body", ""));

                call.resolve(result);

            } catch (Exception e) {
                Log.e(TAG, "Error checking for update", e);
                call.reject("Error checking for update: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String downloadUrl = call.getString("downloadUrl");
        if (downloadUrl == null) {
            call.reject("downloadUrl is required");
            return;
        }

        pendingInstallCall = call;

        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity not available");
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            boolean canInstall = activity.getPackageManager().canRequestPackageInstalls();
            if (!canInstall) {
                JSObject result = new JSObject();
                result.put("needsPermission", true);
                call.resolve(result);
                return;
            }
        }

        startDownload(downloadUrl, call);
    }

    @PluginMethod
    public void requestInstallPermission(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity not available");
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            boolean canInstall = activity.getPackageManager().canRequestPackageInstalls();
            if (canInstall) {
                JSObject result = new JSObject();
                result.put("granted", true);
                call.resolve(result);
                return;
            }

            // Launch settings - user must grant permission and return to app
            Intent intent = new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
            intent.setData(Uri.parse("package:" + activity.getPackageName()));
            activity.startActivityForResult(intent, REQUEST_INSTALL_PERMISSION);

            // Return immediately - user will need to check again after granting permission
            JSObject result = new JSObject();
            result.put("granted", false);
            result.put("needsUserAction", true);
            call.resolve(result);
        } else {
            JSObject result = new JSObject();
            result.put("granted", true);
            call.resolve(result);
        }
    }

    private void startDownload(String downloadUrl, PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity not available");
            return;
        }

        downloadManager = (DownloadManager) activity.getSystemService(Context.DOWNLOAD_SERVICE);

        DownloadManager.Request request = new DownloadManager.Request(Uri.parse(downloadUrl));
        request.setTitle("STREAM+ Update");
        request.setDescription("Downloading new version...");
        request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
        request.setDestinationInExternalFilesDir(activity, Environment.DIRECTORY_DOWNLOADS, APK_FILE_NAME);
        request.setAllowedOverMetered(true);
        request.setAllowedOverRoaming(false);

        downloadId = downloadManager.enqueue(request);

        registerDownloadReceiver(activity);

        JSObject result = new JSObject();
        result.put("downloadStarted", true);
        call.resolve(result);
    }

    private void registerDownloadReceiver(Activity activity) {
        if (downloadReceiver != null) {
            try {
                activity.unregisterReceiver(downloadReceiver);
            } catch (Exception ignored) {}
        }

        downloadReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                long id = intent.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -1);
                if (id == downloadId) {
                    activity.unregisterReceiver(this);
                    onDownloadComplete(context);
                }
            }
        };

        activity.registerReceiver(downloadReceiver, new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE));
    }

    private void onDownloadComplete(Context context) {
        DownloadManager.Query query = new DownloadManager.Query();
        query.setFilterById(downloadId);

        try (android.database.Cursor cursor = downloadManager.query(query)) {
            if (cursor != null && cursor.moveToFirst()) {
                int columnIndex = cursor.getColumnIndex(DownloadManager.COLUMN_STATUS);
                int status = cursor.getInt(columnIndex);

                if (status == DownloadManager.STATUS_SUCCESSFUL) {
                    String localPath = cursor.getString(cursor.getColumnIndex(DownloadManager.COLUMN_LOCAL_URI));
                    installApk(context, localPath);
                } else {
                    int reasonIndex = cursor.getColumnIndex(DownloadManager.COLUMN_REASON);
                    int reason = cursor.getInt(reasonIndex);
                    if (pendingInstallCall != null) {
                        pendingInstallCall.reject("Download failed: " + reason);
                        pendingInstallCall = null;
                    }
                }
            }
        } catch (Exception e) {
            Log.e(TAG, "Error checking download status", e);
            if (pendingInstallCall != null) {
                pendingInstallCall.reject("Error: " + e.getMessage());
                pendingInstallCall = null;
            }
        }
    }

    private void installApk(Context context, String localUri) {
        try {
            File file = new File(localUri);
            Uri apkUri;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                apkUri = FileProvider.getUriForFile(
                        context,
                        context.getPackageName() + ".fileprovider",
                        file);
            } else {
                apkUri = Uri.fromFile(file);
            }

            Intent intent = new Intent(Intent.ACTION_INSTALL_PACKAGE);
            intent.setData(apkUri);
            intent.setFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            intent.putExtra(Intent.EXTRA_INSTALLER_PACKAGE_NAME, context.getPackageName());

            Activity activity = getActivity();
            if (activity != null) {
                activity.startActivity(intent);
            }

            if (pendingInstallCall != null) {
                JSObject result = new JSObject();
                result.put("installStarted", true);
                pendingInstallCall.resolve(result);
                pendingInstallCall = null;
            }

        } catch (Exception e) {
            Log.e(TAG, "Error installing APK", e);
            if (pendingInstallCall != null) {
                pendingInstallCall.reject("Install failed: " + e.getMessage());
                pendingInstallCall = null;
            }
        }
    }

    @Override
    protected void handleOnDestroy() {
        super.handleOnDestroy();
        executor.shutdown();
        if (downloadReceiver != null) {
            try {
                getActivity().unregisterReceiver(downloadReceiver);
            } catch (Exception ignored) {}
        }
    }
}