# كلشي يمك — Flutter + Supabase Architecture

## القرار التقني
- تطبيق Flutter واحد لـ Android وiOS.
- واجهة عربية RTL افتراضياً مع دعم قابل للتوسعة للغات أخرى.
- Supabase Auth للهاتف وOTP، Postgres للبيانات، Storage للوثائق والصور، Realtime للتحديثات.
- خرائط وموقع السائق تضاف في مراحل النقل والتكسي.
- لا يتم نقل أو حذف بيانات Firebase الحالية ضمن هذه المرحلة.

## مبادئ الأمان
- الدور الافتراضي عند التسجيل هو customer.
- لا يقبل العميل تعيين نفسه admin أو تغيير حالة الموافقة.
- حسابات business_owner وdriver لا تحصل على صلاحيات التشغيل قبل اعتماد المدير للوثائق.
- جميع جداول المستخدمين محمية بسياسات RLS.
- عمليات تغيير الحالة الحساسة تتم عبر RPC أو Edge Functions موثقة وتتحقق من الصلاحيات.
- وثائق التحقق في Storage خاص، وروابطها المؤقتة تصدر بعد التحقق من الصلاحية.

## هيكل Flutter
```
lib/
  app/                 # MaterialApp, routing, dependency setup
  core/
    config/            # environment and Supabase initialization
    errors/            # typed failures and user-facing messages
    theme/             # colors, typography, spacing, component themes
    localization/      # Arabic strings and RTL
    widgets/           # shared loading, empty, error, form widgets
  features/
    auth/              # phone OTP, account type, pending approval
    home/              # search, banners, category shortcuts, feed
    categories/        # category browsing and admin CRUD
    businesses/        # business profiles and listings
    posts/             # posts, likes, comments, reports
    orders/            # cart, order lifecycle
    bookings/          # availability and reservations
    delivery/          # delivery assignment and status
    taxi/              # rides and live tracking
    transport/         # freight requests and offers
    subscriptions/     # plans and manual activation
    notifications/     # in-app notifications
    admin/             # approvals, moderation and reports
  main.dart
assets/
  fonts/
  icons/
  images/
supabase/
  migrations/
  seed.sql
test/
```

## الشاشات

### مشتركة
1. شاشة الترحيب.
2. إدخال رقم الهاتف والتحقق OTP.
3. اختيار نوع الحساب: زبون، صاحب نشاط، سائق/مندوب.
4. رفع وثائق النشاط أو السائق.
5. شاشة انتظار الموافقة مع حالة الطلب.

### الزبون
1. الرئيسية: بحث، إعلانات، أقسام، منشورات.
2. قائمة الأقسام والتصنيفات الفرعية.
3. صفحة النشاط ومنتجاته وخدماته.
4. تفاصيل المنتج.
5. السلة والعنوان والدفع عند الاستلام.
6. طلباتي وتفاصيل الطلب.
7. حجوزاتي.
8. المفضلة والعناوين والتقييمات.
9. الحساب والإشعارات.

### صاحب النشاط
1. لوحة النشاط.
2. الملف العام وساعات العمل.
3. المنتجات والخدمات.
4. إنشاء منشور وعروض.
5. الطلبات وتحديث مراحلها.
6. المواعيد والحجوزات.
7. الاشتراك والإحصائيات.

### السائق/المندوب
1. حالة الاتصال.
2. الطلبات المتاحة.
3. تفاصيل المهمة وقبولها.
4. تحديث الحالة.
5. الأرباح وسجل المهام.
6. وثائق الحساب وحالة الموافقة.

### المدير
1. لوحة الإحصائيات.
2. اعتماد أصحاب الأنشطة والسائقين.
3. إدارة الأقسام والتصنيفات.
4. إدارة المنشورات والبلاغات.
5. إدارة الإعلانات.
6. إعداد الخطط والأسعار والحدود.
7. سجل الإجراءات.

## نموذج البيانات
- profiles, verification_documents
- categories, businesses, business_members
- products, services, business_hours
- posts, post_likes, comments, reports
- carts, orders, order_items, order_status_history
- drivers, delivery_assignments, delivery_locations
- bookings, availability_slots
- trips, transport_requests, driver_offers
- plans, subscriptions
- notifications, admin_logs, app_settings

## مراحل التنفيذ والقبول
A. الدخول والأقسام: OTP، ملفات الحساب، الموافقات، عرض الأقسام وإدارتها، RLS واختبارات الصلاحيات.
B. صفحات الأنشطة والمنشورات.
C. الطلبات والتوصيل والدفع عند الاستلام.
D. الحجوزات ومنع تعارض المواعيد على مستوى قاعدة البيانات.
E. التكسي والنقل والتتبع والعروض.
F. الاشتراكات اليدوية وإعلانات الواجهة.

لا تبدأ المرحلة التالية إلا بعد موافقة المستخدم على نتائج اختبار المرحلة الحالية.
