(() => {
  "use strict";
  const config = {
    apiKey: "AIzaSyAIPPRYE863NAWlIZId4mOgsSd9UiR1bAE",
    authDomain: "alam-aldaf3-electronic-922f5.firebaseapp.com",
    projectId: "alam-aldaf3-electronic-922f5",
    storageBucket: "alam-aldaf3-electronic-922f5.firebasestorage.app",
    messagingSenderId: "324856471079",
    appId: "1:324856471079:web:85a0538a7fc09f8958b802",
    measurementId: "G-5316DT4TTS"
  };
  let app, auth, db, functions;
  const ready = (async () => {
    if (!window.firebase || !firebase.initializeApp || !firebase.firestore || !firebase.auth || !firebase.functions) {
      throw new Error("تعذر تحميل مكتبات Firebase المطلوبة.");
    }
    app = firebase.apps && firebase.apps.length ? firebase.app() : firebase.initializeApp(config);
    auth = app.auth();
    db = app.firestore();
    functions = app.functions("us-central1");
    try { await auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL); } catch (error) { console.warn("Auth persistence:", error); }
    return { app, auth, db, functions };
  })();
  async function callable(name, data = {}) {
    await ready;
    const result = await functions.httpsCallable(name)(data);
    return result.data;
  }
  window.KulshiFirebase = {
    ready,
    get auth() { return auth; },
    get db() { return db; },
    get functions() { return functions; },
    callable,
    config: { projectId: config.projectId, appId: config.appId }
  };
})();
