# جرد أولي لعقود البيانات — كلشي يمك V2

تاريخ الجرد: 2026-12-24. المصدر: قراءة `index.html` و`firestore.rules` و`functions/index.js` وملفات التاكسي والمدرسين على `main`. هذا جرد أسماء مجموعات أولي وليس مخططاً نهائياً لكل الحقول.

## قاعدة الانتقال
- يستخدم V2 مشروع Firebase الحالي `alam-aldaf3-electronic-922f5` و`applicationId=com.alamaldaf3.electronic`.
- يمنع إنشاء مشروع قاعدة بيانات بديل أو تنفيذ delete/clear/reseed أو إعادة تسمية مجموعات البيانات الحالية أثناء إعادة البناء.
- تُحافظ الواجهات الجديدة على معرفات المستندات وحقول الملكية والحالة والطوابع الزمنية المتوافقة مع القواعد الحالية.
- لا تُكتب أرصدة أو عمولات من العميل. كل عملية مالية تبقى خلف المسارات والصلاحيات الحالية.
- أي تعديل في بنية البيانات يتطلب خطة توافق/ترحيل قابلة للعكس واختبارات قواعد قبل التطبيق؛ الافتراضي هو عدم الترحيل.

## مجموعات Firestore الظاهرة في قواعد الأمان

### الحسابات والهوية
`users`, `usernames`, `subscriptions`, `accountChangeRequests`, `studentIdRegistry`, `studentProfiles`

### المحتوى والمجتمع والسوق
`listings`, `serviceListings`, `jobListings`, `feedPosts`, `likes`, `comments`, `marketGroups`, `messages`, `reactions`, `marketDirectChats`, `friendRequests`, `userFollows`, `profileVisits`

### الطلبات والخدمات
`orders`, `productOrders`, `taxiRequests`, `transportRequests`, `officeRequests`, `stadiums`, `stadiumBookings`, `doctorAppointments`, `doctorQueues`, `pharmacyMessages`, `healthcareProviders`, `healthAppointments`

### المحفظة والتسوية
`wallets`, `walletNumberIndex`, `walletTransactions`, `walletTransfers`, `walletDepositRequests`, `walletWithdrawalRequests`, `walletPayments`, `walletPlatformRevenue`, `walletVerifications`, `walletSettings`, `walletAdminNotifications`, `walletAnnouncements`, `systemCounters`

### الإدارة والإعدادات والإشعارات
`appSettings`, `appContent`, `verificationSubmissions`, `verificationSettings`, `feedback`, `appUpdates`, `platformControls`, `pushTokens`, `notificationPreferences`, `notificationSendLogs`, `promotionRequests`

### التعليم
`teacherRooms`, `courses`, `lessons`

## أسماء ظهرت في استدعاءات التطبيق أو الخدمات الخادمية
تتضمن أيضاً `traderSubscriptions`, `officeSubscriptions`, `taxiSubscriptions`, `doctorSubscriptions`, `pharmacySubscriptions`, `teacherSubscriptions`, `stadiumSubscriptions`, `verificationSubmissions`, `publicAds`, `providerProfiles`, `remoteAppConfig`, `taxiDelivery`, `aiAssistantMessages`, `settlementAccounts`, `platformCommissionWithdrawals`.

يجب التحقق من كل مجموعة وحقولها وطرق كتابتها وقراءة صلاحياتها قبل بناء Repository في V2؛ لا يعني ظهور اسم المجموعة أن الوصول إليها مسموح لكل المستخدمين.

## خريطة التكامل المطلوبة

| نطاق V2 | البيانات الحالية | شروط التكامل |
|---|---|---|
| الدخول والحساب | Firebase Auth + `users` + `usernames` | لا تغيير UID أو حذف الحسابات؛ تحقق صلاحيات الخادم |
| الأقسام والإعلانات | `listings`, `serviceListings`, `jobListings` | احترام حالة الاعتماد والاشتراك والملكية |
| المتجر | `listings`, `productOrders`, `orders` | لا اعتبار للطلب مدفوعاً قبل تحقق الإدارة |
| المنشورات | `feedPosts`, `likes`, `comments`, `marketGroups` | احترام الخصوصية والظهور والحظر |
| التاكسي والنقل | `taxiRequests`, `transportRequests`, `taxiDelivery` | منع الخصم أو القبول المالي من العميل |
| الحجوزات | `stadiums`, `stadiumBookings`, `doctorAppointments`, `doctorQueues` | رسوم الحجز 500 د.ع وفق الموافقة، وتطبيق قواعد كل خدمة |
| المحفظة | مجموعات `wallet*` و`systemCounters` | عرض 1% للشحن والسحب؛ عمولة السحب فوق مبلغ الاستلام؛ لا كتابة رصيد مباشرة |
| المدرسون | `teacherRooms`, `courses`, `lessons`, `studentProfiles` | صلاحيات المدرس/الطالب والاشتراكات |
| الإدارة | `appSettings`, `platformControls`, `remoteAppConfig` وغيرها | تحقق صلاحية الإدارة من claims والقواعد، لا من إخفاء عناصر الواجهة |

## شروط القبول قبل تحويل V2 إلى التطبيق الأساسي
1. اختبارات قراءة وكتابة لكل مجموعة وفق دور المستخدم.
2. اختبار مستخدم قديم لتأكيد استمرار UID والملف والمحفظة والطلبات.
3. اختبار مستخدم جديد وتسجيل الخروج/الدخول واستعادة الجلسة.
4. مطابقة أعداد المستندات قبل/بعد الاختبار وعدم تنفيذ أي حذف جماعي.
5. اختبارات رسوم الحجز وعمولة المحفظة والسحب الصافي.
6. مراجعة أمنية مستقلة لقواعد Firestore وStorage وعدم توسيع صلاحياتها.
7. بناء APK بنفس applicationId واختبار التحديث فوق النسخة الحالية دون إلغاء التثبيت.


## إضافات V2: محفظة مقدم النقل
مجموعات جديدة مقترحة في هذا الفرع فقط:
- `providerWallets/{uid}`: رصيد مقدم النقل، طريقة الاحتساب `per_order` أو `subscription`، وحالة الاشتراك.
- `providerWalletTransactions/{transactionId}`: سجل غير قابل للتعديل من العميل لعمولات الطلبات والشحن والتسويات.
- `transportProviderTopUpRequests/{requestId}`: طلبات شحن الرصيد التي يراجعها المدير.
- `transportProviderPackages/{packageId}`: باقات الاشتراك المسبق التي ينشئها المدير.
- `transportProviderSettings/main`: إعدادات عمولة مقدم النقل؛ القيمة الافتراضية 500 د.ع.
- `promotionRequests/{requestId}`: طلبات حملات التسويق المشروع المرسلة من صاحب الحساب إلى غرفة المدير للمراجعة.

تُكتب هذه المجموعات من Cloud Functions فقط، وتقرأ بيانات المحفظة وسجلها من صاحب الحساب والمدير حصراً. لم تُنشأ المجموعات فعلياً في قاعدة البيانات ولم تُنشر القواعد أو الدوال بعد.

## قواعد الرسوم المعتمدة في مصدر V2
- شحن محفظة المستخدم: 1% فوق مبلغ الشحن.
- سحب محفظة المستخدم: 1% فوق مبلغ الاستلام المطلوب؛ إجمالي الخصم = مبلغ الاستلام + العمولة، ويُحجز المبلغ عند تقديم الطلب ويُعاد إذا رفض المدير الطلب.
- حجز الملاعب/الخدمات: 500 د.ع وفق قواعد الحجز المعتمدة.
- مقدم التكسي/التوصيل/النقليات: 500 د.ع من محفظة مقدم الخدمة عند قبول الطلب، أو اشتراك مسبق فعّال بديل دون خصم لكل طلب.
- هذه الرسوم مستقلة عن أجرة الرحلة ورسوم مزود الخدمة.
