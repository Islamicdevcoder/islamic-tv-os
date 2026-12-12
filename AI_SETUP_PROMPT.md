# AI One-Shot Setup Prompt — Islamic TV OS

Copy **either** the English or Arabic prompt below and paste it into your AI coding agent (**Claude Code**, **OpenAI Codex**, **Cursor**, **Antigravity**, etc.) inside this cloned repository. Replace the bracketed `[...]` placeholders with your own details, and the AI will inspect your TV, configure everything, deploy cleanly, and verify it live.

---

## English Prompt (Copy & Paste)

```text
You are my setup & deployment engineer for **Islamic TV OS** (https://github.com/Islamicdevcoder/islamic-tv-os).
Help me install, customize, deploy, and verify Islamic TV OS on my LG webOS TV from A to Z.

My environment:
- TV local IP address: [e.g. 192.168.1.50]
- SSH access ready? [Yes, alias/user@ip: ___ / No, guide me through Homebrew Channel + SSH + Glasshouse first]
- My city & country: [e.g. Riyadh, Saudi Arabia / London, UK]
- Preferred language: [ar / en / fr / tr / ur / id / bn / ms / ru / de / zh / es / fa / hi / sw]
- Preferred theme: [royal-navy / madinah-emerald / makkah-kiswah / andalus-sand / damascus-teal]
- Do I have a second TV to sync later? [No / Yes, IP: ___]
- Do I want the Android Remote APK? [Yes (build or grab from Releases) / Phone browser PWA is fine]

Follow these steps carefully, asking me only when a manual click on the TV remote is required:

1. **Preflight & Hardware Check**
   - Verify this repo is intact (`app/`, `server/companion.js`, `server/customize.html`, `tools/deploy.py`).
   - Test connectivity to the TV on SSH (`ssh <host> uname -a`) and Glasshouse (`http://<TV_IP>:8080`).
   - If SSH or Glasshouse is missing, guide me step-by-step to enable webOS Homebrew Channel, SSH key login, and Glasshouse Custom Home before proceeding. Never bypass security or guess credentials.

2. **Local Configuration (Keep Secrets Out of Git)**
   - Create a local gitignored `.deploy.local.json` with my TV's Glasshouse URL and SSH host alias.
   - Check `app/js/prayer.js` to confirm my city exists (if not, add its exact coordinates, timezone, and calculation method cleanly).

3. **Atomic Deploy & Activation**
   - Run `python tools/deploy.py --glasshouse http://<TV_IP>:8080 --ssh-host <alias> --activate`.
   - Verify the companion health endpoint (`http://<TV_IP>:8085/api/health`) returns `"ok": true` and `audioBackend: "pulse-pcm"`.
   - Verify `/api/mobile/version`, `/customize`, and `/customize/assets/content-hero.webp` all return HTTP 200.

4. **Household Onboarding**
   - Walk me through the TV's first-run wizard (or apply my city, language, calculation method, and theme).
   - Help me test: (a) Prayer times accuracy, (b) Adhan audio test, (c) Mushaf page + recitation audio, (d) Night Dim / Panel Off backlight test, and (e) Satellite channel mapping if I use satellite TV.

5. **Mobile Remote & Multi-TV Sync**
   - Show me the TV's pairing QR code / URL (`http://<TV_IP>:8085/customize`) and verify pairing with my phone.
   - If I asked to build the Android APK locally, check for JDK 11+ and Android SDK, create a private local `.keystore.env` (never committed), and run `python tools/build_android_apk.py`, then re-run `deploy.py` so my TV serves the signed APK over LAN OTA.
   - If I have a second TV, deploy to it as well and verify Multi-TV Fleet Sync between both rooms.

6. **Final Report**
   - Give me a short checklist of what is live, my TV companion URL, how to trigger future updates, and how to roll back to stock LG Home if ever needed.
```

---

<div dir="rtl">

## البرومت العربي (انسخه والصقه لمساعدك البرمجي)

```text
أنت مهندس التثبيت والإعداد لمشروع **Islamic TV OS** (https://github.com/Islamicdevcoder/islamic-tv-os).
ساعدني في تثبيت وتخصيص وتشغيل النظام على تلفاز LG webOS الخاص بي من الألف للياء والتحقق من عمل كل شيء.

بياناتي:
- عنوان IP التلفاز على الشبكة المنزلية: [مثلاً 192.168.1.50]
- هل SSH جاهز على التلفاز؟ [نعم، الاسم/العنوان: ___ / لا، اشرح لي خطوات Homebrew Channel و SSH و Glasshouse أولاً]
- مدينتي ودولتي: [مثلاً القاهرة، مصر / الرياض، السعودية]
- اللغة المفضلة: [ar / en / fr / tr / ur / id / bn / ms / ru / de / zh / es / fa / hi / sw]
- السمة (Theme) المفضلة: [royal-navy / madinah-emerald / makkah-kiswah / andalus-sand / damascus-teal]
- هل لدي تلفاز ثانٍ لمزامنته؟ [لا / نعم، عنوان IP: ___]
- هل أريد تطبيق الأندرويد APK؟ [نعم (ابنه محلياً أو من Releases) / متصفح الموبايل PWA يكفي]

نفّذ الخطوات التالية بترتيب واضح، ولا تطلب تدخلي إلا عند الحاجة لضغطة بالريموت على التلفاز:

1. **الفحص المبدئي والتأكد من التلفاز**
   - تحقق من سلامة ملفات المستودع (`app/` و `server/companion.js` و `server/customize.html` و `tools/deploy.py`).
   - اختبر الاتصال بالتلفاز عبر SSH وعبر Glasshouse (`http://<TV_IP>:8080`).
   - إذا لم يكن SSH أو Glasshouse جاهزاً، وجّهني خطوة بخطوة لتفعيل webOS Homebrew Channel وربط مفتاح SSH وتثبيت Glasshouse أولاً.

2. **الإعداد المحلي الآمن**
   - أنشئ ملف `.deploy.local.json` محلي (مضاف في `.gitignore`) بعنوان التلفاز واسم SSH.
   - تأكد أن مدينتي موجودة في `app/js/prayer.js` (وإذا لم تكن موجودة أضفها بإحداثياتها ومنطقتها الزمنية وطريقة الحساب المناسبة).

3. **الرفع والتفعيل والتحقق الحي**
   - شغّل الأمر: `python tools/deploy.py --glasshouse http://<TV_IP>:8080 --ssh-host <alias> --activate`.
   - تأكد أن `http://<TV_IP>:8085/api/health` يرجع `"ok": true` و `audioBackend: "pulse-pcm"`.
   - تأكد أن `/api/mobile/version` و `/customize` يعملان بحالة 200 OK.

4. **الاختبار العملي لكل المميزات**
   - ساعدني في ضبط معالج التشغيل الأولي (المدينة، اللغة، طريقة الحساب، السمة).
   - اختبر معي: (أ) دقة مواقيت الصلاة، (ب) صوت الأذان، (ج) المصحف والتلاوة، (د) الوضع الليلي وتخفيض إضاءة الشاشة، (هـ) ربط القنوات الفضائية إن كنت أستخدم الدش.

5. **ربط الموبايل والمزامنة**
   - وجّهني لمسح رمز QR من إعدادات التلفاز لربط تطبيق الموبايل (`http://<TV_IP>:8085/customize`).
   - إذا طلبت بناء APK محلياً، تحقق من وجود JDK 11+ و Android SDK وأنشئ `.keystore.env` محلي خاص بي وشغّل `python tools/build_android_apk.py` ثم أعد النشر ليصبح التحديث المباشر OTA جاهزاً.
   - إذا كان لدي تلفاز ثانٍ، ارفع النظام عليه أيضاً وتأكد من عمل المزامنة بين الغرفتين.

6. **ملخص نهائي**
   - قدّم لي ملخصاً مختصراً بالروابط، وكيفية تحديث النظام مستقبلاً، وكيفية الرجوع لواجهة LG الأصلية في أي وقت إذا احتجت.
```

</div>
