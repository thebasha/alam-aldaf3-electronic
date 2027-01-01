import { Capacitor } from "@capacitor/core";
import { LiveUpdate } from "@capawesome/capacitor-live-update";
import { OTA_MANIFEST_URL, validateOtaManifest, shouldStageOtaBundle } from "./ota-update-policy.js";

function showUpdateReadyNotice() {
  if (document.getElementById("alamOtaReadyNotice")) return;
  const notice = document.createElement("div");
  notice.id = "alamOtaReadyNotice";
  notice.setAttribute("role", "status");
  notice.style.cssText = [
    "position:fixed", "z-index:2147483000", "left:12px", "right:12px",
    "bottom:calc(82px + env(safe-area-inset-bottom))", "padding:12px 14px",
    "border:1px solid #9bc6a8", "border-radius:14px", "background:#f0fff4",
    "color:#174b2b", "box-shadow:0 8px 24px #0002", "font:14px/1.7 system-ui",
    "display:flex", "align-items:center", "gap:10px"
  ].join(";");
  const message = document.createElement("span");
  message.textContent = "يوجد تحديث جديد وتم تنزيله والتحقق منه. عند إغلاق التطبيق وفتحه مجدداً سيُطبّق التحديث وقد يتوقف التطبيق ويُعاد تشغيله لفترة قصيرة. لن تُحذف بياناتك. يمكنك إغلاق هذا التنبيه والمتابعة الآن.";
  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "متابعة الآن";
  close.setAttribute("aria-label", "إغلاق إشعار التحديث");
  close.style.cssText = "border:0;border-radius:9px;padding:7px 10px;background:#d8f3df;color:#174b2b;font-weight:700";
  close.addEventListener("click", () => notice.remove(), { once: true });
  notice.append(message, close);
  (document.body || document.documentElement).appendChild(notice);
}

let readyPromise = null;
let updateCheckPromise = null;
let stagedBundleId = null;

async function startSafeUpdater() {
  if (!Capacitor.isNativePlatform() || updateCheckPromise) return updateCheckPromise;

  updateCheckPromise = (async () => {
    // Mark the running bundle healthy before checking or changing any bundle.
    try {
      if (!readyPromise) {
        readyPromise = LiveUpdate.ready().catch(error => {
          readyPromise = null;
          throw error;
        });
      }
      await readyPromise;
    } catch (error) {
      console.warn("[OTA] Current bundle could not be marked ready; skipping update check.", error);
      return;
    }

    try {
      const versionResult = await LiveUpdate.getVersionCode();
      const nativeVersionCode = Number(versionResult?.versionCode);
      if (!Number.isInteger(nativeVersionCode) || nativeVersionCode < 1) return;

      const response = await fetch(OTA_MANIFEST_URL, {
        method: "GET",
        cache: "no-store",
        credentials: "omit",
        redirect: "error"
      });
      if (!response.ok) throw new Error(`OTA manifest request failed: HTTP ${response.status}`);

      const manifest = await response.json();
      const validation = validateOtaManifest(manifest, nativeVersionCode);
      if (!validation.ok) {
        if (validation.reason !== "updates-disabled-or-unsupported") {
          console.warn("[OTA] Update manifest rejected:", validation.reason);
        }
        return;
      }

      const current = await LiveUpdate.getCurrentBundle();
      let blockedBundleIds = [];
      // Rolled-back bundles must never be selected again by this self-hosted updater.
      // Guard the method for older plugin builds that do not expose getBlockedBundles().
      if (typeof LiveUpdate.getBlockedBundles === "function") {
        const blocked = await LiveUpdate.getBlockedBundles();
        blockedBundleIds = Array.isArray(blocked?.bundleIds) ? blocked.bundleIds : [];
      }
      if (!shouldStageOtaBundle(
        validation.bundleId,
        current?.bundleId,
        stagedBundleId,
        blockedBundleIds
      )) {
        if (blockedBundleIds.includes(validation.bundleId)) {
          console.warn("[OTA] This bundle was rolled back previously and remains blocked.");
        }
        return;
      }

      const downloaded = await LiveUpdate.getBundles();
      if (!downloaded.bundleIds.includes(validation.bundleId)) {
        await LiveUpdate.downloadBundle({
          url: validation.bundleUrl,
          bundleId: validation.bundleId,
          checksum: validation.checksum
        });
      }

      // Activate at the next natural launch: never interrupt an active booking,
      // payment, Firebase request or user session with an in-place WebView reload.
      await LiveUpdate.setNextBundle({ bundleId: validation.bundleId });
      stagedBundleId = validation.bundleId;
      showUpdateReadyNotice();
      console.info("[OTA] Verified update downloaded and staged for the next app launch.");
    } catch (error) {
      console.warn("[OTA] Update check skipped; keeping the current app bundle.", error);
    }
  })().finally(() => {
    updateCheckPromise = null;
  });

  return updateCheckPromise;
}

// Keep network and native-plugin work away from the first interactive paint.
let initialCheckScheduled = false;
function scheduleInitialUpdateCheck() {
  if (initialCheckScheduled) return;
  initialCheckScheduled = true;
  window.setTimeout(() => {
    if (navigator.onLine) void startSafeUpdater();
  }, 5000);
}
if (document.readyState === "complete") {
  scheduleInitialUpdateCheck();
} else {
  window.addEventListener("load", scheduleInitialUpdateCheck, { once: true });
}

// Re-check after connectivity returns and periodically, without overlapping checks.
window.addEventListener("online", () => {
  window.setTimeout(() => {
    if (navigator.onLine) void startSafeUpdater();
  }, 1500);
});
window.setInterval(() => {
  if (navigator.onLine) void startSafeUpdater();
}, 5 * 60 * 1000);
