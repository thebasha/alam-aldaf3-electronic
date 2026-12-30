const OTA_APP_ID = "com.alamaldaf3.electronic";
const OTA_MANIFEST_URL = "https://alam-aldaf3-electronic-922f5.web.app/ota/manifest.json";
const OTA_ORIGIN = "https://alam-aldaf3-electronic-922f5.web.app";

function validateOtaManifest(manifest, nativeVersionCode) {
  if (!manifest || typeof manifest !== "object" || Array.isArray(manifest)) {
    return { ok: false, reason: "invalid-manifest" };
  }
  if (manifest.schemaVersion !== 1 || manifest.enabled !== true) {
    return { ok: false, reason: "updates-disabled-or-unsupported" };
  }
  if (manifest.appId !== OTA_APP_ID) {
    return { ok: false, reason: "wrong-app" };
  }
  if (!Number.isInteger(nativeVersionCode) || nativeVersionCode < 1 ||
      !Number.isInteger(manifest.nativeVersionCode) ||
      manifest.nativeVersionCode !== nativeVersionCode) {
    return { ok: false, reason: "native-version-mismatch" };
  }
  if (typeof manifest.bundleId !== "string" ||
      !/^[a-f0-9]{40}$/i.test(manifest.bundleId)) {
    return { ok: false, reason: "invalid-bundle-id" };
  }
  if (typeof manifest.sha256 !== "string" ||
      !/^[a-f0-9]{64}$/i.test(manifest.sha256)) {
    return { ok: false, reason: "invalid-checksum" };
  }
  if (typeof manifest.bundleUrl !== "string") {
    return { ok: false, reason: "invalid-bundle-url" };
  }
  let url;
  try {
    url = new URL(manifest.bundleUrl);
  } catch {
    return { ok: false, reason: "invalid-bundle-url" };
  }
  const expectedPath = `/ota/bundles/${manifest.bundleId}.zip`;
  if (url.protocol !== "https:" || url.origin !== OTA_ORIGIN ||
      url.pathname !== expectedPath || url.search || url.hash) {
    return { ok: false, reason: "untrusted-bundle-url" };
  }
  return {
    ok: true,
    bundleId: manifest.bundleId,
    bundleUrl: url.href,
    checksum: manifest.sha256.toLowerCase()
  };
}

function shouldStageOtaBundle(bundleId, currentBundleId, stagedBundleId, blockedBundleIds) {
  if (typeof bundleId !== "string" || !/^[a-f0-9]{40}$/i.test(bundleId)) return false;
  if (bundleId === currentBundleId || bundleId === stagedBundleId) return false;
  const blocked = Array.isArray(blockedBundleIds) ? blockedBundleIds : [];
  return !blocked.includes(bundleId);
}

module.exports = {
  OTA_APP_ID,
  OTA_MANIFEST_URL,
  validateOtaManifest,
  shouldStageOtaBundle
};
