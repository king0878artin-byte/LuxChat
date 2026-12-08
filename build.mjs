import { cp, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const output = path.join(root, "dist");

const siteFiles = [
  "index.html",
  "app.js",
  "appwrite-client.js",
  "community.js",
  "styles.css",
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

console.log(`LuxChat static site prepared in dist/ (${siteFiles.length} entries).`);
