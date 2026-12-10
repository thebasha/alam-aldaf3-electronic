# تجهيز تطبيق كلشي يمك لنظام iOS

## ما أُضيف
- منصة Capacitor iOS بالإصدار المطابق لبقية Capacitor 7.4.3.
- أمر `npm run build:ios` لتجميع الواجهة ومزامنتها مع مشروع iOS.
- GitHub Actions على macOS لإنشاء مشروع iOS وبناء نسخة محاكي غير موقعة.
- إعداد اسم التطبيق العربي وأوصاف أذونات الكاميرا والصور والموقع باللغة العربية.
- الحفاظ على Bundle ID: `com.alamaldaf3.electronic` وFirebase Project ID الحالي.

## حدود النسخة الحالية
- بناء المحاكي يثبت أن مشروع iOS قابل للبناء، لكنه ليس ملف IPA قابلاً للتثبيت على iPhone حقيقي.
- لا يمكن توقيع التطبيق أو نشره على App Store دون حساب Apple Developer وإعداد شهادات التوقيع وملف provisioning وبيانات App Store Connect.
- تم تعديل `ads.js` لتمييز Android عن iOS. معرّف وحدة إعلان iOS متروك فارغاً عمداً حتى يُضاف المعرّف الحقيقي من حساب AdMob؛ لذلك لن تُرسل طلبات إعلانات iOS قبل إضافته.
- سير عمل المحاكي يضع Google Sample App ID الرسمي في Info.plist للاختبار فقط، ولا يفعّل إعلانات الإنتاج. يجب استبداله بمعرّف تطبيق iOS الحقيقي عند إعداد إصدار التوزيع.
- يجب اختبار تسجيل الدخول والكاميرا واختيار الصور والموقع والخرائط على جهاز iPhone فعلي قبل النشر.

## الخطوات اللازمة لإصدار iPhone
1. إنشاء تطبيق iOS في Firebase Console باستخدام Bundle ID نفسه، ثم مراجعة إعدادات المصادقة وإضافة ملف `GoogleService-Info.plist` إلى مشروع iOS عند الحاجة إلى تكامل Firebase الأصلي.
2. إنشاء تطبيق iOS جديد في AdMob باستخدام Bundle ID `com.alamaldaf3.electronic`، ثم إضافة App ID الخاص به إلى إعدادات iOS وإضافة Banner Ad Unit ID إلى `IOS_BANNER_ID` في `ads.js`. لا تستخدم معرّفات Android في iOS.
3. تفعيل حساب Apple Developer، وإنشاء App ID وشهادة توزيع وملف provisioning.
4. إعداد أسرار التوقيع في GitHub Actions بصورة آمنة، ثم بناء Archive وIPA موقّع.
5. رفع النسخة إلى App Store Connect واختبارها عبر TestFlight ثم إرسالها لمراجعة Apple.

لا تضع شهادات Apple أو مفاتيح التوقيع أو ملفاتها السرية في GitHub أو داخل المحادثة.
