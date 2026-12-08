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
