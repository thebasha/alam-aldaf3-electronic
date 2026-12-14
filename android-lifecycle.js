import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";

// Keep Android's Back button from accidentally closing the signed-in app.
if (Capacitor.isNativePlatform()) {
  App.addListener("backButton", () => {
    const visibleModal = [...document.querySelectorAll(".modal, [role='dialog']")]
      .find((node) => {
        const style = window.getComputedStyle(node);
        return !node.hidden && !node.classList.contains("hidden") &&
          style.display !== "none" && style.visibility !== "hidden";
      });
    if (visibleModal) {
      const close = visibleModal.querySelector(
        "[data-dismiss], .close, [aria-label='إغلاق'], #closeModal"
      );
      if (close) close.click();
      return;
    }
    const appView = document.getElementById("appView");
    if (!appView || appView.classList.contains("hidden")) return;
    const activePage = appView.querySelector(".page.active");
    if (activePage && activePage.id !== "home" &&
        typeof window.showPage === "function") {
      window.showPage("home");
    }
    // On Home, consume Back rather than exiting or signing out.
  }).catch((error) => {
    console.warn("[KULSHI] Android back-button handler unavailable:", error);
  });
}
