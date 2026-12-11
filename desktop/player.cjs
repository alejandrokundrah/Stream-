// The Windows "native player": mpv in its own window, driven over its JSON IPC pipe, so the
// page learns where playback stopped (for Continue watching) and can skip intros, like the
// Android player does.
const { spawn } = require("node:child_process");
const net = require("node:net");
const path = require("node:path");
const fs = require("node:fs");
const { shell, app } = require("electron");
const { fileURLToPath } = require("node:url");

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

function mpvPath() {
  if (app.isPackaged) return path.join(process.resourcesPath, "mpv", "mpv.exe");
  return process.env.MPV_PATH || "mpv";
}

function connect(pipe, attempts = 40) {
  return new Promise((resolve, reject) => {
    const tryOnce = (left) => {
      const socket = net.connect(pipe);
      socket.once("connect", () => resolve(socket));
      socket.once("error", () => {
        socket.destroy();
        if (left <= 0) reject(new Error("no ipc"));
        else setTimeout(() => tryOnce(left - 1), 150);
      });
    };
    tryOnce(attempts);
  });
}

function uiScript() {
  return app.isPackaged
    ? path.join(process.resourcesPath, "player-ui", "stream-ui.lua")
    : path.join(__dirname, "player-ui", "stream-ui.lua");
}

let current = null;
let hostWindow = null;

/** The app window mpv draws into, so the video plays inside STREAM+ instead of a second window. */
function setWindow(win) {
  hostWindow = win;
}

function windowHandle() {
  if (!hostWindow || hostWindow.isDestroyed()) return null;
  const buffer = hostWindow.getNativeWindowHandle();
  return String(buffer.length >= 8 ? buffer.readBigUInt64LE(0) : buffer.readUInt32LE(0));
}

async function play(options) {
  if (current) current.kill();
  const pipe = `\\\\.\\pipe\\streamplus-mpv-${process.pid}-${Date.now()}`;
  const headers = options.headers || {};
  const agent = Object.keys(headers).find((k) => k.toLowerCase() === "user-agent");
  const handle = windowHandle();
  const args = [
    `--input-ipc-server=${pipe}`,
    "--force-window=immediate",
    // Embedded: mpv fills the app window. Without a window it opens full screen on its own.
    ...(handle ? [`--wid=${handle}`] : ["--fullscreen"]),
    `--title=${options.title || "STREAM+"}`,
    `--user-agent=${agent ? headers[agent] : BROWSER_UA}`,
    "--keep-open=no",
    "--save-position-on-quit=no",
    "--hwdec=auto-safe",
    "--cache=yes",
    "--cache-secs=60",
    "--demuxer-readahead-secs=30",
    "--network-timeout=30",
    "--stream-lavf-o=reconnect=1,reconnect_streamed=1,reconnect_delay_max=5",
    "--osd-font-size=32",
    "--osc=no",
    "--osd-bar=no",
    "--cursor-autohide=2000",
    `--force-media-title=${options.title || "STREAM+"}`,
    `--script=${uiScript()}`,
  ];
  if (options.startSeconds > 0) args.push(`--start=${Math.floor(options.startSeconds)}`);
  for (const [key, value] of Object.entries(headers)) {
    if (key !== agent) args.push(`--http-header-fields-append=${key}: ${value}`);
  }
  args.push("--", options.url);

  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(mpvPath(), args, { windowsHide: false });
    } catch (error) {
      reject(new Error("The video player (mpv) could not start."));
      return;
    }
    current = child;
    const wasFullScreen = handle ? hostWindow.isFullScreen() : false;
    if (handle) hostWindow.setFullScreen(true);
    let position = 0;
    let duration = 0;
    let socket = null;
    const shown = new Set();
    const segments = options.segments || [];
    const send = (command) => socket && socket.write(JSON.stringify({ command }) + "\n");
    const activeSegment = () =>
      segments.find((s) => position >= s.start && position < s.end - 1);

    child.once("error", () => reject(new Error("The video player (mpv) was not found.")));
    child.once("exit", (code) => {
      current = null;
      if (handle && hostWindow && !hostWindow.isDestroyed()) {
        hostWindow.setFullScreen(wasFullScreen);
        hostWindow.focus();
      }
      if (socket) socket.destroy();
      if (position === 0 && code !== 0) {
        resolve({ error: "Playback failed" });
        return;
      }
      const ended = duration > 0 && duration - position < 5;
      resolve({
        positionSeconds: position,
        durationSeconds: duration,
        ...(options.nextLabel && ended ? { playNext: true } : {}),
      });
    });

    connect(pipe)
      .then((s) => {
        socket = s;
        let buffer = "";
        s.on("data", (chunk) => {
          buffer += chunk.toString("utf8");
          let index;
          while ((index = buffer.indexOf("\n")) >= 0) {
            const line = buffer.slice(0, index);
            buffer = buffer.slice(index + 1);
            let event;
            try {
              event = JSON.parse(line);
            } catch {
              continue;
            }
            if (event.event === "property-change" && typeof event.data === "number") {
              if (event.name === "time-pos") {
                position = event.data;
                const segment = activeSegment();
                if (segment) {
                  if (options.autoSkip) {
                    send(["seek", segment.end, "absolute"]);
                  } else if (!shown.has(segment.start)) {
                    shown.add(segment.start);
                    const what = segment.type === "recap" ? "recap" : segment.type === "outro" ? "credits" : "intro";
                    send(["show-text", `Press S to skip the ${what}`, 5000]);
                  }
                }
              } else if (event.name === "duration") {
                duration = event.data;
              }
            } else if (event.event === "client-message" && event.args && event.args[0] === "stream-skip") {
              const segment = activeSegment();
              if (segment) send(["seek", segment.end, "absolute"]);
            }
          }
        });
        s.on("error", () => undefined);
        send(["observe_property", 1, "time-pos"]);
        send(["observe_property", 2, "duration"]);
        send(["keybind", "s", "script-message stream-skip"]);
        // Add-on subtitles join the list with a readable name.
        (options.subtitles || []).forEach((sub, index) => {
          const name = sub.label || sub.lang || `Subtitles ${index + 1}`;
          send(["sub-add", sub.url, index === 0 ? "auto" : "auto", name, sub.lang || "und"]);
        });
      })
      .catch(() => undefined);
  });
}

async function openExternal({ url }) {
  if (/^file:/i.test(url)) {
    await shell.openPath(fileURLToPath(url));
  } else {
    await shell.openExternal(url);
  }
}

module.exports = { play, openExternal, setWindow };
