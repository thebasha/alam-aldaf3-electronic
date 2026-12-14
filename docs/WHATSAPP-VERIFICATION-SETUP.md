# إعداد التحقق عبر WhatsApp Business لتطبيق كلشي يمك

## ما أصبح موجوداً في الكود

- إنشاء حساب برقم عراقي والتحقق منه عبر WhatsApp Cloud API.
- تسجيل الدخول لاحقاً برقم الهاتف ورمز WhatsApp.
- ربط رقم WhatsApp بحساب موجود من صفحة الملف الشخصي.
- تخزين بصمة الرمز فقط، وليس الرمز نفسه.
- صلاحية الرمز خمس دقائق، وخمس محاولات كحد أقصى، وفاصل دقيقة بين طلبات الإرسال، وحد يومي قدره خمس رسائل لكل رقم.
- عند نجاح التحقق يُربط الرقم بحساب Firebase Authentication وتُعتمد وسيلة الاتصال للمحفظة.

## متطلبات Meta

1. يجب أن يكون الرقم مضافاً إلى WhatsApp Cloud API في تطبيق Meta الخاص بـ«كلشي يمك»، وليس مجرد رقم WhatsApp Business يعمل داخل الهاتف.
2. احتفظ بمعرّف رقم الهاتف **Phone Number ID**؛ هذا ليس رقم الهاتف الظاهر للمستخدم.
3. أنشئ رمز وصول دائم أو طويل الأجل لحساب النظام مع صلاحية إرسال رسائل WhatsApp (whatsapp_business_messaging).
4. أنشئ قالب رسالة من فئة Authentication باللغة العربية، باسم مثل kulshi_verify_code، ويحتوي متغير نص واحد للرمز. مثال نص القالب:
   - «رمز التحقق الخاص بتطبيق كلشي يمك هو {{1}}. لا تشاركه مع أي شخص.»
5. انتظر موافقة Meta على القالب قبل الاختبار.

## متطلبات Firebase

**تنبيه:** مشروع Cloud Functions الحالي لا يُنشر على خطة Spark المجانية. ملف GitHub Actions مضبوط عمداً على تخطي النشر ما لم يرقِّ مالك المشروع الخطة إلى Blaze ويضبط متغير المستودع FIREBASE_PLAN=blaze. لا تُفعّل الفوترة إلا بعد مراجعة الأسعار وحدود الإنفاق.

بعد تفعيل الخطة المناسبة، عيّن الأسرار من جهاز موثوق باستخدام Firebase CLI، ولا تضع قيمها في ملفات المشروع أو محادثات الدعم:

```bash
firebase use alam-aldaf3-electronic-922f5
firebase functions:secrets:set WHATSAPP_ACCESS_TOKEN
firebase functions:secrets:set WHATSAPP_PHONE_NUMBER_ID
firebase functions:secrets:set WHATSAPP_VERIFY_TEMPLATE
```

أدخل قيمة كل سر في موجه الأوامر الآمن عند الطلب. قيمة WHATSAPP_VERIFY_TEMPLATE هي اسم القالب المعتمد، مثل kulshi_verify_code.

لنشر الوظائف من Firebase CLI:

```bash
firebase deploy --only functions --project alam-aldaf3-electronic-922f5
```

أو بعد ضبط صلاحية حساب الخدمة في GitHub Secret باسم FIREBASE_SERVICE_ACCOUNT، ومتغير المستودع FIREBASE_PLAN=blaze، يمكن تشغيل سير العمل **Deploy secure wallet Cloud Functions**.

## اختبار ما بعد النشر

1. افتح التطبيق واختر «إنشاء حساب جديد».
2. اختر «رقم الهاتف — رمز WhatsApp Business».
3. أدخل رقمك العراقي بصيغة 078xxxxxxxx أو +9647xxxxxxxxx.
4. أدخل الرمز الذي يصلك في WhatsApp.
5. سجّل الخروج ثم اختبر الدخول بالطريقة نفسها.
6. افتح الملف الشخصي وتحقق من ظهور حالة ربط الرقم، ثم افتح المحفظة وتأكد من حالة التوثيق.

لا تشارك رمز الوصول أو ملف حساب الخدمة أو رموز التحقق مع أي شخص. إذا لم يكن قالب Meta معتمداً أو لم تُضف الأسرار إلى Firebase، ستظهر رسالة تفيد بأن إعداد WhatsApp غير مكتمل؛ ولن يعمل التحقق حتى تكتمل هذه المتطلبات.
