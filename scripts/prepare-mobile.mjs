import { readdir, writeFile } from "node:fs/promises";

const publicDir = ".output/public";
const assets = await readdir(`${publicDir}/assets`);
const jsAsset = assets.find((asset) => asset.startsWith("index-") && asset.endsWith(".js"));
const cssAsset = assets.find((asset) => asset.endsWith(".css"));

if (!jsAsset) throw new Error("Could not find the generated client entry");

const routerBootstrap = `<script>self.$R=self.$R||{};self.$_TSR={h(){this.hydrated=!0,this.c()},e(){this.streamEnded=!0,this.c()},c(){this.hydrated&&this.streamEnded&&(delete self.$_TSR,delete self.$R.tsr)},p(e){this.initialized?e():this.buffer.push(e)},buffer:[],router:{matches:[]}}</script>`;

const failureGuard = `<script>(function(){function ready(){var r=document.getElementById("root");return !r||r.childElementCount>0}function show(m){if(ready())return;var h=document.getElementById("root")||document.body;if(!h)return;var b=document.createElement("pre");b.style.cssText="position:fixed;inset:0;z-index:2147483647;margin:0;padding:16px;background:#09090b;color:#f87171;font:12px/1.6 monospace;white-space:pre-wrap;overflow:auto";b.textContent=m;h.appendChild(b)}function text(e){var r=e&&(e.reason||e.error);if(r&&r.message)return r.message;if(e&&e.message)return e.message;return String(r||"unknown error")}window.addEventListener("error",function(e){show("STREAM+ could not start.\\n\\n"+text(e))});window.addEventListener("unhandledrejection",function(e){show("STREAM+ could not start.\\n\\n"+text(e))});setTimeout(function(){show("STREAM+ could not start.\\n\\nThe shell loaded but nothing rendered. This APK is out of date - reinstall the latest build.")},8000)})()</script>`;

// The web build gets these from the server-rendered shell (routes/__root.tsx). The APK serves this
// static file instead, so without them the page starts in the default light theme (a white flash
// after the splash) and Home can paint before "Who's watching?".
const themeBoot = `try{var d=document.documentElement,t=localStorage.getItem("streamplus:theme"),a=localStorage.getItem("streamplus:accent");if(t===null||t==="dark"||(t==="system"&&!matchMedia("(prefers-color-scheme: light)").matches))d.classList.add("dark");d.dataset.streamAccent=a||"red"}catch(e){}`;
const launchPendingStyle = `html.dark,html.dark body{background:#090a0f}html.launch-pending{color-scheme:dark}html.launch-pending,html.launch-pending body{background:#090a0f}html.launch-pending body>*{visibility:hidden;animation:launchReveal 0s 6s forwards}@keyframes launchReveal{to{visibility:visible}}`;
const launchPendingBoot = `try{if(sessionStorage.getItem('streamplus:profile-picked-this-launch')!=='1')document.documentElement.classList.add('launch-pending')}catch(e){}`;

await writeFile(
  `${publicDir}/index.html`,
  `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#09090b"><meta name="mobile-web-app-capable" content="yes"><link rel="icon" href="/stream-logo.svg"><style>${launchPendingStyle}</style><script>${themeBoot}</script><script>${launchPendingBoot}</script>${cssAsset ? `<link rel="stylesheet" href="/assets/${cssAsset}">` : ""}<title>STREAM+</title></head><body><div id="root"></div>${routerBootstrap}${failureGuard}<script type="module" src="/assets/${jsAsset}"></script></body></html>`,
);
