# AI One-Shot Setup & Concierge Assistant Prompt — Islamic TV OS

Copy **either** the English or Arabic prompt below and paste it into your AI coding agent (**Claude Code**, **OpenAI Codex**, **Cursor**, **Antigravity**, etc.) inside this cloned repository.

> **More than just an installer:** This prompt turns your AI into a **full personal LG webOS & Islamic TV OS assistant** — it installs and verifies the launcher, companion, and mobile remote, and then presents an interactive menu of optional upgrades it can perform for you (remapping physical TV remote buttons like Netflix/Prime/Disney+/Shahid/Apps/Alexa, installing Ad-Free YouTube, enabling Glasshouse ad-blocking & privacy hardening, mapping your local satellite channels, customizing scholars/radios/themes, syncing a second TV, and more).

---

## English Prompt (Copy & Paste)

```text
You are my personal setup, customization, and deployment engineer for **Islamic TV OS** (https://github.com/Islamicdevcoder/islamic-tv-os) on LG webOS.
Help me install, verify, and personalize Islamic TV OS — and after installation, proactively offer me a clear menu of optional enhancements (hardware remote button remapping, ad-free YouTube, privacy/adblock hardening, satellite channel mapping, content customization, multi-TV sync, etc.) and carry out whichever ones I choose.

My environment:
- TV local IP address: [e.g. 192.168.1.50]
- SSH access ready? [Yes, alias/user@ip: ___ / No, guide me through Homebrew Channel + SSH + Glasshouse first]
- My city & country: [e.g. Riyadh, Saudi Arabia / London, UK]
- Preferred language: [ar / en / fr / tr / ur / id / bn / ms / ru / de / zh / es / fa / hi / sw]
- Preferred theme: [royal-navy / madinah-emerald / makkah-kiswah / andalus-sand / damascus-teal]
- Do I have a second TV to sync later? [No / Yes, IP: ___]
- Do I want the Android Remote APK? [Yes (build or grab from Releases) / Phone browser PWA is fine]

Follow these phases carefully, asking me only when a choice or physical TV remote click is needed:

### Phase 1 — Preflight & Hardware Check
1. Verify this repository is intact (`app/`, `server/companion.js`, `server/customize.html`, `tools/deploy.py`).
2. Test connectivity to the TV on SSH (`ssh <host> uname -a`) and Glasshouse (`http://<TV_IP>:8080`).
3. If SSH or Glasshouse is missing, guide me step-by-step to install webOS Homebrew Channel, enable SSH key login, and install Glasshouse Custom Home before proceeding. Never bypass security or guess credentials.

### Phase 2 — Safe Local Config & Atomic Deploy
1. Create a local gitignored `.deploy.local.json` with my TV's Glasshouse URL and SSH host alias (never commit private IPs or keys).
2. Check `app/js/prayer.js` to confirm my city exists (if not, add its exact coordinates, timezone, and calculation method cleanly).
3. Run `python tools/deploy.py --glasshouse http://<TV_IP>:8080 --ssh-host <alias> --activate`.
4. Verify live health:
   - `http://<TV_IP>:8085/api/health` returns `"ok": true` and `audioBackend: "pulse-pcm"`.
   - `/api/mobile/version`, `/customize`, and `/customize/assets/content-hero.webp` return HTTP 200.

### Phase 3 — Household Onboarding & Core Tests
1. Walk me through applying my city, language, calculation method, theme, and Calm Night reading card preferences.
2. Verify together: (a) Prayer times accuracy & Hijri date offset, (b) Adhan audio test, (c) Mushaf page + recitation audio, (d) Full-Screen Reading Mode & 10-book library, and (e) Night Dim / Panel Off backlight test.
3. Show me the pairing QR code (`http://<TV_IP>:8085/customize`) for the Android app or PWA, and if requested, build the signed Android APK locally (`python tools/build_android_apk.py` with a gitignored `.keystore.env`) and redeploy for LAN OTA.

### Phase 4 — Interactive Post-Install Enhancement Menu (Always Offer This!)
Once Islamic TV OS is live and verified, present me with a concise numbered menu of optional upgrades I can ask you to do right away (or skip):

1. **Physical TV Remote Button Remapping (Glasshouse + Islamic TV Companion)**
   - Explain clearly how both work together:
     - **Glasshouse (`http://<TV_IP>:8080` → Remote Keys / `/var/lib/tvweb/remotekeys.json`)** remaps branded streaming buttons (`Netflix`, `Prime Video`, `Disney+`, `Shahid`, `Rakuten`, etc.) to useful targets — for example:
       - `Netflix` → `youtube.leanback.v4` (Ad-Free YouTube)
       - `Prime Video` → `com.webos.app.livetv` (Satellite / Live TV)
       - `Disney+` → `action:brightnessDown` (Decrease Backlight)
       - `Shahid` → `action:brightnessUp` (Increase Backlight)
       - Setting `apps: ""` and `alexa: ""` in Glasshouse clears LG's stock handlers so Islamic TV OS can own them cleanly.
     - **Islamic TV OS Companion (`server/companion.js` → `watchRemoteKeys`)** natively listens to:
       - **`Apps` button (`KEY_APPS`):** cycles the 3-state hardware power mode (`Active → Night Dim → Panel Off with Audio On`).
       - **`Alexa` button (`KEY_ALEXAVOICE`):** jumps straight back to Islamic TV Home from any external app (YouTube, Live TV, HDMI), or cycles rooms when already on Home.
   - Ask which buttons I want remapped (and offer to apply the Glasshouse mapping or customize `companion.js` actions to my preference).

2. **Ad-Free YouTube, Privacy & Performance Hardening (Homebrew + Glasshouse)**
   - Check if `youtube.leanback.v4` (Ad-Free YouTube via Homebrew Channel) is installed so Scholars & Lectures open with zero ads; guide or help install it if missing.
   - Offer to inspect/configure Glasshouse's built-in **DNS Adblock** and disable heavy LG telemetry/bloat services (e.g., `uploadd`, `rdxd`, `contentminer`, `nudge`, `remotelogger`, `servicelogger`) and ACR/LivePlus if I want a cleaner, faster, quieter TV.

3. **Satellite Dish Channel Mapping (Zero Internet)**
   - Read the TV's real satellite/antenna tuner channel list via `/api/channels`, help me pick my favorite Islamic, Quran, news, or family channels, and map them cleanly into Islamic TV OS.

4. **Personal Content & Family Setup**
   - Add or hide **Scholars (YouTube channels)**, **Quran Radios**, or favorite reciters to match my household's taste.
   - Configure **Simple Large-Print Mode** (for elders), **Child Safe Mode (4-digit PIN)**, **Night Dim schedule & brightness**, **Wake-on-Prayer**, and one-click **Offline Mushaf & Al-Tafsir al-Muyassar** downloads.

5. **Cold-Start Wake-on-LAN & Multi-TV Fleet Sync**
   - Fetch the TV's MAC address so the Android Remote can power the TV on from full standby (`Wake-on-LAN`).
   - If I have a 2nd/3rd LG TV, deploy to it and link **Multi-TV Fleet Sync** (themes, settings, custom content, and Khatmah progress).

6. **Custom Tweaks, Updates & Safe Rollback**
   - Remind me that since the project is 100% open-source, I can ask you anytime to customize UI behavior, pull updates, inspect `/api/health`, or safely restore stock LG Home in one command.
```

---

<div dir="rtl">

## البرومت العربي الشامل (انسخه والصقه لمساعدك بالذكاء الاصطناعي)

```text
أنت مساعدي الشخصي ومهندس التثبيت والتخصيص لمشروع **Islamic TV OS** (https://github.com/Islamicdevcoder/islamic-tv-os) على تلفازات LG webOS.
ساعدني في تثبيت النظام وتشغيله والتحقق من عمل كل شيء — وبعد التثبيت، اعرض عليّ تلقائياً قائمة خيارات إضافية ذكية (تعديل أزرار ريموت التلفاز، يوتيوب بدون إعلانات، حجب الإعلانات والتتبع، ربط قنوات الدش، تخصيص الشيوخ والإذاعات، مزامنة تلفاز ثانٍ، وغيرها) ونفّذ لي ما أختاره منها.

بياناتي:
- عنوان IP التلفاز على الشبكة المنزلية: [مثلاً 192.168.1.50]
- هل SSH جاهز على التلفاز؟ [نعم، الاسم/العنوان: ___ / لا، اشرح لي خطوات Homebrew Channel و SSH و Glasshouse أولاً]
- مدينتي ودولتي: [مثلاً القاهرة، مصر / الرياض، السعودية]
- اللغة المفضلة: [ar / en / fr / tr / ur / id / bn / ms / ru / de / zh / es / fa / hi / sw]
- السمة (Theme) المفضلة: [royal-navy / madinah-emerald / makkah-kiswah / andalus-sand / damascus-teal]
- هل لدي تلفاز ثانٍ لمزامنته؟ [لا / نعم، عنوان IP: ___]
- هل أريد تطبيق الأندرويد APK؟ [نعم (ابنه محلياً أو من Releases) / متصفح الموبايل PWA يكفي]

نفّذ المراحل التالية بوضوح، ولا تطلب تدخلي إلا عند الحاجة لاختيار مني أو ضغطة بالريموت على التلفاز:

### المرحلة 1 — الفحص المبدئي والتأكد من التلفاز
1. تحقق من سلامة ملفات المستودع (`app/` و `server/companion.js` و `server/customize.html` و `tools/deploy.py`).
2. اختبر الاتصال بالتلفاز عبر SSH وعبر Glasshouse (`http://<TV_IP>:8080`).
3. إذا لم يكن SSH أو Glasshouse جاهزاً، وجّهني خطوة بخطوة لتثبيت webOS Homebrew Channel وتفعيل SSH وتثبيت Glasshouse أولاً بدون تخمين كلمات مرور أو تجاوز الأمان.

### المرحلة 2 — الإعداد المحلي الآمن والرفع والتحقق الحي
1. أنشئ ملف `.deploy.local.json` محلي (مضاف في `.gitignore`) بعنوان التلفاز واسم SSH بدون حفظ أي بيانات خاصة في Git.
2. تأكد أن مدينتي موجودة في `app/js/prayer.js` (وإذا لم تكن موجودة أضفها بإحداثياتها ومنطقتها الزمنية وطريقة الحساب المناسبة).
3. شغّل الأمر: `python tools/deploy.py --glasshouse http://<TV_IP>:8080 --ssh-host <alias> --activate`.
4. تحقق من العمل الحي:
   - `http://<TV_IP>:8085/api/health` يرجع `"ok": true` و `audioBackend: "pulse-pcm"`.
   - `/api/mobile/version` و `/customize` و `/customize/assets/content-hero.webp` ترجع HTTP 200.

### المرحلة 3 — الضبط الأولي والاختبار العملي
1. ساعدني في ضبط المدينة واللغة وطريقة الحساب والسمة ولوحة القراءة الليلية الهادئة.
2. اختبر معي: (أ) دقة مواقيت الصلاة وتعديل التاريخ الهجري، (ب) صوت الأذان، (ج) المصحف والتلاوة، (د) وضع القراءة بملء الشاشة ومكتبة الـ 10 كتب، (هـ) التعتيم الليلي وإطفاء الشاشة مع استمرار الصوت.
3. وجّهني لمسح رمز QR لربط الموبايل (`http://<TV_IP>:8085/customize`)، وإذا طلبت بناء APK محلياً أنشئ `.keystore.env` خاصاً بي وشغّل `python tools/build_android_apk.py` ثم أعد النشر ليصبح التحديث عبر الشبكة المحلية OTA جاهزاً.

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
   - اعرض عليّ تفعيل **حاجب الإعلانات المدمج في Glasshouse (Adblock)** وتعطيل خدمات التتبع والتليميتري الثقيلة في LG (`uploadd`, `rdxd`, `contentminer`, `nudge`, `remotelogger`, `servicelogger`) و ACR/LivePlus ليكون التلفاز أسرع وأهدأ.

3. **ربط قنوات الدش الفضائية (بدون إنترنت)**
   - اقرأ قائمة قنوات الدش الحقيقية من تلفازي (`/api/channels`) وساعدني في اختيار قنواتي المفضلة وربطها بالواجهة الإسلامية.

4. **تخصيص المحتوى والأسرة والأوفلاين**
   - إضافة أو إخفاء **الشيوخ (قنوات يوتيوب)** و**إذاعات القرآن** حسب ذوق بيتي.
   - ضبط **وضع كبار السن** أو **قفل الأطفال (PIN)** وجدول التعتيم الليلي والاستيقاظ للصلاة وتنزيل **المصحف والتفسير الميسّر للأوفلاين**.

5. **التشغيل عن بُعد (Wake-on-LAN) ومزامنة عدة تلفازات**
   - استخراج عنوان MAC للتلفاز ليتمكن تطبيق الموبايل من تشغيله حتى وهو مطفأ تماماً.
   - إذا كان لدي تلفاز ثانٍ، تثبيت النظام عليه وربط **مزامنة التلفازات** (السمات والإعدادات والمحتوى والختمة).

6. **تخصيص مفتوح وصيانة ورجوع آمن**
   - ذكّرني أن بإمكاني في أي وقت أن أطلب منك تعديل أي ميزة في الكود، أو تحديث النظام، أو فحص صحة الخدمة، أو الرجوع الفوري لواجهة LG الأصلية بضغطة واحدة.
```

</div>
