// Produce one HTML file with the script and stylesheet inlined.
// The result, dist/DreamWriter.html, opens in any modern browser. No dev server and no ROM inside.

import { build } from "vite";
import { readFileSync, renameSync, rmSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { sha1Hex, EXPECTED_SHA1, ROM_SIZE } from "../src/files.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = resolve(root, "dist");
const outFile = resolve(outDir, "DreamWriter.html");

rmSync(outDir, { recursive: true, force: true });

await build({
  root,
  configFile: resolve(root, "vite.config.js"),
  logLevel: "info",
});

renameSync(resolve(outDir, "index.html"), outFile);
const html = readFileSync(outFile, "utf8");
const problems = [];
if (/<script[^>]+src=/i.test(html)) problems.push("script src was not inlined");
if (/<link[^>]+stylesheet/i.test(html)) problems.push("stylesheet link was not inlined");
if (!html.includes("DreamWriter")) problems.push("page title/content missing");
if (html.includes("8838dcbcd7f6be282bb8ed1d7f97187b45f00a58") === false) {
  problems.push("expected SHA-1 check missing");
}
const size = statSync(outFile).size;
if (size > 2_000_000) problems.push(`file is unexpectedly large (${size} bytes); the ROM may have been embedded`);
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}

const abc = sha1Hex(new Uint8Array([0x61, 0x62, 0x63]));
if (abc !== "a9993e364706816aba3e25717850c26c9cd0d89d") {
  console.error(`SHA-1 self-check failed: ${abc}`);
  process.exit(1);
}
console.log(`wrote ${outFile}`);
console.log(`bytes ${size}`);
console.log(`sha1 self-check ok`);
console.log(`stock ROM constant ${EXPECTED_SHA1} size ${ROM_SIZE}`);
