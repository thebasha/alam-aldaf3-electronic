// AdMob is temporarily disabled while diagnosing Android startup crashes.
// Keep a safe no-op so the web app can call this function without native plugin access.
window.startAdMob = async function () {
  console.info('AdMob temporarily disabled for startup stability testing.');
};
