const test = require("node:test");
const assert = require("node:assert/strict");
const otaNativeVersion = require("../ota/native-version.json");
const {
  validateOtaManifest,
  shouldStageOtaBundle,
  OTA_APP_ID
} = require("../ota-update-policy.js");

const bundleId = "a".repeat(40);
const checksum = "b".repeat(64);
const valid = {
  schemaVersion: 1,
  enabled: true,
  appId: OTA_APP_ID,
  nativeVersionCode: otaNativeVersion.versionCode,
  bundleId,
  bundleUrl: `https://alam-aldaf3-electronic-922f5.web.app/ota/bundles/${bundleId}.zip`,
  sha256: checksum
};

test("OTA compatibility target is a valid released Android version", () => {
  assert.ok(Number.isInteger(otaNativeVersion.versionCode));
  assert.ok(otaNativeVersion.versionCode >= 3);
  assert.match(otaNativeVersion.versionName, /^1\\.0\\.\\d+$/);
});

test("accepts only a valid bundle for this app and native version", () => {
  const result = validateOtaManifest(valid, otaNativeVersion.versionCode);
  assert.equal(result.ok, true);
  assert.equal(result.bundleId, bundleId);
  assert.equal(result.checksum, checksum);
});

test("keeps updates disabled unless explicitly enabled", () => {
  assert.equal(validateOtaManifest({ ...valid, enabled: false }, otaNativeVersion.versionCode).ok, false);
});

test("rejects another app identifier", () => {
  assert.equal(validateOtaManifest({ ...valid, appId: "com.other.app" }, otaNativeVersion.versionCode).ok, false);
});

test("rejects a bundle built for a different native binary", () => {
  assert.equal(validateOtaManifest(valid, otaNativeVersion.versionCode - 1).ok, false);
});

test("rejects non-HTTPS and untrusted bundle hosts", () => {
  assert.equal(validateOtaManifest({ ...valid, bundleUrl: valid.bundleUrl.replace("https:", "http:") }, otaNativeVersion.versionCode).ok, false);
  assert.equal(validateOtaManifest({ ...valid, bundleUrl: valid.bundleUrl.replace("alam-aldaf3-electronic-922f5.web.app", "evil.example") }, otaNativeVersion.versionCode).ok, false);
});

test("rejects paths that do not match the declared bundle identifier", () => {
  assert.equal(validateOtaManifest({ ...valid, bundleUrl: "https://alam-aldaf3-electronic-922f5.web.app/ota/bundles/other.zip" }, otaNativeVersion.versionCode).ok, false);
});

test("rejects malformed bundle identifiers and checksums", () => {
  assert.equal(validateOtaManifest({ ...valid, bundleId: "../bad" }, otaNativeVersion.versionCode).ok, false);
  assert.equal(validateOtaManifest({ ...valid, sha256: "not-a-checksum" }, otaNativeVersion.versionCode).ok, false);
});

test("rejects malformed manifests", () => {
  assert.equal(validateOtaManifest(null, otaNativeVersion.versionCode).ok, false);
  assert.equal(validateOtaManifest([], otaNativeVersion.versionCode).ok, false);
});

test("does not stage the bundle already running or already staged", () => {
  assert.equal(shouldStageOtaBundle(bundleId, bundleId, null, []), false);
  assert.equal(shouldStageOtaBundle(bundleId, null, bundleId, []), false);
});

test("does not retry a bundle that the native updater blocked after rollback", () => {
  assert.equal(shouldStageOtaBundle(bundleId, null, null, [bundleId]), false);
});

test("allows a new, valid bundle when it is not current, staged or blocked", () => {
  assert.equal(shouldStageOtaBundle(bundleId, "c".repeat(40), null, ["d".repeat(40)]), true);
});

test("rejects malformed bundle identifiers before staging", () => {
  assert.equal(shouldStageOtaBundle("../bad", null, null, []), false);
});
