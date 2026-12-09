import firebase from "firebase/compat/app";
import "firebase/compat/auth";
import "firebase/compat/firestore";
import "firebase/compat/functions";
import "firebase/compat/storage";

// Keep the existing compat API expected by the application while bundling
// Firebase locally so startup does not wait for five sequential CDN requests.
if (typeof window !== "undefined") {
  window.firebase = firebase;
}

// Keep the browser tab and installed web app aligned with the approved brand.
if (typeof document !== "undefined") {
  document.title = "كلشي يمك | KULSHI";
  const applicationName = document.querySelector('meta[name="application-name"]');
  if (applicationName) applicationName.setAttribute("content", "كلشي يمك");
  const themeColor = document.querySelector('meta[name="theme-color"]');
  if (themeColor) themeColor.setAttribute("content", "#0b3d91");
}
