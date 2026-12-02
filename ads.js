import { AdMob, AdmobConsentStatus, BannerAdPosition, BannerAdSize, BannerAdPluginEvents } from '@capacitor-community/admob';

const ADMOB_APP_ID = 'ca-app-pub-8770009560907706~2378073590';
const PRODUCTION_BANNER_ID = 'ca-app-pub-8770009560907706/7985623491';
// Keep Google demo inventory enabled until the native APK test is verified.
const USE_TEST_ADS = true;
const TEST_BANNER_ID = 'ca-app-pub-3940256099942544/6300978111';

let startPromise = null;
let listenersRegistered = false;

function markNativeBannerVisible() {
  document.body.classList.add('alam-admob-banner-active');
  if (!document.getElementById('alam-admob-banner-style')) {
    const style = document.createElement('style');
    style.id = 'alam-admob-banner-style';
    style.textContent = '.alam-admob-banner-active .alam-ad-banner-track{visibility:hidden}';
    document.head.appendChild(style);
  }
}

async function startAdMob() {
  if (!window.Capacitor || !window.Capacitor.isNativePlatform || !window.Capacitor.isNativePlatform()) {
    return false;
  }
  if (startPromise) return startPromise;

  startPromise = (async () => {
    try {
      const consent = await AdMob.requestConsentInfo();
      let consentInfo = consent;
      if (consentInfo.isConsentFormAvailable && consentInfo.status === AdmobConsentStatus.REQUIRED) {
        consentInfo = await AdMob.showConsentForm();
      }
      if (!consentInfo.canRequestAds) {
        console.info('AdMob: consent is not ready; banner request skipped.');
        return false;
      }

      await AdMob.initialize();

      if (!listenersRegistered) {
        listenersRegistered = true;
        await AdMob.addListener(BannerAdPluginEvents.Loaded, () => {
          console.info('AdMob banner loaded.');
          markNativeBannerVisible();
        });
        await AdMob.addListener(BannerAdPluginEvents.FailedToLoad, error => {
          console.warn('AdMob banner failed to load:', error);
        });
      }

      await AdMob.showBanner({
        adId: USE_TEST_ADS ? TEST_BANNER_ID : PRODUCTION_BANNER_ID,
        adSize: BannerAdSize.BANNER,
        position: BannerAdPosition.TOP_CENTER,
        margin: 78,
        isTesting: USE_TEST_ADS
      });
      return true;
    } catch (error) {
      console.warn('AdMob initialization/banner error; app will continue without ads:', error);
      startPromise = null;
      return false;
    }
  })();

  return startPromise;
}

window.startAdMob = startAdMob;
