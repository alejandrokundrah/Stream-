import type { Plugin } from "vite";
import JavaScriptObfuscator from "javascript-obfuscator";

/**
 * Production-only: obfuscates the browser JS chunks so DevTools → Sources shows
 * unreadable code. Server bundle is left alone. Obfuscation is not encryption —
 * the browser must still be able to run the code — it only makes it hard to read.
 */
export function obfuscateClient(): Plugin {
  return {
    name: "stream-obfuscate-client",
    apply: "build",
    enforce: "post",
    // generateBundle (order: post) runs after Vite has filled in its preload
    // dependency lists; obfuscating earlier scrambles those file names.
    generateBundle: {
      order: "post",
      handler(_options, bundle) {
        if (process.env.NO_OBFUSCATE === "1") return;
        if (this.environment?.name !== "client") return;
        for (const file of Object.values(bundle)) {
          if (file.type !== "chunk" || !file.fileName.endsWith(".js")) continue;
          file.code = obfuscate(file.code);
        }
      },
    },
  };
}

function obfuscate(code: string): string {
  return JavaScriptObfuscator.obfuscate(code, {
    compact: true,
    stringArray: true,
    stringArrayThreshold: 0.75,
    stringArrayEncoding: ["base64"],
    stringArrayRotate: true,
    stringArrayShuffle: true,
    identifierNamesGenerator: "hexadecimal",
    renameGlobals: false,
    controlFlowFlattening: false,
    deadCodeInjection: false,
    selfDefending: false,
    sourceMap: false,
  }).getObfuscatedCode();
}
