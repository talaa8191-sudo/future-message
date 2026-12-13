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
- حد معدّل لكل IP: 10 رسائل/ساعة و30 سطراً/ساعة (best-effort داخل الدالة؛
  لحد صارم عالمي أضف Upstash Redis).
- إبلاغ: 3 بلاغات تخفي الرسالة/السطر تلقائياً.
- Neon المجانية تكفي بداية الترند؛ عند النمو رقِّ خطة Neon وفعّل النسخ الاحتياطي/Point-in-time restore.

## البنية
- `public/index.html` — الواجهة العربية RTL
- `api/` — دوال serverless: messages, lines, retrieve, report, stats
- `lib/db.js` — Neon/Postgres عبر `DATABASE_URL` مع fallback ذاكرة للتجربة
- `server.js` — خادم تطوير محلي فقط
