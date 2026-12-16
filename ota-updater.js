import { Capacitor } from "@capacitor/core";
import { LiveUpdate } from "@capawesome/capacitor-live-update";
import { OTA_MANIFEST_URL, validateOtaManifest } from "./ota-update-policy.js";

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
  message.textContent = "تم تجهيز تحديث جديد. سيُطبّق عند إعادة فتح التطبيق، ولن تُحذف بياناتك.";
  const close = document.createElement("button");
  close.type = "button";
  close.textContent = "إغلاق";
  close.setAttribute("aria-label", "إغلاق إشعار التحديث");
  close.style.cssText = "border:0;border-radius:9px;padding:7px 10px;background:#d8f3df;color:#174b2b;font-weight:700";
  close.addEventListener("click", () => notice.remove(), { once: true });
  notice.append(message, close);
  (document.body || document.documentElement).appendChild(notice);
}

async function startSafeUpdater() {
  if (!Capacitor.isNativePlatform()) return;

  // Confirm the currently running bundle first. This also completes the
  // plugin's rollback check before we inspect or download another update.
  try {
    await LiveUpdate.ready();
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
    if (current?.bundleId === validation.bundleId) return;

    const downloaded = await LiveUpdate.getBundles();
    if (!downloaded.bundleIds.includes(validation.bundleId)) {
      await LiveUpdate.downloadBundle({
        url: validation.bundleUrl,
        bundleId: validation.bundleId,
        checksum: validation.checksum
      });
    }

    await LiveUpdate.setNextBundle({ bundleId: validation.bundleId });
    try {
      // Apply the verified web bundle immediately at startup rather than
      // waiting for the user to force-close and reopen the app.
      await LiveUpdate.reload();
    } catch (reloadError) {
      // Keep the verified bundle queued; it will apply on the next app launch.
      console.warn("[OTA] Immediate reload was unavailable; update remains queued.", reloadError);
      showUpdateReadyNotice();
    }
  } catch (error) {
    // OTA is optional: a network or bundle error must never block the
    // currently installed application or touch user data.
    console.warn("[OTA] Update check skipped; keeping the current app bundle.", error);
  }
}

void startSafeUpdater();
