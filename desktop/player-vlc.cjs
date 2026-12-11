// The Windows player: VLC in its own full-screen window, controlled over VLC's local HTTP
// interface so the page learns where playback stopped (for Continue watching) and can skip
// intros, like the Android player does.
const { spawn } = require("node:child_process");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");
const { app } = require("electron");

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

function vlcPath() {
  const candidates = [];
  if (app.isPackaged) candidates.push(path.join(process.resourcesPath, "vlc", "vlc.exe"));
  if (process.env.VLC_PATH) candidates.push(process.env.VLC_PATH);
  for (const root of [process.env["ProgramFiles"], process.env["ProgramFiles(x86)"]]) {
    if (root) candidates.push(path.join(root, "VideoLAN", "VLC", "vlc.exe"));
  }
  return candidates.find((file) => fs.existsSync(file)) || null;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function status(port, password, command) {
  return new Promise((resolve) => {
    const query = command ? `?${command}` : "";
    const request = http.get(
      {
        host: "127.0.0.1",
        port,
        path: `/requests/status.json${query}`,
        auth: `:${password}`,
        timeout: 1500,
      },
      (response) => {
        let body = "";
        response.on("data", (chunk) => (body += chunk));
        response.on("end", () => {
          try {
            resolve(JSON.parse(body));
          } catch {
            resolve(null);
          }
        });
      },
    );
    request.on("error", () => resolve(null));
    request.on("timeout", () => {
      request.destroy();
      resolve(null);
    });
  });
}

let current = null;

async function play(options) {
  if (current) current.kill();
  const exe = vlcPath();
  if (!exe) {
    throw new Error("VLC was not found. Install VLC from videolan.org, then try again.");
  }
  const port = await freePort();
  const password = crypto.randomBytes(8).toString("hex");
  const headers = options.headers || {};
  const agentKey = Object.keys(headers).find((k) => k.toLowerCase() === "user-agent");
  const refererKey = Object.keys(headers).find((k) => k.toLowerCase() === "referer");
  const args = [
    "--fullscreen",
    "--play-and-exit",
    "--no-one-instance",
    "--no-playlist-enqueue",
    "--extraintf=http",
    "--http-host=127.0.0.1",
    `--http-port=${port}`,
    `--http-password=${password}`,
    `--meta-title=${options.title || "STREAM+"}`,
    `--http-user-agent=${agentKey ? headers[agentKey] : BROWSER_UA}`,
    "--network-caching=3000",
  ];
  if (refererKey) args.push(`--http-referrer=${headers[refererKey]}`);
  if (options.startSeconds > 0) args.push(`--start-time=${Math.floor(options.startSeconds)}`);
  for (const sub of options.subtitles || []) args.push(`--sub-file=${sub.url}`);
  args.push("--", options.url);

  return new Promise((resolve, reject) => {
    let child;
    try {
      child = spawn(exe, args, { windowsHide: false });
    } catch {
      reject(new Error("VLC could not start."));
      return;
    }
    current = child;
    let position = 0;
    let duration = 0;
    let everPlayed = false;
    const segments = options.segments || [];
    const skipped = new Set();

    child.once("error", () => reject(new Error("VLC could not start.")));

    const poll = setInterval(async () => {
      const info = await status(port, password);
      if (!info) return;
      if (typeof info.length === "number" && info.length > 0) duration = info.length;
      if (info.state === "playing" || info.state === "paused") {
        everPlayed = true;
        if (typeof info.time === "number") position = info.time;
      }
      if (options.autoSkip && info.state === "playing") {
        const segment = segments.find((s) => position >= s.start && position < s.end - 1);
        if (segment && !skipped.has(segment.start)) {
          skipped.add(segment.start);
          void status(port, password, `command=seek&val=${Math.floor(segment.end)}`);
        }
      }
    }, 1000);

    child.once("exit", (code) => {
      clearInterval(poll);
      current = null;
      if (!everPlayed && code !== 0) {
        resolve({ error: "Playback failed" });
        return;
      }
      const ended = duration > 0 && duration - position < 5;
      resolve({
        positionSeconds: ended ? duration : position,
        durationSeconds: duration,
        ...(options.nextLabel && ended ? { playNext: true } : {}),
      });
    });
  });
}

module.exports = { play };
