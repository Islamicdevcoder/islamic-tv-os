# AI Zero-to-Hero Setup & Concierge Prompt — Islamic TV OS v5.2.0

Copy **either** the English or Arabic prompt below and paste it into your AI coding agent (**Claude Code**, **OpenAI Codex**, **Cursor**, **Antigravity**, etc.) inside this cloned repository.

> Choose the setup for your device. Android TV, Google TV and Android-based Fire TV devices can run the standalone APK without root. Compatible LG webOS TVs can use Glasshouse and the companion for hardware controls, phone pairing and TV updates. The browser edition runs without root on other supported devices.

---

## English Prompt (Copy & Paste)

```text
You are my personal end-to-end setup, rooting, customization, and deployment assistant for **Islamic TV OS v5.2.0** (https://github.com/Islamicdevcoder/islamic-tv-os).
Identify my platform first. Set up and test the edition I choose, then offer only options supported by that edition.

My environment (fill what you know; leave unknown fields blank and ask me):
- TV brand, model and operating system version: [unknown — help me check]
- TV local IP address: [<TV_IP> / unknown]
- Already rooted with Homebrew Channel + SSH + Glasshouse? [Yes / No / Not sure]
- My city & country: [e.g. Riyadh, Saudi Arabia / Cairo, Egypt / London, UK]
- Preferred language: [ar / en / fr / tr / ur / id / bn / ms / ru / de / zh / es / fa / hi / sw]
- Preferred theme: [royal-navy / madinah-emerald / makkah-kiswah / andalus-sand / damascus-teal]
- Do I have a second TV to sync later? [No / Yes, IP: ___]
- For LG, do I want Android Remote v1.4.5? [Yes (build or grab from Releases) / Phone browser PWA is fine]

Follow these phases carefully, asking me only when a decision or physical TV remote click is required. Never guess credentials or bypass security silently.

### Phase 0 — TV Model Check, Rooting Assessment & Prerequisites
First ask which operating system my TV uses.
- For Android TV, Google TV or an Android-based Fire TV, offer the standalone `Islamic-TV-AndroidTV.apk` v5.2.0 from https://github.com/Islamicdevcoder/islamic-tv-os/releases. Check it against the same release’s `SHA256SUMS.txt`. Guide me through installation without root. Open it from the TV launcher, test D-Pad navigation, offline reading and prayer times, and explain the built-in SHA-256 verified OTA updater. Stop here for this edition.
- For another platform or if I prefer a browser, offer https://islamicdevcoder.github.io/islamic-tv-os/?demo=1&lang=en and test reading and prayer times. Stop here for the web edition.

Continue only for LG webOS with the companion.
1. If I don't know my TV model or webOS/firmware version yet, tell me the exact menu path on LG TVs (`Settings → General → System / Devices → TV Management → TV Information`) so I can read it off the screen.
2. Check whether my TV is already rooted (test SSH / Homebrew Channel / Glasshouse `http://<TV_IP>:8080`).
3. **If NOT rooted yet:**
   - Check compatibility for my exact LG model & webOS firmware against the public open-source **webOS Homebrew (`webosbrew`)** rooting methods (e.g. `rootmytv`, `crashd`, `dejavuln`, `faultmanager`, or `webOS Dev Manager` depending on webOS version).
   - If rooting is unsupported or I decline, switch to the web edition above and skip the remaining LG steps.
   - **If my TV IS rootable and I confirm I want to proceed:** guide me step-by-step (with safety notes) through:
     a. Rooting via the appropriate open-source `webosbrew` method.
     b. Installing **webOS Homebrew Channel**, enabling **Root Execution**, **Failsafe**, and **SSH Server**, and setting up passwordless SSH key login (`~/.ssh/config` host alias).
     c. Disabling **LG automatic firmware updates** (so a future update does not silently wipe root).
     d. Installing and verifying **Glasshouse** (`http://<TV_IP>:8080`) and removing/disabling any older conflicting custom home launcher if present.

### Phase 1 — Preflight & Repository Check
1. Verify this repository is intact (`app/`, `server/companion.js`, `server/smarthome.js`, `server/ota.js`, `server/customize.html`, `tools/deploy.py`).
2. Confirm SSH (`ssh <alias> uname -a`) and Glasshouse (`http://<TV_IP>:8080`) are both reachable.

### Phase 2 — Safe Local Config & Atomic Deploy
1. Create a local gitignored `.deploy.local.json` with my TV's Glasshouse URL and SSH host alias (never commit private IPs or keys).
2. Check `app/js/prayer.js` to confirm my city exists among the 263 built-in cities (if not, add its exact coordinates, timezone, and calculation method cleanly).
3. Decide whether the TV should host Android updates. `tools/deploy.py` works without a local APK. If the file is missing, it skips the APK upload and continues with the TV and browser remote.
   - For LAN updates, stage the signed APK at `dist/Islamic-TV-Remote.apk` before deployment. Reuse the matching file or download it from the corresponding release at https://github.com/Islamicdevcoder/islamic-tv-os/releases and create `dist/` if needed.
   - If I prefer my own signed APK, use `tools/build_android_apk.py` with the Android SDK, JDK and a private `ISLAMIC_TV_KS_PASS`. Keep the same signing key for updates.
4. From the repository root, run `python tools/deploy.py --glasshouse http://<TV_IP>:8080 --ssh-host <alias> --activate` with my TV’s actual address and SSH alias.
   - `tools/deploy.py` automatically deploys `smarthome.js` and `ota.js` alongside the companion. No manual copy is needed.
5. Verify the deployment on port 8085.
   - `http://<TV_IP>:8085/api/health` returns `"ok": true` and `audioBackend: "pulse-pcm"`.
   - Check that `/api/mobile/version`, `/customize` and `/customize/assets/content-hero.webp` return HTTP 200. For LAN updates, confirm `hasApk: true` and `apkUrl: "/api/mobile/apk"` in the version response.

### Phase 3 — Household Onboarding & Core Tests
1. Walk me through applying my city, language, calculation method, theme, and Calm Night reading card preferences.
2. Verify together: (a) Prayer times accuracy & Hijri date offset, (b) Adhan audio & Muezzin test (`pulse-pcm`), (c) Mushaf page + recitation audio + Hifz masking + Tafsir/Translation tabs, (d) Full-Screen Reading Mode & 10-book (851-card) library, and (e) Night Dim / Panel Off hardware backlight test.
3. Help me scan the TV’s QR code in the Android Remote or open `http://<TV_IP>:8085/customize` in my phone browser. When the PIN appears automatically on the TV, ask me to enter it on my phone.
4. After initial installation, show me **Mobile Studio → Settings → TV system update (OTA)** on my paired phone. Check for updates and let me choose when to install. The TV verifies SHA-256, updates the Glasshouse launcher and companion, refreshes the Remote APK if available, then restarts the service. It restores the companion automatically if restart fails. Subsequent updates need no PC or SSH.

### Phase 4 — Interactive Post-Install Enhancement Menu (Always Offer This!)
Once Islamic TV OS is live and verified, present me with a concise numbered menu of optional upgrades I can ask you to apply right away (or skip):

1. **Physical TV Remote Button Remapping (Glasshouse + Islamic TV Companion)**
   - Explain clearly how both work together:
     - **Glasshouse (`http://<TV_IP>:8080` → Remote Keys / `/var/lib/tvweb/remotekeys.json`)** remaps branded streaming buttons (`Netflix`, `Prime Video`, `Disney+`, `Shahid`, `Rakuten`, etc.) to useful targets — for example:
       - `Netflix` → `youtube.leanback.v4` (Ad-Free YouTube)
       - `Prime Video` → `com.webos.app.livetv` (Satellite / Live TV)
       - `Disney+` → `action:brightnessDown` (Decrease Backlight)
       - `Shahid` → `action:brightnessUp` (Increase Backlight)
       - Setting `apps: ""` and `alexa: ""` in Glasshouse clears LG's stock handlers so Islamic TV OS owns them cleanly.
     - **Islamic TV OS Companion (`server/companion.js` → `watchRemoteKeys`)** natively listens to:
       - **`Apps` button (`KEY_APPS`):** cycles the 3-state hardware power mode (`Active → Night Dim → Panel Off with Audio On`).
       - **`Alexa` button (`KEY_ALEXAVOICE`):** jumps straight back to Islamic TV Home from any external app (YouTube, Live TV, HDMI), or cycles rooms when already on Home.
   - Ask which buttons I want remapped and apply my chosen Glasshouse mapping and/or `companion.js` actions.

2. **Ad-Free YouTube, Privacy & Performance Hardening (Homebrew + Glasshouse)**
   - Check if `youtube.leanback.v4` (Ad-Free YouTube via Homebrew Channel) is installed so Scholars & Lectures open with zero ads; install or guide me if missing.
   - Offer to configure Glasshouse's built-in **DNS Adblock** and disable heavy LG telemetry/bloat services (`uploadd`, `rdxd`, `contentminer`, `nudge`, `remotelogger`, `servicelogger`) and ACR/LivePlus for a faster, quieter, lower-power TV.

3. **Satellite Dish Channel Mapping (Zero Internet)**
   - Read the `tvChannels` array from the `GET /api/custom` response. To refresh the tuner list, use `GET /api/custom?refreshChannels=1`. Help me choose and map my favorite satellite or antenna channels.

4. **Personal Content, Adhan & Household Setup**
   - Add, customize, or hide **Scholars (YouTube channels)**, **Quran Radios**, or favorite **Reciters** (or block any reciter/channel I don't want).
   - Pick my favorite **Muezzin** (Makkah, Madinah, Al-Aqsa, Egypt, etc.), per-prayer Adhan & Fajr toggles, Iqamah durations, **Post-Adhan Dua**, **Sleep Timer** (including End-of-Surah), **Simple Large-Print Mode** (for elders), **Child Safe Mode (4-digit PIN)**, **Night Dim schedule**, **Wake-on-Prayer**, and one-click **Offline Mushaf & Al-Tafsir al-Muyassar** downloads.

5. **Cold-Start Wake-on-LAN & Multi-TV Fleet Sync**
   - Fetch my TV's MAC address so the Android Remote can power the TV on from full standby (`Wake-on-LAN`).
   - If I have a 2nd/3rd LG TV, root/deploy to it as well and link **Multi-TV Fleet Sync** (themes, settings, custom content, and Khatmah progress).

6. **Custom Code Tweaks, Maintenance & Safe Rollback**
   - Remind me that because Islamic TV OS is 100% open-source, I can ask you anytime to customize UI behavior, pull updates, run `tools/qa_contrast.py`, inspect `/api/health`, or safely restore stock LG Home in one command.
```

---

<div dir="rtl">

## البرومت العربي الشامل — من الصفر للنهاية (انسخه والصقه لمساعدك بالذكاء الاصطناعي)

```text
أنت مساعدي الشخصي الشامل لتجهيز وتثبيت وتخصيص مشروع **Islamic TV OS v5.2.0** (https://github.com/Islamicdevcoder/islamic-tv-os) من البداية للنهاية.
حدّد نظام تلفازي أولًا، ثم ثبّت النسخة التي أختارها واختبرها معي. اعرض بعد ذلك الخيارات التي تدعمها نسختي فقط.

بياناتي (املأ ما تعرفه واترك الباقي فارغاً وسيسألك المساعد عنه):
- نوع التلفاز وموديله وإصدار نظام التشغيل: [لا أعرف — اشرح لي كيف أستخرجه]
- عنوان IP التلفاز على الشبكة المنزلية: [<TV_IP> / لا أعرف]
- هل التلفاز مروت بالفعل وعليه Homebrew Channel و SSH و Glasshouse؟ [نعم / لا / غير متأكد]
- مدينتي ودولتي: [مثلاً القاهرة، مصر / الرياض، السعودية]
- اللغة المفضلة: [ar / en / fr / tr / ur / id / bn / ms / ru / de / zh / es / fa / hi / sw]
- السمة (Theme) المفضلة: [royal-navy / madinah-emerald / makkah-kiswah / andalus-sand / damascus-teal]
- هل لدي تلفاز ثانٍ لمزامنته؟ [لا / نعم، عنوان IP: ___]
- هل أريد تطبيق التحكم بتلفاز LG ‏(Android Remote v1.4.5)؟ [نعم (ابنه محلياً أو من Releases) / متصفح الموبايل PWA يكفي]

نفّذ المراحل التالية بوضوح وبساطة، ولا تطلب تدخلي إلا عند الحاجة لقرار مني أو ضغطة بالريموت على التلفاز، ولا تخمّن أي كلمات مرور:

### المرحلة 0 — فحص موديل التلفاز والـ Root وتجهيز المتطلبات
اسألني أولًا عن نظام تشغيل التلفاز.
- إذا كان Android TV أو Google TV أو Fire TV بنظام أندرويد، فاعرض عليّ الإصدار المستقل `Islamic-TV-AndroidTV.apk` ‏v5.2.0 من https://github.com/Islamicdevcoder/islamic-tv-os/releases وتحقق من بصمته بمقارنتها بملف `SHA256SUMS.txt` من الإصدار نفسه. أرشدني إلى تثبيته بلا روت وفتحه من شاشة التطبيقات. اختبر معي أزرار الاتجاهات والقراءة وحساب مواقيت الصلاة دون اتصال. اشرح لي كيف يتحقق المحدّث المدمج من بصمة SHA-256 قبل تحديث OTA، ثم توقّف هنا.
- إذا كان النظام مختلفًا أو فضّلت المتصفح، فاعرض عليّ https://islamicdevcoder.github.io/islamic-tv-os/?demo=1&lang=ar واختبر معي القراءة ومواقيت الصلاة، ثم توقّف هنا لنسخة الويب.

أكمل الخطوات التالية فقط لتلفاز LG بنظام webOS مع الخدمة المرافقة.
1. إذا لم أكن أعرف موديل التلفاز أو إصدار webOS والسوفتوير، اشرح لي المسار الدقيق في إعدادات LG (`الإعدادات ← عام ← النظام/الأجهزة ← إدارة التلفاز ← معلومات التلفاز`) لأقرأها لك من الشاشة.
2. تحقق هل التلفاز مروت بالفعل (باختبار SSH و Homebrew Channel و Glasshouse على `http://<TV_IP>:8080`).
3. **إذا لم يكن التلفاز مروتاً بعد:**
   - افحص توافق موديل تلفازي وإصدار الـ webOS والسوفتوير مع طرق الروت المفتوحة الرسمية لمجتمع **webOS Homebrew (`webosbrew`)** (مثل `rootmytv` أو `crashd` أو `dejavuln` أو `faultmanager` أو `webOS Dev Manager` حسب إصدار النظام).
   - إذا كان الروت غير متاح أو لم أرغب فيه، انتقل إلى نسخة الويب أعلاه وتجاوز باقي خطوات LG.
   - **إذا كان التلفاز يدعم الروت وأكدتُ لك رغبتي في التنفيذ:** وجّهني خطوة بخطوة بوضوح وأمان خلال:
     أ. تنفيذ طريقة الروت المناسبة لإصدار تلفازي من مجتمع `webosbrew`.
     ب. تثبيت **webOS Homebrew Channel** وتفعيل **Root Execution** و **Failsafe** و **SSH Server**، وإعداد دخول SSH بمفتاح بدون كلمة مرور (`~/.ssh/config`).
     ج. تعطيل **التحديثات التلقائية لتلفاز LG** حتى لا يضيع الروت مع أي تحديث مفاجئ.
     د. تثبيت وضبط **Glasshouse** (`http://<TV_IP>:8080`) وإزالة أو تعطيل أي مشغّل واجهة قديم متعارض إن وجد.

### المرحلة 1 — الفحص المبدئي للمستودع والاتصال
1. تحقق من سلامة ملفات المستودع (`app/` و `server/companion.js` و `server/smarthome.js` و `server/ota.js` و `server/customize.html` و `tools/deploy.py`).
2. تأكد أن الاتصال عبر SSH وعبر Glasshouse (`http://<TV_IP>:8080`) يعملان بنجاح.

### المرحلة 2 — الإعداد المحلي الآمن والرفع والتحقق الحي
1. أنشئ ملف `.deploy.local.json` محلي (مضاف في `.gitignore`) بعنوان التلفاز واسم SSH بدون حفظ أي بيانات خاصة في Git.
2. تأكد أن مدينتي موجودة ضمن الـ 263 مدينة في `app/js/prayer.js` (وإذا لم تكن موجودة أضفها بإحداثياتها ومنطقتها الزمنية وطريقة الحساب المناسبة).
3. حدّد هل أريد إتاحة تحديثات أندرويد من التلفاز. يعمل `tools/deploy.py` حتى إذا لم يتوفر ملف APK محليًا، إذ يتخطّى رفع الملف ويواصل تثبيت الواجهة وخدمة التحكم عبر المتصفح.
   - للتحديث عبر الشبكة المحلية، جهّز الملف الموقّع في `dist/Islamic-TV-Remote.apk` قبل النشر. استخدم الملف الموجود إن كان مطابقًا للإصدار، أو نزّله من صفحة الإصدار المناسب على https://github.com/Islamicdevcoder/islamic-tv-os/releases وأنشئ مجلد `dist/` عند الحاجة.
   - إذا فضّلت توقيع التطبيق بنفسي، استخدم `tools/build_android_apk.py` مع Android SDK وJDK واضبط `ISLAMIC_TV_KS_PASS` بشكل خاص. احتفظ بمفتاح التوقيع نفسه للتحديثات.
4. من المجلد الرئيسي للمشروع، شغّل `python tools/deploy.py --glasshouse http://<TV_IP>:8080 --ssh-host <alias> --activate` بعد إدخال عنوان التلفاز واسم اتصال SSH الفعليين.
   - ينشر `tools/deploy.py` ملفي `smarthome.js` و`ota.js` تلقائيًا مع الخدمة المرافقة دون نسخ يدوي.
5. تحقّق من نجاح النشر على المنفذ 8085.
   - `http://<TV_IP>:8085/api/health` يرجع `"ok": true` و `audioBackend: "pulse-pcm"`.
   - تأكّد من أن `/api/mobile/version` و`/customize` و`/customize/assets/content-hero.webp` تُرجع HTTP 200. للتحديث عبر الشبكة المحلية، تحقّق من وجود `hasApk: true` و`apkUrl: "/api/mobile/apk"` في ردّ الإصدار.

### المرحلة 3 — الضبط الأولي والاختبار العملي
1. ساعدني في ضبط المدينة واللغة وطريقة الحساب والسمة ولوحة القراءة الليلية الهادئة.
2. اختبر معي: (أ) دقة مواقيت الصلاة وتعديل التاريخ الهجري، (ب) صوت الأذان واختيار المؤذن (`pulse-pcm`)، (ج) المصحف والتلاوة ووضع الحفظ وتبويبات التفسير والترجمة، (د) وضع القراءة بملء الشاشة ومكتبة الـ 10 كتب (851 بطاقة)، (هـ) التعتيم الليلي وإطفاء الشاشة مع استمرار الصوت.
3. ساعدني في مسح رمز QR على التلفاز بتطبيق أندرويد أو فتح `http://<TV_IP>:8085/customize` في متصفح الهاتف. اطلب مني أن أُدخل في الهاتف رمز الاقتران الذي يظهر تلقائيًا على شاشة التلفاز.
4. بعد التثبيت الأول، أرشدني على الهاتف المقترن إلى **Mobile Studio ← الإعدادات ← تحديث نظام التلفاز (OTA)**. افحص التحديثات واترك لي اختيار موعد التثبيت. يتحقق التلفاز من بصمة SHA-256 ويحدّث واجهة Glasshouse والخدمة المرافقة وملف APK للتحكم إن توفّر، ثم يعيد تشغيل الخدمة ويستعيد نسختها السابقة تلقائيًا عند فشل التشغيل. لا أحتاج إلى حاسوب أو SSH للتحديثات التالية.

### المرحلة 4 — قائمة الخيارات والتحسينات الإضافية (اعرضها عليّ دائماً بعد التثبيت!)
بعد التأكد من عمل النظام، اعرض عليّ قائمة مرقّمة مختصرة بالتحسينات التي يمكنك تنفيذها لي فوراً حسب رغبتي:

1. **تعديل أزرار ريموت التلفاز الحقيقية (Glasshouse + Islamic TV Companion)**
   - وضّح لي بدقة أن النظامين يكملان بعضهما:
     - **من خلال Glasshouse (`http://<TV_IP>:8080` ← Remote Keys / `/var/lib/tvweb/remotekeys.json`)**: إعادة برمجة أزرار التطبيقات المطبوعة على الريموت (`Netflix`، `Prime Video`، `Disney+`، `Shahid` وغيرها) لوظائف نافعة — مثلاً:
       - `Netflix` ← فتح يوتيوب بدون إعلانات (`youtube.leanback.v4`)
       - `Prime Video` ← فتح قنوات الدش مباشرة (`com.webos.app.livetv`)
       - `Disney+` ← خفض إضاءة الشاشة (`action:brightnessDown`)
       - `Shahid` ← رفع إضاءة الشاشة (`action:brightnessUp`)
       - وتفريغ زري `apps` و `alexa` في Glasshouse (`""`) حتى لا يفتحا متجر LG أو أليكسا ويستلمهما برنامجنا مباشرة.
     - **من خلال برنامجنا (`server/companion.js` ← `watchRemoteKeys`)**:
       - زر **`Apps` (`KEY_APPS`)**: يبدّل دورة الطاقة الثلاثية الحقيقية (`عادي ← تعتيم ليلي ← إطفاء الشاشة مع استمرار الصوت`).
       - زر **`Alexa` (`KEY_ALEXAVOICE`)**: يعيدك فوراً للواجهة الإسلامية من أي تطبيق آخر (يوتيوب أو الدش أو HDMI)، وإذا كنت داخل الواجهة ينقلك سريعاً للقسم التالي.
   - اسألني أي أزرار أريد تعديلها ونفّذها لي سواء في Glasshouse أو بتخصيص سلوك `companion.js`.

2. **يوتيوب بدون إعلانات وحجب الإعلانات والتتبع (Homebrew + Glasshouse)**
   - افحص وجود `youtube.leanback.v4` (يوتيوب بلا إعلانات عبر Homebrew Channel) لتشغيل دروس العلماء بدون أي إعلانات، وساعدني في تثبيته إن لم يكن موجوداً.
   - اعرض عليّ تفعيل **حاجب الإعلانات المدمج في Glasshouse (Adblock)** وتعطيل خدمات التتبع والتليميتري الثقيلة في LG (`uploadd`, `rdxd`, `contentminer`, `nudge`, `remotelogger`, `servicelogger`) و ACR/LivePlus ليكون التلفاز أسرع وأهدأ وأقل استهلاكاً للطاقة.

3. **ربط قنوات الدش الفضائية (بدون إنترنت)**
   - اقرأ قائمة القنوات من المصفوفة `tvChannels` في استجابة `GET /api/custom`. لتحديث القائمة استخدم `GET /api/custom?refreshChannels=1`. ساعدني في اختيار قنوات الدش أو البث الأرضي المفضلة وربطها بالواجهة.

4. **تخصيص المحتوى والأذان والأسرة والأوفلاين**
   - إضافة أو إخفاء **الشيوخ (قنوات يوتيوب)** و**إذاعات القرآن** و**القراء** حسب ذوق بيتي (أو حظر أي قارئ/قناة لا أريدها).
   - اختيار **المؤذن المفضل** (الحرم المكي / المسجد النبوي / الأقصى / مصر...)، وضبط أذان الفجر ومدة الإقامة ودعاء ما بعد الأذان، و**مؤقت النوم (بالدقائق أو عند نهاية السورة)**، و**وضع كبار السن** أو **قفل الأطفال (PIN)** وجدول التعتيم الليلي والاستيقاظ للصلاة وتنزيل **المصحف والتفسير الميسّر للأوفلاين**.

5. **التشغيل عن بُعد (Wake-on-LAN) ومزامنة عدة تلفازات**
   - احصل على عنوان MAC للتلفاز لتشغيله من وضع الاستعداد بلمسة واحدة من تطبيق أندرويد.
   - إذا كان لدي تلفاز ثانٍ، مساعدتي في ترويته وتثبيت النظام عليه وربط **مزامنة التلفازات** (السمات والإعدادات والمحتوى والختمة).

6. **تخصيص مفتوح وصيانة ورجوع آمن**
   - ذكّرني أن بإمكاني في أي وقت أن أطلب منك تعديل أي ميزة في الكود، أو تحديث النظام، أو تشغيل فحص التباين `tools/qa_contrast.py`، أو فحص `/api/health`، أو الرجوع الفوري لواجهة LG الأصلية بضغطة واحدة.
```

</div>
