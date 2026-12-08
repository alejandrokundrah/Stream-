// Offline downloads for Windows: the file is cut into pieces fetched in parallel (the same idea
// as the Android downloader), each piece resumes after a dropped connection, and progress is
// saved so unfinished downloads carry on the next time the app opens.
const { app } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const CONNECTIONS = 8;
const MIN_SPLIT = 4 * 1024 * 1024;
const MAX_RETRIES = 12;
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

const jobs = new Map();
let nextId = Date.now();
let stateFile = null;
let dir = null;

function paths() {
  if (dir) return;
  let videos;
  try {
    videos = app.getPath("videos");
  } catch {
    videos = app.getPath("userData");
  }
  dir = path.join(videos, "STREAM+");
  fs.mkdirSync(dir, { recursive: true });
  stateFile = path.join(app.getPath("userData"), "downloads.json");
}

function persist() {
  try {
    const out = [];
    for (const job of jobs.values()) {
      out.push({
        id: job.id, url: job.url, headers: job.headers, file: job.file, title: job.title,
        total: job.total, ranged: job.ranged, state: job.state, resolved: job.resolved,
        segs: job.segs, error: job.error,
      });
    }
    fs.writeFileSync(stateFile, JSON.stringify(out));
  } catch {
    // Progress is only a convenience for resuming.
  }
}

function downloaded(job) {
  return job.segs.reduce((sum, s) => sum + s.done, 0);
}

function requestHeaders(job, extra, fallbackAgent) {
  const headers = { ...(job.headers || {}), ...extra };
  if (!Object.keys(headers).some((k) => k.toLowerCase() === "user-agent")) {
    headers["User-Agent"] = fallbackAgent ? "StreamPlayer/1.0" : BROWSER_UA;
  }
  headers["Accept-Encoding"] = "identity";
  return headers;
}

async function probe(job) {
  let fallback = false;
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await fetch(job.url, {
      headers: requestHeaders(job, { Range: "bytes=0-0" }, fallback),
      redirect: "follow",
    });
    if ((response.status === 403 || response.status === 428) && !fallback) {
      fallback = true;
      response.body?.cancel().catch(() => undefined);
      continue;
    }
    job.resolved = response.url || job.url;
    const range = response.headers.get("content-range");
    const total = range && range.includes("/") ? Number(range.split("/").pop()) : NaN;
    const length = Number(response.headers.get("content-length"));
    response.body?.cancel().catch(() => undefined);
    if (response.status === 206 && total > 0) {
      job.ranged = true;
      job.total = total;
      const pieces = total < MIN_SPLIT ? 1 : CONNECTIONS;
      const size = Math.ceil(total / pieces);
      job.segs = Array.from({ length: pieces }, (_, i) => ({
        start: i * size,
        end: Math.min(total - 1, (i + 1) * size - 1),
        done: 0,
      }));
      return;
    }
    if (response.status === 200 || response.status === 206) {
      job.ranged = false;
      job.total = length > 0 ? length : 0;
      job.segs = [{ start: 0, end: -1, done: 0 }];
      return;
    }
    throw new Error(`The server answered ${response.status}`);
  }
  throw new Error("The server refused the download");
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function segment(job, seg, handle) {
  let attempts = 0;
  while (!job.cancelled) {
    const from = seg.start + seg.done;
    if (job.ranged && from > seg.end) return;
    try {
      const response = await fetch(job.resolved, {
        headers: requestHeaders(job, job.ranged ? { Range: `bytes=${from}-${seg.end}` } : {}, false),
        redirect: "follow",
      });
      if (job.ranged ? response.status !== 206 : response.status !== 200) {
        const error = new Error(`The server answered ${response.status}`);
        error.fatal = response.status >= 400 && response.status < 500 && response.status !== 429 && response.status !== 408;
        throw error;
      }
      const reader = response.body.getReader();
      let position = from;
      for (;;) {
        if (job.cancelled) {
          await reader.cancel().catch(() => undefined);
          return;
        }
        const { done, value } = await reader.read();
        if (done) break;
        let chunk = value;
        if (job.ranged) {
          const room = seg.end - position + 1;
          if (room <= 0) break;
          if (chunk.length > room) chunk = chunk.subarray(0, room);
        }
        await handle.write(chunk, 0, chunk.length, position);
        position += chunk.length;
        seg.done += chunk.length;
        attempts = 0;
        if (job.state === "paused") job.state = "running";
      }
      if (!job.ranged || seg.start + seg.done > seg.end) return;
      throw new Error("Connection closed early");
    } catch (error) {
      if (job.cancelled) return;
      if (error.fatal) throw error;
      attempts += 1;
      if (attempts > MAX_RETRIES) throw error;
      job.state = "paused";
      await sleep(Math.min(1500 * attempts, 15000));
    }
  }
}

async function run(job) {
  try {
    if (!job.segs.length || job.total < 0) await probe(job);
    if (job.cancelled) return;
    const handle = await fs.promises.open(job.file, fs.existsSync(job.file) ? "r+" : "w+");
    try {
      if (job.ranged && job.total > 0) await handle.truncate(job.total);
      job.state = "running";
      persist();
      const timer = setInterval(persist, 2000);
      try {
        await Promise.all(job.segs.map((seg) => segment(job, seg, handle)));
      } finally {
        clearInterval(timer);
      }
    } finally {
      await handle.close();
    }
    if (job.cancelled) return;
    if (!job.ranged) job.total = downloaded(job);
    job.state = "complete";
  } catch (error) {
    if (job.cancelled) return;
    job.state = "failed";
    job.error = error && error.message ? error.message : "Download failed";
  }
  persist();
}

function init() {
  paths();
  try {
    const saved = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    for (const entry of saved) {
      const job = { ...entry, cancelled: false };
      jobs.set(job.id, job);
      if (["running", "paused", "pending"].includes(job.state)) run(job);
    }
  } catch {
    // No saved downloads yet.
  }
}

function start({ url, fileName, title, headers }) {
  paths();
  const safe = String(fileName || "video.mp4").replace(/[\\/:*?"<>|]/g, "_");
  const job = {
    id: ++nextId, url, headers: headers || {}, file: path.join(dir, safe), title: title || safe,
    total: -1, ranged: false, state: "pending", resolved: url, segs: [], error: "", cancelled: false,
  };
  jobs.set(job.id, job);
  persist();
  run(job);
  return { id: job.id };
}

function status({ ids }) {
  const items = (ids || []).map((id) => {
    const job = jobs.get(id);
    if (!job) return { id, state: "missing", downloaded: 0, total: 0 };
    return {
      id,
      state: job.state,
      downloaded: downloaded(job),
      total: Math.max(job.total, 0),
      ...(job.state === "complete" ? { uri: pathToFileURL(job.file).href } : {}),
    };
  });
  return { items };
}

function remove({ ids }) {
  for (const id of ids || []) {
    const job = jobs.get(id);
    if (!job) continue;
    job.cancelled = true;
    jobs.delete(id);
    setTimeout(() => fs.promises.rm(job.file, { force: true }).catch(() => undefined), 500);
  }
  persist();
}

module.exports = { init, start, status, remove };
