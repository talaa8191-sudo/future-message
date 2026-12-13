# رسالة من المستقبل ✉️

**جرّبه الآن:** https://future-message-blond.vercel.app

> لو كتبت لنفسك بعد سنة… وش بتقول؟ وفي الطريق، غرباء ما تعرفهم بيضيفون سطرهم.

موقع عربي مجهول: تكتب رسالة لنفسك أو لغريب، تختار مدة سفرها (يوم إلى سنة كحد أقصى)،
وفي الطريق يقرأها الغرباء ويضيف كلٌّ منهم سطراً واحداً — أو تختمها تماماً.
بدون حسابات: رمز سرّي يفتح الرسالة يوم تصل.

## التشغيل محلياً
```bash
npm install
npm run dev   # http://localhost:3000 — بدون DATABASE_URL يعمل بذاكرة مؤقتة (تجريبي)
```

## النشر على Vercel (إنتاج)
1. أنشئ قاعدة Neon مجانية: https://neon.tech → انسخ `DATABASE_URL`.
2. ارفع هذا المشروع إلى GitHub ثم Vercel → **Add New Project** → استورد المستودع.
3. في **Settings → Environment Variables** أضف `DATABASE_URL` بقيمة Neon.
4. **Deploy**. الجداول تُنشأ تلقائياً أول طلب. لا إعدادات بناء مطلوبة (Node serverless + static).

بديل CLI: `npm i -g vercel && vercel login && vercel --prod` ثم أضف `DATABASE_URL` من لوحة Vercel وأعد النشر.

## تحمّل الضغط (الترند)
- الصفحات ثابتة وتُقدَّم من CDN؛ الحمل على قاعدة البيانات فقط (نصوص صغيرة).
- تجميع اتصالات Postgres بحد أقصى 3 لكل دالة، وفهارس على تاريخ التسليم والأسطر.
- حد معدّل لكل IP: 5 رسائل/ساعة و15 سطراً/ساعة و10 محاولات فتح/ساعة (best-effort داخل الدالة؛
  لحد صارم عالمي أضف Upstash Redis).
- إبلاغ: 3 مُبلِّغين مختلفين يخفون الرسالة/السطر تلقائياً (بلاغ واحد لكل شخص).
- Neon المجانية تكفي بداية الترند؛ عند النمو رقِّ خطة Neon وفعّل النسخ الاحتياطي/Point-in-time restore.

## البنية
- `public/index.html` — الواجهة العربية RTL
- `api/` — دوال serverless: messages, lines, retrieve, report, stats, visit (عدّ مستخدمين مجهول: معرّف عشوائي في localStorage يُحفظ hash فقط، بلا IP ولا تتبع)
- `lib/db.js` — Neon/Postgres عبر `DATABASE_URL` مع fallback ذاكرة للتجربة
- `server.js` — خادم تطوير محلي فقط

## الأمان والرابط الرسمي
الرابط الرسمي الوحيد: https://future-message-blond.vercel.app — أي نسخة ثانية من هذا الكود المفتوح المصدر ليست منا. راجع [SECURITY.md](SECURITY.md) وبصمات `CHECKSUMS.sha256` وإصدارات GitHub للتحقق. الترخيص MIT.
