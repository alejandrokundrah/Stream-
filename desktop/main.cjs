// STREAM+ for Windows: the same app as the website, in its own window. The pages are bundled
// inside the program, so it opens without the website; the few things that need a server (Music,
// Videos, live scores, the add-on proxy) are read from the deployed site.
const { app, BrowserWindow, protocol, net, shell, session, ipcMain } = require("electron");
const player = require("./player.cjs");
const vlc = require("./player-vlc.cjs");
const downloads = require("./downloads.cjs");
const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");

const SITE = process.env.STREAM_SITE_ORIGIN || "https://www.streammas.fun";
const APP_DIR = path.join(__dirname, "app");

protocol.registerSchemesAsPrivileged([
  {
    scheme: "app",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);

function serve(request) {
  const url = new URL(request.url);
  // Server routes live on the website.
  if (url.pathname.startsWith("/api/")) {
    const init = { method: request.method, headers: request.headers, redirect: "follow" };
    if (request.method !== "GET" && request.method !== "HEAD") {
      init.body = request.body;
      init.duplex = "half";
    }
    return net.fetch(SITE + url.pathname + url.search, init);
  }
  const relative = decodeURIComponent(url.pathname).replace(/^\/+/, "");
  const file = path.normalize(path.join(APP_DIR, relative));
  if (!file.startsWith(APP_DIR)) return new Response("Not found", { status: 404 });
  const target =
    relative && fs.existsSync(file) && fs.statSync(file).isFile()
      ? file
      : path.join(APP_DIR, "index.html");
  return net.fetch(pathToFileURL(target).toString());
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: "#090a0f",
    autoHideMenuBar: true,
    title: "STREAM+",
    icon: path.join(__dirname, "build", "icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      autoplayPolicy: "no-user-gesture-required",
    },
  });
  win.loadURL("app://stream/");
  // Links to other sites open in the browser, not inside the app window.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith("app://")) {
      event.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });
}

const plugins = {
  // VLC is the Windows player; mpv stays only for anyone who chose it explicitly.
  NativePlayer: {
    play: (options) => (options.engine === "mpv" ? player.play(options) : vlc.play(options)),
    openExternal: player.openExternal,
  },
  Downloads: downloads,
};

app.whenReady().then(() => {
  protocol.handle("app", serve);
  downloads.init();
  ipcMain.handle("desktop:call", async (_event, plugin, method, args) => {
    const target = plugins[plugin];
    if (!target || typeof target[method] !== "function")
      throw new Error(`${plugin}.${method} is not available`);
    return target[method](args || {});
  });

  // Streams, add-ons and metadata come from many hosts that do not send CORS headers; a desktop
  // app is not bound by a website's cross-origin rules, the way the Android app is not.
  // The browser asks permission first (a preflight) for requests that carry headers such as
  // Authorization; "*" does not cover that header, so answer with exactly what was asked.
  const asked = new Map();
  session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
    const headers = details.requestHeaders;
    if (details.resourceType === "subFrame") headers["Referer"] = SITE + "/";
    const origin = headers["Origin"];
    const wanted = headers["Access-Control-Request-Headers"];
    if (origin) asked.set(details.id, { origin, wanted });
    callback({ requestHeaders: headers });
  });
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const info = asked.get(details.id);
    asked.delete(details.id);
    const headers = { ...details.responseHeaders };
    if (!details.url.startsWith("app://")) {
      for (const key of Object.keys(headers)) {
        if (key.toLowerCase().startsWith("access-control-")) delete headers[key];
      }
      headers["Access-Control-Allow-Origin"] = [info ? info.origin : "*"];
      headers["Access-Control-Allow-Credentials"] = ["true"];
      headers["Access-Control-Allow-Headers"] = [info && info.wanted ? info.wanted : "*"];
      headers["Access-Control-Allow-Methods"] = ["GET, POST, PUT, PATCH, DELETE, OPTIONS, HEAD"];
      headers["Access-Control-Expose-Headers"] = ["*"];
      if (details.method === "OPTIONS") {
        callback({ responseHeaders: headers, statusLine: "HTTP/1.1 204 No Content" });
        return;
      }
    }
    callback({ responseHeaders: headers });
  });
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
