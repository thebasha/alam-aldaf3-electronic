const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const root = process.cwd();
const bundleId = String(process.env.GITHUB_SHA || "");
if (!/^[a-f0-9]{40}$/i.test(bundleId)) {
  throw new Error("GITHUB_SHA must be a full 40-character commit SHA.");
}
const nativeVersionCode = Number(process.env.OTA_NATIVE_VERSION_CODE || "1");
if (!Number.isInteger(nativeVersionCode) || nativeVersionCode < 1) {
  throw new Error("OTA_NATIVE_VERSION_CODE must be a positive integer.");
}

const source = path.join(root, "www");
if (!fs.existsSync(path.join(source, "index.html")) ||
    !fs.existsSync(path.join(source, "ota-updater.bundle.js"))) {
  throw new Error("The prepared www bundle is incomplete; refusing to publish OTA.");
}

const staging = fs.mkdtempSync(path.join(os.tmpdir(), "kulshi-ota-"));
const bundleDir = path.join(root, "ota", "bundles");
fs.mkdirSync(bundleDir, { recursive: true });
const zipPath = path.join(bundleDir, `${bundleId}.zip`);
const tempZipPath = `${zipPath}.tmp`;

try {
  fs.cpSync(source, staging, { recursive: true });
  if (fs.existsSync(tempZipPath)) fs.unlinkSync(tempZipPath);
  execFileSync("zip", ["-qr", tempZipPath, "."], { cwd: staging, stdio: "inherit" });
  execFileSync("unzip", ["-tq", tempZipPath], { stdio: "inherit" });

  const checksum = crypto.createHash("sha256").update(fs.readFileSync(tempZipPath)).digest("hex");
  // Publish atomically only after the archive passes ZIP integrity validation.
  fs.renameSync(tempZipPath, zipPath);
  const manifest = {
    schemaVersion: 1,
    enabled: String(process.env.OTA_ENABLED || "").toLowerCase() === "true",
    appId: "com.alamaldaf3.electronic",
    nativeVersionCode,
    bundleId,
    bundleUrl: `https://alam-aldaf3-electronic-922f5.web.app/ota/bundles/${bundleId}.zip`,
    sha256: checksum,
    releaseNotes: "تحديث واجهة التطبيق وملفات الويب المتوافقة.",
    publishedAt: new Date().toISOString()
  };
  const manifestPath = path.join(root, "ota", "manifest.json");
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  console.log(JSON.stringify({
    bundleId: manifest.bundleId,
    enabled: manifest.enabled,
    nativeVersionCode: manifest.nativeVersionCode,
    sha256: manifest.sha256,
    zipBytes: fs.statSync(zipPath).size
  }, null, 2));
} finally {
  if (fs.existsSync(tempZipPath)) fs.rmSync(tempZipPath, { force: true });
  fs.rmSync(staging, { recursive: true, force: true });
}
