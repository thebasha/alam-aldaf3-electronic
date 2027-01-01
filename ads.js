// TEMPORARY DIAGNOSTIC SWITCH: Google AdMob is disabled while investigating
// Android startup and page-freeze issues. No consent, initialization, banner,
// retry, or network request is performed. Restore the previous implementation
// only after the freeze investigation is complete and the app is verified.
const DISABLED_MESSAGE = 'إعلانات Google متوقفة مؤقتاً لأغراض اختبار استقرار التطبيق.';

function startAdMob() {
  const slot = document.querySelector('.alam-ad-google-slot');
  if (slot) {
    let label = slot.querySelector('[data-admob-status]');
    if (!label) {
      label = slot.querySelector('span') || document.createElement('span');
      label.setAttribute('data-admob-status', 'true');
      if (!label.parentNode) slot.appendChild(label);
    }
    label.textContent = DISABLED_MESSAGE;
    label.setAttribute('role', 'status');
    label.setAttribute('aria-live', 'polite');
  }
  document.body.classList.remove('alam-admob-banner-active');
  return Promise.resolve(false);
}

window.startAdMob = startAdMob;
window.stopAdMob = startAdMob;
