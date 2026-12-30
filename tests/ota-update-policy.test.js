const test = require("node:test");
const assert = require("node:assert/strict");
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
  nativeVersionCode: 1264,
  bundleId,
  bundleUrl: `https://alam-aldaf3-electronic-922f5.web.app/ota/bundles/${bundleId}.zip`,
  sha256: checksum
};

test("accepts only a valid bundle for this app and native version", () => {
  const result = validateOtaManifest(valid, 1264);
  assert.equal(result.ok, true);
  assert.equal(result.bundleId, bundleId);
  assert.equal(result.checksum, checksum);
});

test("keeps updates disabled unless explicitly enabled", () => {
  assert.equal(validateOtaManifest({ ...valid, enabled: false }, 1264).ok, false);
});

test("rejects another app identifier", () => {
  assert.equal(validateOtaManifest({ ...valid, appId: "com.other.app" }, 1264).ok, false);
});

test("rejects a bundle built for a different native binary", () => {
  assert.equal(validateOtaManifest(valid, 1263).ok, false);
});

test("rejects non-HTTPS and untrusted bundle hosts", () => {
  assert.equal(validateOtaManifest({ ...valid, bundleUrl: valid.bundleUrl.replace("https:", "http:") }, 1264).ok, false);
  assert.equal(validateOtaManifest({ ...valid, bundleUrl: valid.bundleUrl.replace("alam-aldaf3-electronic-922f5.web.app", "evil.example") }, 1264).ok, false);
});

test("rejects paths that do not match the declared bundle identifier", () => {
  assert.equal(validateOtaManifest({ ...valid, bundleUrl: "https://alam-aldaf3-electronic-922f5.web.app/ota/bundles/other.zip" }, 1264).ok, false);
});

test("rejects malformed bundle identifiers and checksums", () => {
  assert.equal(validateOtaManifest({ ...valid, bundleId: "../bad" }, 1264).ok, false);
  assert.equal(validateOtaManifest({ ...valid, sha256: "not-a-checksum" }, 1264).ok, false);
});

test("rejects malformed manifests", () => {
  assert.equal(validateOtaManifest(null, 1264).ok, false);
  assert.equal(validateOtaManifest([], 1264).ok, false);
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
