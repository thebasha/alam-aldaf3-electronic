const fs = require("node:fs");
const path = require("node:path");

const root = process.cwd();
const target = path.join(root, "www");
const requiredFiles = [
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
  "points-cards-admin.js",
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
  "nearby-location.js",
  "teacher-classrooms.js",
  "kulshi-razer-storefront.css",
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
  "site.webmanifest"
];

function localReferences(html) {
  const refs = new Set();
  const pattern = /<(?:script|link)\b[^>]*?\b(?:src|href)=["']([^"']+)["'][^>]*>/gi;
  for (const match of html.matchAll(pattern)) {
    let value = match[1].trim().split(/[?#]/, 1)[0];
    if (!value || /^(?:[a-z]+:|\/\/|#|data:)/i.test(value)) continue;
    value = value.replace(/^\.\//, "").replace(/^\//, "");
    if (!value || value.startsWith("assets/")) continue;
    refs.add(value);
  }
  return [...refs];
}

function assertInsideRoot(file) {
  const resolved = path.resolve(root, file);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) {
    throw new Error(`Referenced asset escapes the project root: ${file}`);
  }
  return resolved;
}

const htmlPath = path.join(root, "index.html");
if (!fs.existsSync(htmlPath)) throw new Error("The canonical index.html is missing.");
const html = fs.readFileSync(htmlPath, "utf8");
const discoveredFiles = localReferences(html);
const files = [...new Set([...requiredFiles, ...discoveredFiles])];

fs.mkdirSync(target, { recursive: true });
for (const file of files) {
  const source = assertInsideRoot(file);
  if (!fs.existsSync(source) || !fs.statSync(source).isFile()) {
    throw new Error(`Required or referenced web asset is missing: ${file}`);
  }
  const destination = path.join(target, file);
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.copyFileSync(source, destination);
}

const assets = path.join(root, "assets");
if (!fs.existsSync(assets) || !fs.statSync(assets).isDirectory()) {
  throw new Error("Required assets directory is missing.");
}
fs.cpSync(assets, path.join(target, "assets"), { recursive: true, force: true });

for (const file of discoveredFiles) {
  const copied = path.join(target, file);
  if (!fs.existsSync(copied) || !fs.statSync(copied).isFile() || fs.statSync(copied).size === 0) {
    throw new Error(`Referenced asset was not copied into Android/OTA bundle: ${file}`);
  }
}
for (const file of ["owner-center.html", "owner-center.css", "owner-center.js"]) {
  const copied = path.join(target, file);
  if (!fs.existsSync(copied) || fs.statSync(copied).size === 0) {
    throw new Error(`Owner portal asset was not copied: ${file}`);
  }
}
console.log(`Prepared ${files.length} root web assets and all image/font assets for Android and OTA bundles.`);
