# الشيخ ناصر

موقع لمتابعة الطفل يوميًا: الرضعات (طبيعية، صناعي، حليب مشفوط) مع مؤقت للرضاعة، والإخراج، وجلسات الشفط، والوزن والطول، ولوحة يومية وأسبوعية. يسجّل فيه أكثر من فرد من العائلة، ويُحمى برمز عائلي.

## الملفات
- `index.html`: الصفحة كاملة (التصميم والمنطق).
- `fb.js`: الربط بـ Firebase (تسجيل الدخول بالرمز العائلي وقاعدة البيانات).
- `config.js`: بيانات مشروع Firebase. هذه القيم ليست سرية.
- `firestore.rules`: قواعد الحماية، وتُلصق في Firebase Console.
- `manifest.json` والأيقونات: لإضافة الموقع إلى الشاشة الرئيسية في الجوال.

## الإعداد في Firebase
1. أنشئوا مشروعًا في Firebase Console.
2. **Firestore Database**: أنشئوا قاعدة البيانات في وضع الإنتاج (Production).
3. **Authentication**: فعّلوا طريقة Email/Password، ثم أضيفوا مستخدمًا بريده `family@nasser.app` وكلمة مروره هي الرمز العائلي. انسخوا معرّف المستخدم (User UID).
4. في إعدادات Authentication أوقفوا إنشاء الحسابات الجديدة (User actions › Enable create)، إن كان الخيار متاحًا.
5. في Firestore › Rules الصقوا محتوى `firestore.rules` بعد وضع معرّف المستخدم مكان `FAMILY_UID`، ثم انشروا القواعد.
6. أضيفوا تطبيق ويب (Web app) وانسخوا قيم `firebaseConfig` إلى `config.js`.
7. في Authentication › Settings › Authorized domains أضيفوا نطاق الموقع.

## الإشعارات
- `firebase-messaging-sw.js`: عامل الخدمة الذي يستقبل الإشعارات.
- `.github/workflows/notify.yml`: يعمل كل خمس دقائق، ويرسل إشعارًا قبل موعد الرضعة المتوقع بعشرين دقيقة، وآخر إذا تأخرت.
- يحتاج سرًّا في GitHub باسم `FIREBASE_SERVICE_ACCOUNT` يحوي ملف حساب الخدمة من Firebase، ومفتاح `vapidKey` في `config.js`.

## الذكريات
تُضغط الصور في المتصفح وتُحفظ في Firestore: مصغّرات داخل وثيقة الذكرى في `memories`، والصورة الكاملة في `photos`.

صُنع بحبّ من خالة نجد.
