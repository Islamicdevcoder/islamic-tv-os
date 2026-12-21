# AI Zero-to-Hero Setup & Concierge Prompt — Islamic TV OS v6.3.2

Copy **either** the English or Arabic prompt below and paste it into your AI coding agent (**Claude Code**, **OpenAI Codex**, **Cursor**, **Antigravity**, etc.) inside this cloned repository.

> Start with [Choose your device](https://islamicdevcoder.github.io/islamic-tv-os/get.html) · [اختر جهازك](https://islamicdevcoder.github.io/islamic-tv-os/get.html?lang=ar). For LG webOS, try the standalone `.ipk` first. The optional rooted Glasshouse setup adds hardware controls, USB playback, system-wide Adhan and phone pairing. Android TV, desktop and browser installations run independently.

---

## English Prompt (Copy & Paste)

```text
You are my setup and deployment assistant for **Islamic TV OS v6.3.2** (https://github.com/Islamicdevcoder/islamic-tv-os).
Identify my platform first. Set up and test the edition I choose, then offer only options supported by that edition.

My environment (ask only for details needed by the edition I choose):
- TV brand, model and operating system version: [unknown — help me check]
- TV local IP address: [<TV_IP> / unknown]
- Already rooted with Homebrew Channel + SSH + Glasshouse? [Yes / No / Not sure]
- My city & country: [e.g. Riyadh, Saudi Arabia / Cairo, Egypt / London, UK]
- Preferred language: [ar / en / fr / tr / ur / id / bn / ms / ru / de / zh / es / fa / hi / sw]
- Preferred theme: [royal-navy / madinah-emerald / makkah-kiswah / andalus-sand / damascus-teal]
- Do I have a second TV to sync later? [No / Yes, IP: ___]
- For phone / LG TV control, do I want the unified Android phone app & TV Remote v6.3.2 (`Islamic-TV-Remote.apk`)? [Yes (build or grab from Releases) / Phone browser PWA is fine]

Follow these phases carefully, asking me only when a decision or physical TV remote click is required. Never guess credentials or bypass security silently.

### Phase 0 — Choose the edition and verify the download
Start with https://islamicdevcoder.github.io/islamic-tv-os/get.html and ask which device I want to use. If the picker is unavailable, use https://github.com/Islamicdevcoder/islamic-tv-os/releases. Match downloads to the requested release and check their SHA-256 against its SHA256SUMS.txt. Tell me if the release or an asset is unavailable.

1. LG webOS — Offer the standalone `com.islamic.tv.sanctuary_6.3.2_all.ipk` first. Use Developer Mode or an existing webOS Homebrew Channel. Explain how to keep the developer session active if needed. Open the app from LG Home, test the D-pad and Back, then check offline reading, Scholars Hub, Content Studio and prayer times. Leave LG Home in place.
2. Android TV, Google TV or Android-based Fire TV — Install `Islamic-TV-AndroidTV.apk` without root. Check the launcher banner, D-pad, offline reading, prayer times and the OTA check. Let me confirm any APK installation.
3. Browser or desktop — Offer https://islamicdevcoder.github.io/islamic-tv-os/?demo=1&lang=en, an installed PWA, a desktop package or the New Tab extension. Use the picker for the live Chrome Web Store, Microsoft Edge Add-ons and macOS Homebrew tap links.

### Checks for the chosen edition
- Confirm that the library opens. The source index is `app/assets/library/manifest.json`. In MV3 extensions, look for `assets/library/catalog.json` because Chrome and Edge reject nested manifests. Keep the extension’s root `manifest.json` intact.
- Where available, test Local Quran Audio (`app/js/local-quran.js`) with a folder of MP3, M4A or OGG files on desktop, PWA or Android TV. Verify automatic surah matching (`001`–`114`), Hifz repeat and the sleep timer. On rooted LG, use the paired remote to check `GET /api/usb-quran` with my USB drive and play a listed track.
- Check Full Ramadan Mode (`app/js/ramadan-mode.js`), including the gradual Suhoor alarm, automatic Maghrib Iftar dua, one-tap Tarawih juz in the Mushaf and 30-day Khatmah pace. Ask before enabling an alarm. Check Qibla in degrees on the Masjid Board and paired remote, plus reduced motion in Simple Mode (`app/css/v53-features.css`).
- If diagnosing updates, check the one-tag CI release in `.github/workflows/release-desktop.yml`. If the LG companion has a trusted Ed25519 public key, require a valid `update-manifest.json.sig` for `update-manifest.json`. Stop if the signature is missing or invalid. Without a configured key, explain that the companion relies on SHA-256 checksums alone. Never request a private key or trigger a release.

Stop after these checks for standalone editions. Continue only if I choose the optional rooted LG companion. Explain the risks and check compatibility first. If the TV lacks root access, keep the standalone installation unless I explicitly decide to proceed with root. If needed, help me find the firmware version under Settings → General → System → TV Information. On a compatible rooted TV, verify Homebrew Channel, SSH and Glasshouse on port 8080 before deployment.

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
Repeat the applicable edition checks above on the deployed launcher and paired phone.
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
   - For each additional compatible LG TV, confirm the edition and ask before linking **Multi-TV Fleet Sync** (themes, settings, custom content, and Khatmah progress).

6. **Custom Code Tweaks, Maintenance & Safe Rollback**
   - Remind me that because Islamic TV OS is 100% open-source, I can ask you anytime to customize UI behavior, pull updates, run `tools/qa_contrast.py`, inspect `/api/health`, or safely restore stock LG Home in one command.
```

---

<div dir="rtl">

## البرومت العربي الشامل — من الصفر للنهاية (انسخه والصقه لمساعدك بالذكاء الاصطناعي)

```text
أنت مساعدي الشخصي الشامل لتجهيز وتثبيت وتخصيص مشروع **Islamic TV OS v6.3.2** (https://github.com/Islamicdevcoder/islamic-tv-os) من البداية للنهاية.
حدّد نوع جهازي أولًا، ثم ثبّت النسخة التي أختارها واختبرها معي. اعرض بعد ذلك الخيارات التي تدعمها نسختي فقط.

بياناتي (اسألني فقط عمّا تحتاجه للنسخة التي أختارها):
- نوع التلفاز وموديله وإصدار نظام التشغيل: [لا أعرف — اشرح لي كيف أستخرجه]
- عنوان IP التلفاز على الشبكة المنزلية: [<TV_IP> / لا أعرف]
- هل التلفاز مروت بالفعل وعليه Homebrew Channel و SSH و Glasshouse؟ [نعم / لا / غير متأكد]
- مدينتي ودولتي: [مثلاً القاهرة، مصر / الرياض، السعودية]
- اللغة المفضلة: [ar / en / fr / tr / ur / id / bn / ms / ru / de / zh / es / fa / hi / sw]
- السمة (Theme) المفضلة: [royal-navy / madinah-emerald / makkah-kiswah / andalus-sand / damascus-teal]
- هل لدي تلفاز ثانٍ لمزامنته؟ [لا / نعم، عنوان IP: ___]
- هل أريد تطبيق الهاتف الموحّد والتحكم بتلفاز LG ‏(v6.3.2، `Islamic-TV-Remote.apk`)؟ [نعم (ابنه محلياً أو من Releases) / متصفح الموبايل PWA يكفي]

نفّذ المراحل التالية بوضوح وبساطة، ولا تطلب تدخلي إلا عند الحاجة لقرار مني أو ضغطة بالريموت على التلفاز، ولا تخمّن أي كلمات مرور:

### المرحلة 0 — اختيار النسخة والتحقق من التنزيل
ابدأ من https://islamicdevcoder.github.io/islamic-tv-os/get.html?lang=ar واسألني عن الجهاز الذي أريد استخدامه. إذا لم تتوفر صفحة اختيار الجهاز، استخدم https://github.com/Islamicdevcoder/islamic-tv-os/releases وتحقق من مطابقة بصمة SHA-256 لكل تنزيل مع ملف SHA256SUMS.txt للإصدار المطلوب. أخبرني إذا لم يتوفر الإصدار أو أحد ملفاته.

1. تلفاز LG بنظام webOS — اعرض أولًا حزمة `com.islamic.tv.sanctuary_6.3.2_all.ipk` المستقلة بلا روت. استخدم وضع المطوّر (Developer Mode) أو webOS Homebrew Channel إن كان مثبّتًا. اشرح لي كيفية تمديد جلسة المطوّر عند الحاجة. افتح التطبيق من شاشة LG الرئيسية وجرّب أزرار الاتجاهات والرجوع والقراءة ومركز المشايخ واستوديو المحتوى ومواقيت الصلاة دون إنترنت. أبقِ شاشة LG الرئيسية كما هي.
2. Android TV أو Google TV أو Fire TV بنظام أندرويد — ثبّت `Islamic-TV-AndroidTV.apk` دون روت. اختبر ظهور التطبيق في القائمة وأزرار الاتجاهات والقراءة ومواقيت الصلاة دون إنترنت وفحص تحديثات OTA. اترك لي تأكيد تثبيت أي حزمة APK.
3. المتصفح أو الحاسوب — اعرض عليّ https://islamicdevcoder.github.io/islamic-tv-os/?demo=1&lang=ar أو تطبيق الويب PWA أو تطبيق الحاسوب أو إضافة علامة التبويب الجديدة. استخدم صفحة اختيار الجهاز للوصول إلى Chrome Web Store وMicrosoft Edge Add-ons ومستودع Homebrew لنظام macOS.

### اختبارات النسخة المختارة
- تحقق من فتح المكتبة. فهرسها الأصلي هو `app/assets/library/manifest.json`. في إضافات MV3 ابحث عن `assets/library/catalog.json` لأن Chrome وEdge يرفضان ملفات التعريف المتداخلة. اترك ملف `manifest.json` في جذر الإضافة كما هو.
- إن كانت الميزة متاحة، جرّب تلاوات القرآن المحلية (`app/js/local-quran.js`) من مجلد ملفات MP3 أو M4A أو OGG على الحاسوب أو في PWA أو على Android TV. تحقّق من مطابقة أرقام الملفات `001`–`114` بالسور تلقائيًا والتكرار للحفظ ومؤقّت النوم. على تلفاز LG المروّت استخدم الريموت المقترن للتحقق من قائمة `GET /api/usb-quran` بعد توصيل ذاكرة USB وجرّب تشغيل ملف منها.
- اختبر وضع رمضان الكامل (`app/js/ramadan-mode.js`) بما فيه منبّه السحور التدريجي وبطاقة دعاء الإفطار التي تظهر تلقائيًا عند المغرب وفتح جزء التراويح في المصحف بلمسة ومتابعة الورد اليومي لختم القرآن في 30 يومًا. استأذنّي قبل تفعيل المنبّه. تحقّق من زاوية القبلة بالدرجات على لوحة المسجد والريموت المقترن ومن تقليل الحركة في الوضع المبسّط (`app/css/v53-features.css`).
- عند تشخيص مشكلة في التحديث، راجع مسار الإصدار الآلي CI الذي يبدأ بوسم واحد في `.github/workflows/release-desktop.yml`. إذا كانت خدمة LG المرافقة تستخدم مفتاح Ed25519 عامًا موثوقًا، فتحقّق من توقيع `update-manifest.json` باستخدام `update-manifest.json.sig`. توقّف إن كان التوقيع مفقودًا أو غير صالح. إذا لم يُضبط مفتاح، فأوضح لي أن التحقّق يقتصر على البصمات. لا تطلب مفتاحًا خاصًا ولا تنشر إصدارًا.

توقّف هنا للنسخ المستقلة. لا تكمل إلا إذا اخترت الخدمة المرافقة الاختيارية لتلفاز LG المروّت. اشرح المخاطر وتحقّق من التوافق أولًا. إذا لم يكن التلفاز مروّتًا، فأبقِ النسخة المستقلة ما لم أطلب الروت صراحةً. عند الحاجة ساعدني في معرفة إصدار البرنامج الثابت من الإعدادات ← عام ← النظام ← معلومات التلفاز. على التلفاز المروّت المتوافق تأكد من جاهزية Homebrew Channel وSSH وGlasshouse على المنفذ 8080 قبل النشر.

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
كرّر اختبارات النسخة المناسبة أعلاه على الواجهة المثبّتة والهاتف المقترن.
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
   - لكل تلفاز LG إضافي متوافق، تأكد من النسخة المطلوبة واستأذنّي قبل تفعيل **مزامنة التلفازات** (السمات والإعدادات والمحتوى والختمة).

6. **تخصيص مفتوح وصيانة ورجوع آمن**
   - ذكّرني أن بإمكاني في أي وقت أن أطلب منك تعديل أي ميزة في الكود، أو تحديث النظام، أو تشغيل فحص التباين `tools/qa_contrast.py`، أو فحص `/api/health`، أو الرجوع الفوري لواجهة LG الأصلية بضغطة واحدة.
```

</div>
