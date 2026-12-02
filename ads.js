import { AdMob, AdmobConsentStatus, BannerAdPosition, BannerAdSize, BannerAdPluginEvents } from '@capacitor-community/admob';

const ADMOB_APP_ID = 'ca-app-pub-8770009560907706~2378073590';
const PRODUCTION_BANNER_ID = 'ca-app-pub-8770009560907706/7985623491';
const USE_TEST_ADS = true;
const TEST_BANNER_ID = 'ca-app-pub-3940256099942544/6300978111';

let startPromise = null;
let listenersRegistered = false;
let retryTimer = null;
let initialized = false;

function markNativeBannerVisible() {
  document.body.classList.add('alam-admob-banner-active');
  if (!document.getElementById('alam-admob-banner-style')) {
    const style = document.createElement('style');
    style.id = 'alam-admob-banner-style';
    style.textContent = '.alam-admob-banner-active .alam-ad-banner-track{visibility:hidden}';
    document.head.appendChild(style);
  }
}

function scheduleRetry() {
  if (retryTimer) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    startAdMob();
  }, 5000);
}

async function startAdMob() {
  if (!window.Capacitor || typeof window.Capacitor.isNativePlatform !== 'function' || !window.Capacitor.isNativePlatform()) {
    return false;
  }
  if (startPromise) return startPromise;

  startPromise = (async () => {
    try {
      console.info('AdMob: starting test banner flow.');
      const consent = await AdMob.requestConsentInfo();
      let consentInfo = consent;
      if (consentInfo.isConsentFormAvailable && consentInfo.status === AdmobConsentStatus.REQUIRED) {
        consentInfo = await AdMob.showConsentForm();
      }
      if (!consentInfo.canRequestAds) {
        console.info('AdMob: consent does not allow ad requests yet; will retry.');
        return false;
      }

      if (!initialized) {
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
          console.warn('AdMob: test banner failed to load:', error);
          scheduleRetry();
        });
        listenersRegistered = true;
      }

      await AdMob.showBanner({
        adId: USE_TEST_ADS ? TEST_BANNER_ID : PRODUCTION_BANNER_ID,
        adSize: BannerAdSize.BANNER,
        position: BannerAdPosition.TOP_CENTER,
        margin: 78,
        isTesting: USE_TEST_ADS
      });
      console.info('AdMob: showBanner request sent (test mode).');
      return true;
    } catch (error) {
      console.warn('AdMob initialization/banner error:', error);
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
