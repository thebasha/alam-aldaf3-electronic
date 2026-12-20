const fs = require("node:fs");
const path = require("node:path");

const root = process.cwd();
const target = path.join(root, "www");
const files = [
  "index.html",
  "auth-login-standalone.js",
  "firebase.bundle.js",
  "admob.bundle.js",
  "ota-updater.bundle.js",
  "android-lifecycle.bundle.js",
  "aipos.js",
  "taxi-delivery.js",
  "kulshi-refresh.js",
  "kulshi-refresh.css",
  "kulshi-home-square-layout.css",
  "kulshi-personal-features.js",
  "kulshi-personal-features.css",
  "friday-market-reels.js",
  "friday-market-reels.css",
  "site.webmanifest"
];

fs.mkdirSync(target, { recursive: true });
for (const file of files) {
  const source = path.join(root, file);
  if (!fs.existsSync(source)) {
    throw new Error(`Required web asset is missing: ${file}`);
  }
  fs.copyFileSync(source, path.join(target, file));
}

const assets = path.join(root, "assets");
if (!fs.existsSync(assets) || !fs.statSync(assets).isDirectory()) {
  throw new Error("Required assets directory is missing.");
}
fs.cpSync(assets, path.join(target, "assets"), { recursive: true, force: true });
const homeLayout = path.join(target, "kulshi-home-square-layout.css");
if (!fs.existsSync(homeLayout) || fs.statSync(homeLayout).size === 0) {
  throw new Error("Android home layout stylesheet was not copied.");
}
const html = fs.readFileSync(path.join(target, "index.html"), "utf8");
if (!html.includes("kulshi-home-square-layout.css")) {
  throw new Error("Android entry point does not reference the home layout stylesheet.");
}
console.log("Prepared web assets for Android and OTA bundles, including the home layout stylesheet.");
