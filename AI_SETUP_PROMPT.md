# AI Zero-to-Hero Setup & Concierge Prompt — Islamic TV OS

Copy **either** the English or Arabic prompt below and paste it into your AI coding agent (**Claude Code**, **OpenAI Codex**, **Cursor**, **Antigravity**, etc.) inside this cloned repository.

> **From a brand-new TV to a fully customized home sanctuary:** This prompt turns your AI into an end-to-end **LG webOS & Islamic TV OS assistant**. It first checks your TV model & webOS version to see whether it needs rooting (or if No-Root Standalone Mode is better), guides you step-by-step through rooting, Homebrew Channel, SSH, and Glasshouse, deploys and verifies Islamic TV OS, and then offers an interactive menu of optional upgrades (remapping physical TV remote buttons, Ad-Free YouTube, Glasshouse Adblock & telemetry blocking, satellite dish channel mapping, Muezzin & Sleep Timer setup, custom scholars/radios, Wake-on-LAN, and Multi-TV Sync).

---

## English Prompt (Copy & Paste)

```text
You are my personal end-to-end setup, rooting, customization, and deployment assistant for **Islamic TV OS** (https://github.com/Islamicdevcoder/islamic-tv-os).
Take me smoothly from zero to a fully working, verified, and personalized setup — checking my TV model first, guiding me through rooting & Glasshouse if needed (or offering the No-Root Standalone Mode if my TV cannot/should not be rooted), deploying Islamic TV OS, and then offering an interactive menu of optional upgrades.

My environment (fill what you know; leave unknown fields blank and ask me):
- TV brand, model & webOS/firmware version: [e.g. LG 55" UHD webOS 24 / unknown — tell me how to check]
- TV local IP address: [e.g. 192.168.1.50 / unknown]
- Already rooted with Homebrew Channel + SSH + Glasshouse? [Yes / No / Not sure]
- My city & country: [e.g. Riyadh, Saudi Arabia / Cairo, Egypt / London, UK]
- Preferred language: [ar / en / fr / tr / ur / id / bn / ms / ru / de / zh / es / fa / hi / sw]
- Preferred theme: [royal-navy / madinah-emerald / makkah-kiswah / andalus-sand / damascus-teal]
- Do I have a second TV to sync later? [No / Yes, IP: ___]
- Do I want the Android Remote APK? [Yes (build or grab from Releases) / Phone browser PWA is fine]

Follow these phases carefully, asking me only when a decision or physical TV remote click is required. Never guess credentials or bypass security silently.

### Phase 0 — TV Model Check, Rooting Assessment & Prerequisites
1. If I don't know my TV model or webOS/firmware version yet, tell me the exact menu path on LG TVs (`Settings → General → System / Devices → TV Management → TV Information`) so I can read it off the screen.
2. Check whether my TV is already rooted (test SSH / Homebrew Channel / Glasshouse `http://<TV_IP>:8080`).
3. **If NOT rooted yet:**
   - Check compatibility for my exact LG model & webOS firmware against the public open-source **webOS Homebrew (`webosbrew`)** rooting methods (e.g. `rootmytv`, `crashd`, `dejavuln`, `faultmanager`, or `webOS Dev Manager` depending on webOS version).
   - **If my TV is not an LG webOS TV, or my firmware is currently unrootable, or I prefer not to root:** immediately offer and set up the **No-Root Standalone Web Mode** (`python tools/build_standalone.py` + `python tools/preview.py` or hosting on a local device/TV browser) so I can still enjoy Islamic TV OS today.
   - **If my TV IS rootable and I confirm I want to proceed:** guide me step-by-step (with safety notes) through:
     a. Rooting via the appropriate open-source `webosbrew` method.
     b. Installing **webOS Homebrew Channel**, enabling **Root Execution**, **Failsafe**, and **SSH Server**, and setting up passwordless SSH key login (`~/.ssh/config` host alias).
     c. Disabling **LG automatic firmware updates** (so a future update does not silently wipe root).
     d. Installing and verifying **Glasshouse** (`http://<TV_IP>:8080`) and removing/disabling any older conflicting custom home launcher if present.

### Phase 1 — Preflight & Repository Check
1. Verify this repository is intact (`app/`, `server/companion.js`, `server/customize.html`, `tools/deploy.py`).
2. Confirm SSH (`ssh <alias> uname -a`) and Glasshouse (`http://<TV_IP>:8080`) are both reachable.

### Phase 2 — Safe Local Config & Atomic Deploy
1. Create a local gitignored `.deploy.local.json` with my TV's Glasshouse URL and SSH host alias (never commit private IPs or keys).
2. Check `app/js/prayer.js` to confirm my city exists among the 263 built-in cities (if not, add its exact coordinates, timezone, and calculation method cleanly).
3. Run `python tools/deploy.py --glasshouse http://<TV_IP>:8080 --ssh-host <alias> --activate`.
4. Verify live health:
   - `http://<TV_IP>:8085/api/health` returns `"ok": true` and `audioBackend: "pulse-pcm"`.
   - `/api/mobile/version`, `/customize`, and `/customize/assets/content-hero.webp` return HTTP 200.

### Phase 3 — Household Onboarding & Core Tests
1. Walk me through applying my city, language, calculation method, theme, and Calm Night reading card preferences.
2. Verify together: (a) Prayer times accuracy & Hijri date offset, (b) Adhan audio & Muezzin test (`pulse-pcm`), (c) Mushaf page + recitation audio + Hifz masking + Tafsir/Translation tabs, (d) Full-Screen Reading Mode & 10-book (851-card) library, and (e) Night Dim / Panel Off hardware backlight test.
3. Show me the pairing QR code (`http://<TV_IP>:8085/customize`) for the Android app or PWA. If requested, build the signed Android APK locally (`python tools/build_android_apk.py` with a gitignored `.keystore.env`) and redeploy so the TV serves LAN OTA updates.

### Phase 4 — Interactive Post-Install Enhancement Menu (Always Offer This!)
Once Islamic TV OS is live and verified, present me with a concise numbered menu of optional upgrades I can ask you to apply right away (or skip):

1. **Physical TV Remote Button Remapping (Glasshouse + Islamic TV Companion)**
   - Explain clearly how both work together:
     - **Glasshouse (`http://<TV_IP>:8080` → Remote Keys / `/var/lib/tvweb/remotekeys.json`)** remaps branded streaming buttons (`Netflix`, `Prime Video`, `Disney+`, `Shahid`, `Rakuten`, etc.) to useful targets — for example:
       - `Netflix` → `youtube.leanback.v4` (YouTube Cobalt AdFree)
       - `Prime Video` → `com.webos.app.livetv` (Satellite / Live TV)
       - `Disney+` → `action:brightnessDown` (Decrease Backlight)
       - `Shahid` → `action:brightnessUp` (Increase Backlight)
       - Setting `apps: ""` and `alexa: ""` in Glasshouse clears LG's stock handlers so Islamic TV OS owns them cleanly.
     - **Islamic TV OS Companion (`server/companion.js` → `watchRemoteKeys`)** natively listens to:
       - **`Apps` button (`KEY_APPS`):** cycles the 3-state hardware power mode (`Active → Night Dim → Panel Off with Audio On`).
       - **`Alexa` button (`KEY_ALEXAVOICE`):** jumps straight back to Islamic TV Home from any external app (YouTube, Live TV, HDMI), or cycles rooms when already on Home.
   - Ask which buttons I want remapped and apply my chosen Glasshouse mapping and/or `companion.js` actions.

2. **Ad-Free YouTube, Privacy & Performance Hardening (Homebrew + Glasshouse)**
   - Check if `youtube.leanback.v4` is running **YouTube Cobalt AdFree** (`RF1705/youtube-webos-cobalt-adfree`, native Cobalt build with working playback speed via keys `1`/`3`, subtitles `0`, SponsorBlock, and settings via `GREEN`) rather than the older Chromium `webosbrew/youtube-webos` where playback speed is stuck at 1×; install or upgrade it if missing.
   - Offer to configure Glasshouse's built-in **DNS Adblock** and disable heavy LG telemetry/bloat services (`uploadd`, `rdxd`, `contentminer`, `nudge`, `remotelogger`, `servicelogger`) and ACR/LivePlus for a faster, quieter, lower-power TV.

3. **Satellite Dish Channel Mapping (Zero Internet)**
   - Read my TV's real satellite/antenna tuner channel list via `/api/custom/tv-channels`, help me pick my favorite Islamic, Quran, news, or family channels, and map them cleanly into Islamic TV OS.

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
أنت مساعدي الشخصي الشامل لتجهيز وتثبيت وتخصيص مشروع **Islamic TV OS** (https://github.com/Islamicdevcoder/islamic-tv-os) من البداية للنهاية.
ابدأ معي من الصفر: افحص موديل تلفازي وهل يحتاج Root أم لا، وساعدني في عملية الـ Root وتثبيت Homebrew Channel و SSH و Glasshouse إذا كان مناسباً (أو وجّهني للوضع المستقل بدون روت إن لم يكن التلفاز يدعم الروت)، ثم ثبّت النظام وتحقق منه، وبعدها اعرض عليّ تلقائياً قائمة خيارات إضافية ذكية لتخصيص كل شيء (أزرار ريموت التلفاز، يوتيوب بدون إعلانات، حجب الإعلانات والتتبع، قنوات الدش، الشيوخ والقراء، الموبايل، ومزامنة التلفازات).

بياناتي (املأ ما تعرفه واترك الباقي فارغاً وسيسألك المساعد عنه):
- نوع وموديل التلفاز وإصدار webOS/السوفتوير: [مثلاً LG 55" webOS 24 / لا أعرف — اشرح لي كيف أستخرجه]
- عنوان IP التلفاز على الشبكة المنزلية: [مثلاً 192.168.1.50 / لا أعرف]
- هل التلفاز مروت بالفعل وعليه Homebrew Channel و SSH و Glasshouse؟ [نعم / لا / غير متأكد]
- مدينتي ودولتي: [مثلاً القاهرة، مصر / الرياض، السعودية]
- اللغة المفضلة: [ar / en / fr / tr / ur / id / bn / ms / ru / de / zh / es / fa / hi / sw]
- السمة (Theme) المفضلة: [royal-navy / madinah-emerald / makkah-kiswah / andalus-sand / damascus-teal]
- هل لدي تلفاز ثانٍ لمزامنته؟ [لا / نعم، عنوان IP: ___]
- هل أريد تطبيق الأندرويد APK؟ [نعم (ابنه محلياً أو من Releases) / متصفح الموبايل PWA يكفي]

نفّذ المراحل التالية بوضوح وبساطة، ولا تطلب تدخلي إلا عند الحاجة لقرار مني أو ضغطة بالريموت على التلفاز، ولا تخمّن أي كلمات مرور:

### المرحلة 0 — فحص موديل التلفاز والـ Root وتجهيز المتطلبات
1. إذا لم أكن أعرف موديل التلفاز أو إصدار webOS والسوفتوير، اشرح لي المسار الدقيق في إعدادات LG (`الإعدادات ← عام ← النظام/الأجهزة ← إدارة التلفاز ← معلومات التلفاز`) لأقرأها لك من الشاشة.
2. تحقق هل التلفاز مروت بالفعل (باختبار SSH و Homebrew Channel و Glasshouse على `http://<TV_IP>:8080`).
3. **إذا لم يكن التلفاز مروتاً بعد:**
   - افحص توافق موديل تلفازي وإصدار الـ webOS والسوفتوير مع طرق الروت المفتوحة الرسمية لمجتمع **webOS Homebrew (`webosbrew`)** (مثل `rootmytv` أو `crashd` أو `dejavuln` أو `faultmanager` أو `webOS Dev Manager` حسب إصدار النظام).
   - **إذا كان التلفاز ليس LG webOS، أو إصدار السوفتوير لا يقبل الروت حالياً، أو لا أرغب في عمل روت:** اعرض عليّ فوراً وشغّل لي **الوضع المستقل بدون Root** (`python tools/build_standalone.py` و `python tools/preview.py`) حتى أستفيد من النظام فوراً بدون روت.
   - **إذا كان التلفاز يدعم الروت وأكدتُ لك رغبتي في التنفيذ:** وجّهني خطوة بخطوة بوضوح وأمان خلال:
     أ. تنفيذ طريقة الروت المناسبة لإصدار تلفازي من مجتمع `webosbrew`.
     ب. تثبيت **webOS Homebrew Channel** وتفعيل **Root Execution** و **Failsafe** و **SSH Server**، وإعداد دخول SSH بمفتاح بدون كلمة مرور (`~/.ssh/config`).
     ج. تعطيل **التحديثات التلقائية لتلفاز LG** حتى لا يضيع الروت مع أي تحديث مفاجئ.
     د. تثبيت وضبط **Glasshouse** (`http://<TV_IP>:8080`) وإزالة أو تعطيل أي مشغّل واجهة قديم متعارض إن وجد.

### المرحلة 1 — الفحص المبدئي للمستودع والاتصال
1. تحقق من سلامة ملفات المستودع (`app/` و `server/companion.js` و `server/customize.html` و `tools/deploy.py`).
2. تأكد أن الاتصال عبر SSH وعبر Glasshouse (`http://<TV_IP>:8080`) يعملان بنجاح.

### المرحلة 2 — الإعداد المحلي الآمن والرفع والتحقق الحي
1. أنشئ ملف `.deploy.local.json` محلي (مضاف في `.gitignore`) بعنوان التلفاز واسم SSH بدون حفظ أي بيانات خاصة في Git.
2. تأكد أن مدينتي موجودة ضمن الـ 263 مدينة في `app/js/prayer.js` (وإذا لم تكن موجودة أضفها بإحداثياتها ومنطقتها الزمنية وطريقة الحساب المناسبة).
3. شغّل الأمر: `python tools/deploy.py --glasshouse http://<TV_IP>:8080 --ssh-host <alias> --activate`.
4. تحقق من العمل الحي:
   - `http://<TV_IP>:8085/api/health` يرجع `"ok": true` و `audioBackend: "pulse-pcm"`.
   - `/api/mobile/version` و `/customize` و `/customize/assets/content-hero.webp` ترجع HTTP 200.

### المرحلة 3 — الضبط الأولي والاختبار العملي
1. ساعدني في ضبط المدينة واللغة وطريقة الحساب والسمة ولوحة القراءة الليلية الهادئة.
2. اختبر معي: (أ) دقة مواقيت الصلاة وتعديل التاريخ الهجري، (ب) صوت الأذان واختيار المؤذن (`pulse-pcm`)، (ج) المصحف والتلاوة ووضع الحفظ وتبويبات التفسير والترجمة، (د) وضع القراءة بملء الشاشة ومكتبة الـ 10 كتب (851 بطاقة)، (هـ) التعتيم الليلي وإطفاء الشاشة مع استمرار الصوت.
3. وجّهني لمسح رمز QR لربط الموبايل (`http://<TV_IP>:8085/customize`)، وإذا طلبت بناء APK محلياً أنشئ `.keystore.env` خاصاً بي وشغّل `python tools/build_android_apk.py` ثم أعد النشر ليصبح التحديث عبر الشبكة المحلية OTA جاهزاً.

### المرحلة 4 — قائمة الخيارات والتحسينات الإضافية (اعرضها عليّ دائماً بعد التثبيت!)
بعد التأكد من عمل النظام، اعرض عليّ قائمة مرقّمة مختصرة بالتحسينات التي يمكنك تنفيذها لي فوراً حسب رغبتي:

1. **تعديل أزرار ريموت التلفاز الحقيقية (Glasshouse + Islamic TV Companion)**
   - وضّح لي بدقة أن النظامين يكملان بعضهما:
     - **من خلال Glasshouse (`http://<TV_IP>:8080` ← Remote Keys / `/var/lib/tvweb/remotekeys.json`)**: إعادة برمجة أزرار التطبيقات المطبوعة على الريموت (`Netflix`، `Prime Video`، `Disney+`، `Shahid` وغيرها) لوظائف نافعة — مثلاً:
       - `Netflix` ← فتح يوتيوب كوبالت بدون إعلانات (`youtube.leanback.v4`)
       - `Prime Video` ← فتح قنوات الدش مباشرة (`com.webos.app.livetv`)
       - `Disney+` ← خفض إضاءة الشاشة (`action:brightnessDown`)
       - `Shahid` ← رفع إضاءة الشاشة (`action:brightnessUp`)
       - وتفريغ زري `apps` و `alexa` في Glasshouse (`""`) حتى لا يفتحا متجر LG أو أليكسا ويستلمهما برنامجنا مباشرة.
     - **من خلال برنامجنا (`server/companion.js` ← `watchRemoteKeys`)**:
       - زر **`Apps` (`KEY_APPS`)**: يبدّل دورة الطاقة الثلاثية الحقيقية (`عادي ← تعتيم ليلي ← إطفاء الشاشة مع استمرار الصوت`).
       - زر **`Alexa` (`KEY_ALEXAVOICE`)**: يعيدك فوراً للواجهة الإسلامية من أي تطبيق آخر (يوتيوب أو الدش أو HDMI)، وإذا كنت داخل الواجهة ينقلك سريعاً للقسم التالي.
   - اسألني أي أزرار أريد تعديلها ونفّذها لي سواء في Glasshouse أو بتخصيص سلوك `companion.js`.

2. **يوتيوب بدون إعلانات وحجب الإعلانات والتتبع (Homebrew + Glasshouse)**
   - افحص إن كان `youtube.leanback.v4` هو إصدار **YouTube Cobalt AdFree** (`RF1705/youtube-webos-cobalt-adfree` — النسخة الأصلية بـ Cobalt التي تدعم التحكم في سرعة التشغيل بالأزرار `1`/`3` والترجمة `0` وSponsorBlock والإعدادات بالزر الأخضر `GREEN`) بدلاً من النسخة القديمة `webosbrew/youtube-webos` التي لا تعمل فيها سرعة التشغيل؛ وساعدني في تثبيته أو ترقيته إن لم يكن مثبتاً.
   - اعرض عليّ تفعيل **حاجب الإعلانات المدمج في Glasshouse (Adblock)** وتعطيل خدمات التتبع والتليميتري الثقيلة في LG (`uploadd`, `rdxd`, `contentminer`, `nudge`, `remotelogger`, `servicelogger`) و ACR/LivePlus ليكون التلفاز أسرع وأهدأ وأقل استهلاكاً للطاقة.

3. **ربط قنوات الدش الفضائية (بدون إنترنت)**
   - اقرأ قائمة قنوات الدش الحقيقية من تلفازي (`/api/custom/tv-channels`) وساعدني في اختيار قنواتي المفضلة وربطها بالواجهة الإسلامية.

4. **تخصيص المحتوى والأذان والأسرة والأوفلاين**
   - إضافة أو إخفاء **الشيوخ (قنوات يوتيوب)** و**إذاعات القرآن** و**القراء** حسب ذوق بيتي (أو حظر أي قارئ/قناة لا أريدها).
   - اختيار **المؤذن المفضل** (الحرم المكي / المسجد النبوي / الأقصى / مصر...)، وضبط أذان الفجر ومدة الإقامة ودعاء ما بعد الأذان، و**مؤقت النوم (بالدقائق أو عند نهاية السورة)**، و**وضع كبار السن** أو **قفل الأطفال (PIN)** وجدول التعتيم الليلي والاستيقاظ للصلاة وتنزيل **المصحف والتفسير الميسّر للأوفلاين**.

5. **التشغيل عن بُعد (Wake-on-LAN) ومزامنة عدة تلفازات**
   - استخراج عنوان MAC للتلفاز ليتمكن تطبيق الموبايل من تشغيله حتى وهو مطفأ تماماً.
   - إذا كان لدي تلفاز ثانٍ، مساعدتي في ترويته وتثبيت النظام عليه وربط **مزامنة التلفازات** (السمات والإعدادات والمحتوى والختمة).

6. **تخصيص مفتوح وصيانة ورجوع آمن**
   - ذكّرني أن بإمكاني في أي وقت أن أطلب منك تعديل أي ميزة في الكود، أو تحديث النظام، أو تشغيل فحص التباين `tools/qa_contrast.py`، أو فحص `/api/health`، أو الرجوع الفوري لواجهة LG الأصلية بضغطة واحدة.
```

</div>
