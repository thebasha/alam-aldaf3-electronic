import { AdMob, AdmobConsentStatus, BannerAdPosition, BannerAdSize, BannerAdPluginEvents } from '@capacitor-community/admob';

const ADMOB_APP_ID = 'ca-app-pub-8770009560907706~2378073590';
const PRODUCTION_BANNER_ID = 'ca-app-pub-8770009560907706/7985623491';
const USE_TEST_ADS = true;
const TEST_BANNER_ID = 'ca-app-pub-3940256099942544/6300978111';

let startPromise = null;
let listenersRegistered = false;
let retryTimer = null;
let responseTimer = null;
let initialized = false;

function setAdStatus(message, isError = false) {
  const slot = document.querySelector('.alam-ad-google-slot');
  if (!slot) return;
  let label = slot.querySelector('[data-admob-status]');
  if (!label) {
    label = slot.querySelector('span') || document.createElement('span');
    label.setAttribute('data-admob-status', 'true');
    if (!label.parentNode) slot.appendChild(label);
  }
  label.textContent = message;
  label.setAttribute('role', 'status');
  label.setAttribute('aria-live', 'polite');
  label.style.borderColor = isError ? '#ffb4a8' : '';
  label.style.color = isError ? '#ffe1dc' : '';
}

function errorDetails(error) {
  if (!error) return 'لا توجد تفاصيل إضافية';
  const code = error.code !== undefined ? 'رمز ' + error.code : '';
  const message = error.message || error.error || String(error);
  return [code, message].filter(Boolean).join(': ').slice(0, 180);
}

function clearResponseTimer() {
  if (responseTimer) clearTimeout(responseTimer);
  responseTimer = null;
}

function markNativeBannerVisible() {
  clearResponseTimer();
  setAdStatus('تم تحميل إعلان Google التجريبي بنجاح.');
  document.body.classList.add('alam-admob-banner-active');
  if (!document.getElementById('alam-admob-banner-style')) {
    const style = document.createElement('style');
    style.id = 'alam-admob-banner-style';
    style.textContent = '.alam-admob-banner-active .alam-ad-google-slot{visibility:hidden}';
    document.head.appendChild(style);
  }
}

function scheduleRetry() {
  if (retryTimer) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    startAdMob();
  }, 10000);
}

async function startAdMob() {
  if (!window.Capacitor || typeof window.Capacitor.isNativePlatform !== 'function' || !window.Capacitor.isNativePlatform()) {
    setAdStatus('إعلانات Google تظهر داخل تطبيق Android فقط.');
    return false;
  }
  if (startPromise) return startPromise;

  startPromise = (async () => {
    try {
      setAdStatus('جارٍ التحقق من إعدادات الموافقة للإعلانات…');
      console.info('AdMob: requesting consent information.');
      let consentInfo = await AdMob.requestConsentInfo();
      if (consentInfo.isConsentFormAvailable && consentInfo.status === AdmobConsentStatus.REQUIRED) {
        setAdStatus('يرجى إكمال موافقة الإعلانات إذا ظهرت نافذتها.');
        consentInfo = await AdMob.showConsentForm();
      }
      if (!consentInfo.canRequestAds) {
        setAdStatus('الإعلانات متوقفة حالياً لأن الموافقة لم تكتمل.', true);
        console.info('AdMob: consent does not allow ad requests yet.', consentInfo);
        return false;
      }

      if (!initialized) {
        setAdStatus('جارٍ تشغيل خدمة الإعلانات…');
        await AdMob.initialize();
        initialized = true;
      }

      if (!listenersRegistered) {
        await AdMob.addListener(BannerAdPluginEvents.Loaded, () => {
          console.info('AdMob: test banner loaded.');
          if (retryTimer) clearTimeout(retryTimer);
          retryTimer = null;
          markNativeBannerVisible();
        });
        await AdMob.addListener(BannerAdPluginEvents.FailedToLoad, error => {
          clearResponseTimer();
          const details = errorDetails(error);
          console.warn('AdMob: test banner failed to load:', error);
          setAdStatus('تعذر تحميل إعلان Google التجريبي — ' + details, true);
          scheduleRetry();
        });
        listenersRegistered = true;
      }

      setAdStatus('تم إرسال طلب الإعلان التجريبي إلى Google…');
      await AdMob.showBanner({
        adId: USE_TEST_ADS ? TEST_BANNER_ID : PRODUCTION_BANNER_ID,
        adSize: BannerAdSize.BANNER,
        position: BannerAdPosition.TOP_CENTER,
        margin: 78,
        isTesting: USE_TEST_ADS
      });
      console.info('AdMob: showBanner request sent (test mode).');
      clearResponseTimer();
      responseTimer = setTimeout(() => {
        if (!document.body.classList.contains('alam-admob-banner-active')) {
          setAdStatus('لم يصل تأكيد تحميل الإعلان بعد. سنعيد المحاولة تلقائياً.', true);
          scheduleRetry();
        }
      }, 12000);
      return true;
    } catch (error) {
      clearResponseTimer();
      console.warn('AdMob initialization/banner error:', error);
      setAdStatus('حدث خطأ أثناء تشغيل إعلان Google — ' + errorDetails(error), true);
      return false;
    } finally {
      startPromise = null;
      if (!document.body.classList.contains('alam-admob-banner-active')) scheduleRetry();
    }
  })();

  return startPromise;
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !document.body.classList.contains('alam-admob-banner-active')) {
    startAdMob();
  }
});

window.startAdMob = startAdMob;
