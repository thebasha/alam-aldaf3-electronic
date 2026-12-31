const fs = require("node:fs");
const path = require("node:path");

const root = process.cwd();
const target = path.join(root, "www");
const files = [
  "index.html",
  "kulshi-feedback.js",
  "kulshi-smart-search.js",
  "kulshi-smart-search.css",
  "kulshi-ops-scanner.js",
  "kulshi-ops-scanner.css",
  "kulshi-home-frame.css",
  "kulshi-home-frame.js",
  "kulshi-approved-unified.css",
  "kulshi-approved-unified.js",
  "owner-center.html",
  "owner-center.css",
  "owner-center.js",
  "auth-login-standalone.js",
  "firebase.bundle.js",
  "admob.bundle.js",
  "ota-updater.bundle.js",
  "android-lifecycle.bundle.js",
  "aipos.js",
  "taxi-delivery.js",
  "kulshi-refresh.js",
  "kulshi-refresh.css",
  "kulshi-reference-design.css",
  "kulshi-home-square-layout.css",
  "kulshi-canonical-ui.css",
  "kulshi-personal-features.js",
  "kulshi-personal-features.css",
  "kulshi-header-shell-fix.css",
  "kulshi-header-shell-fix.js",
  "kulshi-jobs-page.css",
  "kulshi-jobs-page.js",
  "friday-market-reels.js",
  "friday-market-reels.css",
  "kulshi-visual-editor.js",
  "kulshi-social-hub.js",
  "kulshi-private-social.js",
  "kulshi-private-social.css",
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
if (!html.includes("kulshi-home-square-layout.css") || !html.includes("kulshi-personal-features.js")) {
  throw new Error("Android entry point does not reference the home layout stylesheet.");
}
for (const file of ["owner-center.html", "owner-center.css", "owner-center.js"]) {
  const copied = path.join(target, file);
  if (!fs.existsSync(copied) || fs.statSync(copied).size === 0) throw new Error(`Owner portal asset was not copied: ${file}`);
}
console.log("Prepared web assets for Android and OTA bundles, including the protected owner portal.");
