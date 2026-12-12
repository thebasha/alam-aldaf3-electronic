# ملف المشروع الرئيسي — عالم الدفع الإلكتروني

آخر تحديث: 2026-12-05

## هوية المشروع
- الاسم: عالم الدفع الإلكتروني | Alam Electronic Payment
- مستودع GitHub: https://github.com/thebasha/alam-aldaf3-electronic
- الفرع الأساسي: main
- Firebase Project ID: alam-aldaf3-electronic-922f5
- Android applicationId: com.alamaldaf3.electronic
- Capacitor appName: عالم الدفع الإلكتروني
- واجهة الويب: index.html
- نسخة Android المضمنة: www/index.html

## بنية الملفات المهمة
- index.html: التطبيق الأساسي للويب.
- www/index.html: نسخة الواجهة المضمنة داخل APK. يجب أن تطابق index.html قبل البناء.
- capacitor.config.json: إعدادات Capacitor.
- package.json: أوامر واعتماديات البناء.
- firestore.rules: قواعد أمان قاعدة البيانات.
- storage.rules: قواعد أمان الملفات.
- firebase.json: يربط ملفات قواعد Firebase.
- ads.js: جسر AdMob.
- taxi-delivery.js: وظائف التوصيل/التاكسي.
- .github/workflows/build-android.yml: بناء APK Debug.
- .github/workflows/deploy-web.yml: نشر الويب (تحقق من اسم workflow الفعلي عند تغييره).
- .github/workflows/deploy-firebase-rules.yml: نشر قواعد Firebase.

## الوظائف الموثقة
- تسجيل الدخول/إنشاء الحساب/استعادة كلمة المرور عبر Firebase Authentication.
- ملفات المستخدمين والخصوصية واسم المستخدم عبر Firestore.
- طلبات خدمات الدفع والشحن للمراجعة الإدارية؛ ليست تحصيلاً مالياً آلياً.
- إعلانات وسوق ومنتجات وسلة وطلبات شراء.
- رسائل الدعم والاقتراحات والشكاوى.
- لوحة إدارة تعتمد Firebase Custom Claims بصلاحية admin=true.
- نسخة Android مبنية باستخدام Capacitor.

## حالة آخر فحص معروف

آخر فحص: 2026-12-05

- نشر GitHub Pages نجح في التشغيل 47519828297.
- سر GitHub Actions باسم FIREBASE_SERVICE_ACCOUNT موجود واجتاز فحص JSON، ومطابق لمعرّف مشروع Firebase.
- نشر قواعد Firestore لم يكتمل: حساب الخدمة حصل على HTTP 403 عند اختبار القواعد عبر firebaserules.googleapis.com؛ يحتاج صلاحية Firebase Rules المناسبة على مشروع Google Cloud.
- سبق أن ظهر نقص صلاحية Storage؛ يجب التحقق من صلاحية Cloud Storage for Firebase Admin أيضاً قبل اعتبار النشر مكتملاً.
- بناء Android على commit الحالي كان قيد التنفيذ عند آخر فحص؛ لا تعتبر APK جديداً متاحاً حتى يكتمل التشغيل وتظهر artifact/release.
- آخر APK منشور معروف هو Debug للاختبار، وليس إصداراً موقعاً جاهزاً للنشر العام.
- توجد اختبارات قواعد سوق الجمعة في tests/friday-market.rules.test.js وworkflow مخصص لها؛ تم تحديث workflow إلى Node.js 24 وActions الحديثة في commit ea899689.
- حدود الدفع كما في README: زين كاش وMastercard وSuper Qi طلبات مراجعة يدوية فقط، ولا يوجد تكامل حي يؤكد التحصيل آلياً.

## إعدادات سرية لا تحفظ هنا
لا تضع مفاتيح API الخاصة أو JSON لحساب الخدمة أو كلمات المرور أو مفاتيح التوقيع في هذا الملف أو في Git.
المطلوب في GitHub Actions:
- Secret: FIREBASE_SERVICE_ACCOUNT — JSON لحساب خدمة مخصص للنشر بصلاحيات Firebase Rules الضرورية.
يُنشأ من حساب Firebase المالك ويضاف مباشرة في:
https://github.com/thebasha/alam-aldaf3-electronic/settings/secrets/actions

## حدود الدفع الحالية
وفق README الحالي، زين كاش وMastercard وSuper Qi تعمل كطلبات مراجعة يدوية فقط، ولا يوجد تكامل حي يؤكد التحصيل آلياً. لا تصف أي طلب بأنه مدفوع حتى تتحقق الإدارة منه. لا تختبر بأموال حقيقية.

## مبدأ التحديث الآمن
1. لا تحذف المشروع ولا تنشئ مستودعاً جديداً.
2. افحص الملفات الحالية والـ commit والـ workflows قبل كل تعديل.
3. أنشئ فرعاً مستقلاً لكل إصلاح، ثم Pull Request.
4. لا تدمج التعديلات الأمنية أو المالية قبل نجاح الاختبارات ومراجعة التغيير.
5. حافظ على applicationId وFirebase Project ID حتى لا تفقد هوية التطبيق أو بياناته.
6. لا تغيّر قواعد Firestore/Storage دون مراجعة الأثر على كل ميزة.
7. بعد تعديل الواجهة، حدّث نسخة www/index.html واختبر تطابقها.
8. سجّل كل تعديل وتاريخه ونتيجة الاختبار في سجل التغييرات.


## تحديث المحفظة والملاعب — 2026-12-12
- أضيفت خيارات طلب تعبئة: بطاقة تعبئة، Visa، Mastercard، FIB، Super Qi، AsiaPay، FastPay، PayPal، MoneyGram، زين كاش والتحويل اليدوي.
- هذه الخيارات تسجل طلبات إيداع فقط؛ لا يوجد تحصيل آلي من مزود الدفع ما لم يتم تفعيل API رسمي وحساب تاجر والتحقق من إشعار الدفع.
- أضيفت محفظة المستهلكين إلى جانب حسابات التاجر والمكتب، مع استمرار اشتراط توثيق وسيلة اتصال.
- أضيفت طلبات اعتماد ملاعب سباعية وسداسية، وقائمة الملاعب المعتمدة، وحجز موعد مع خصم الأجرة من المحفظة داخل معاملة خادمية واحدة لمنع الحجز المكرر والخصم غير الآمن.
- نشر Cloud Functions لا يزال يتطلب ترقية Firebase إلى Blaze؛ لا تختبر الحجز أو الدفع الحقيقي قبل نشر الوظائف والتحقق منها.
