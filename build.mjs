import { cp, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.dirname(fileURLToPath(import.meta.url));
const output = path.join(root, "dist");

const siteFiles = [
  "index.html",
  "styles.css",
  "community.js",
  "appwrite-client.js",
  "sw.js",
  "manifest.webmanifest",
  "assets"
];

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

for (const file of siteFiles) {
  await cp(path.join(root, file), path.join(output, file), {
    recursive: true,
    force: true
  });
}

await build({
  entryPoints: [path.join(root, "app.js")],
  outfile: path.join(output, "app.js"),
  bundle: true,
  platform: "browser",
  format: "esm",
  target: ["es2020"],
  minify: true,
  sourcemap: false,
  logLevel: "info"
});

console.log("LuxChat static site prepared in dist/ with bundled Appwrite SDK.");
