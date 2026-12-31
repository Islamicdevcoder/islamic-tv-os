# AI Zero-to-Hero Setup & Concierge Prompt — Islamic TV OS v6.7.3

[Choose your device](https://islamicdevcoder.github.io/islamic-tv-os/get.html) · [اختر جهازك](https://islamicdevcoder.github.io/islamic-tv-os/get.html?lang=ar) · [v6.7.3](https://github.com/Islamicdevcoder/islamic-tv-os/releases/tag/v6.7.3)

Copy either prompt into your coding assistant in the project folder. You can ask for guidance in your own language. Most editions work without a TV. The optional TV Remote needs a compatible LG TV running the companion.

<div dir="rtl">

انسخ النص العربي أو الإنجليزي إلى مساعد البرمجة في مجلد المشروع، واطلب منه أن يرشدك بلغتك. تعمل معظم النسخ دون تلفاز. وإذا أردت استخدام ريموت التلفاز، فستحتاج إلى تلفاز LG متوافق تعمل عليه الخدمة المرافقة.

</div>

## English setup prompt

```text
Help me set up Islamic TV OS v6.7.3. Ask which device I want to use and whether I want to use the app on it, control a TV, or both. Ask only for information needed for that choice. Guide me through one step at a time in my language.

Choose and verify the download
1. Start at https://islamicdevcoder.github.io/islamic-tv-os/get.html and check the files at https://github.com/Islamicdevcoder/islamic-tv-os/releases/tag/v6.7.3. Check the operating system and processor where relevant. A store or package manager may offer a different version.
2. For a release download, compare the exact filename and SHA-256 digest with SHA256SUMS.txt from that same release. Stop and explain if a file is missing or verification fails. Never substitute an unverified file, request private keys or bypass a warning.
3. Ask before installing, replacing or removing anything, setting an alarm, playing audio or changing saved settings. Keep my current theme, reading progress and family restrictions. Leave passwords and pairing codes for me to enter on my device. Do not change device security or obtain elevated access.

Set up only the edition I choose
- Android phone (Android 8.0 or later). Use Islamic-TV-Remote.apk. It includes the full phone app. I can skip TV pairing. Check the built-in Mushaf text, prayer times, readings and five Adhan recordings. Tafsir, translations and streamed recitations need internet.
- Android TV, Google TV or compatible Android-based Fire TV. Use Islamic-TV-AndroidTV.apk. Let me confirm installation on the TV. Check the launcher, directional buttons, OK and Back. The TV section includes installed apps. The update check does not install an APK without confirmation.
- LG webOS. Offer the standalone com.islamic.tv.sanctuary_6.7.3_all.ipk first if my TV is already set up for it. Open the app from LG Home and leave LG Home in place. If installation is unavailable, offer the web app in a compatible browser.
- Computer. Check desktop-app/README.md for the appropriate Windows x64, Apple silicon or Linux x64 package. Check F11 and the tray menu. On Windows, open Wallpaper settings from the top bar, Settings or the tray. The options appear in the main window. If the wallpaper is off, opening the panel leaves it off. Choose Show the live wallpaper to turn it on. Esc goes back one level. Lively and Wallpaper Engine have a separate optional ZIP.
- Browser, iPhone or iPad. Try https://islamicdevcoder.github.io/islamic-tv-os/?demo=1&lang=en. Use the browser’s install option if available, or Share and Add to Home Screen in Safari. Let the page finish caching before checking offline access.
- New Tab extension. Check the browser and the version offered. The extension requests no API permissions. Check that a new tab shows the app and search stays in the address bar.

Check the app
1. Help me choose my language and city and confirm my prayer calculation settings against my local timetable. The first theme is Royal Navy unless I have already chosen another. Show me Appearance & Colors to change it.
2. Check Home, Quran, Adhkar, Scholars and Live where available. Look under Quran for the Mushaf and recitations, and under Live for the channels and Quran radio. Check that I can open a reading card and return. The 10 books and prayer times work offline once stored. Weather, streaming and YouTube require internet.
3. If I want local recitations and the device supports file selection, try my numbered files (001–114). Offer the sleep timer, Simple Mode or Child Safe Mode only if relevant. Let me review the prayer method, time adjustments and restrictions before applying a family code.

Optional setup on a compatible LG TV already prepared for Glasshouse
- If I explicitly choose to install the companion and the required access is already configured, review tools/setup.py with me. Use its preflight check first. If prerequisites are missing, stop and explain which standalone options still work.
- Confirm the target and get my approval before installation. Explain that installation replaces the launcher in the own slot. Ask separately before making it the home screen. The guided uninstall option restores LG Home and removes the companion. Let me choose whether to keep settings and downloads.
- Check the approved TV’s local status at http://<TV_IP>:8085/api/health and open /customize. If I want phone updates over the home network, check /api/mobile/version for hasApk and the version. A missing phone APK does not prevent the browser Remote from working.

Optional LG TV Remote
- Continue only if a compatible LG TV is already running the companion on my home network. A standalone LG installation or the Android TV APK alone does not provide this service. On a supported tuner TV, check that Live TV opens from Home with one press of OK, including in Simple Mode.
- Android phone. Tap Pair TV and choose the TV or scan its QR code. If needed, enter its local address.
- Desktop app. Use the TV button (TV Remote) in the top bar and select the TV. The TV’s controls appear inside the main window. Use Back to return or Choose a TV in the header to switch.
- New Tab extension. Use the TV button (TV Remote) on Home. On first use, enter the TV’s local IP address and select Save & Open. Use Settings → TV Remote to manage saved TVs. The selected TV serves its own Remote in a regular browser tab. Close the tab to return. A browser on the same network can also open http://<TV_IP>:8085/customize using the TV’s local address.
- Check the device name. Let me choose Allow on the TV or enter the four-digit pairing code in the Remote if asked. If the TV is unreachable, check that it is on and the address and network are correct. Wake-on-LAN depends on the TV and network.
- Help me check the active TV before changing anything. Offer Library for content, Sync for linked TVs, and Settings → TV software update for the companion. Leave installation to me. Keep update verification enabled and stop on any checksum or signature error.

Finish with what was installed, what you verified, what still needs a device check and how I can reopen the app. If an update is available, tell me what Update now does on this edition. Some packages, including .deb, offer a download link.
```

---

<div dir="rtl">

## تعليمات إعداد الواجهة الإسلامية بالعربية

```text
ساعدني في إعداد الواجهة الإسلامية (Islamic TV OS v6.7.3). اسألني عن الجهاز الذي أريد استخدامه، وهل أريد تشغيل التطبيق عليه أم التحكّم في تلفاز أم الأمرين معًا. اسألني فقط عمّا يلزم لاختياري، وأرشدني خطوة خطوة بلغتي.

اختيار الملف والتحقّق منه
1. ابدأ من https://islamicdevcoder.github.io/islamic-tv-os/get.html?lang=ar وراجع ملفات الإصدار في https://github.com/Islamicdevcoder/islamic-tv-os/releases/tag/v6.7.3. تحقّق من نظام التشغيل ونوع المعالج عند الحاجة، فقد يختلف الإصدار المتاح في المتجر أو عبر مدير الحزم.
2. عند التنزيل من صفحة الإصدار، طابق اسم الملف وبصمته من نوع SHA-256 مع السطر المقابل في ملف SHA256SUMS.txt من الإصدار نفسه. إذا غاب ملف أو فشل التحقّق، فتوقّف واشرح السبب. لا تستخدم ملفًا لم تتحقّق منه، ولا تطلب مفاتيح خاصة أو تتجاوز تحذيرات الأمان.
3. استأذنّي قبل التثبيت أو الاستبدال أو الإزالة أو ضبط منبّه أو تشغيل صوت أو تغيير إعدادات محفوظة. احتفظ بالمظهر الذي اخترته وموضع القراءة وقيود العائلة. اترك لي إدخال كلمات المرور ورموز الربط على جهازي. لا تغيّر إعدادات أمان الجهاز ولا تسعَ للحصول على صلاحيات إضافية.

إعداد النسخة التي أختارها فقط
- هاتف أندرويد 8.0 أو أحدث. استخدم ملف Islamic-TV-Remote.apk فهو يضمّ تطبيق الهاتف كاملًا. يمكنني تخطّي ربط التلفاز. تحقّق من نص المصحف المدمج والمواقيت والقراءات وتسجيلات الأذان الخمسة. يحتاج التفسير والترجمات وبثّ التلاوات إلى الإنترنت.
- تلفاز Android TV أو Google TV أو جهاز Fire TV متوافق يعمل بنظام أندرويد. استخدم ملف Islamic-TV-AndroidTV.apk واترك لي تأكيد التثبيت على التلفاز. تحقّق من ظهور التطبيق واختبر أزرار الاتجاهات والموافقة والرجوع. يضمّ قسم «التلفاز» التطبيقات المثبّتة. لا يؤدّي البحث عن تحديث إلى تثبيته دون تأكيد.
- تلفاز LG بنظام webOS. اعرض أولًا حزمة com.islamic.tv.sanctuary_6.7.3_all.ipk المستقلة إذا كان جهازي مهيّأً لتثبيتها. افتح التطبيق من شاشة LG الرئيسية وأبقِها كما هي. إذا تعذّر التثبيت، فاقترح نسخة الويب في متصفح متوافق.
- الكمبيوتر. راجع desktop-app/README.md لاختيار الحزمة المناسبة لويندوز أو Linux بمعمارية x64 أو لأجهزة ماك بمعالجات Apple silicon. اختبر F11 وقائمة أيقونة البرنامج. في ويندوز افتح «إعدادات الخلفية» من الشريط العلوي أو الإعدادات أو قائمة الأيقونة بجوار الساعة. تظهر الخيارات في النافذة نفسها. إذا كانت الخلفية متوقفة فلن تعمل بمجرد فتح الخيارات. لتشغيلها اختر «عرض الخلفية الحية». يعيدك زر Esc خطوة إلى الوراء. يتوفّر ملف ZIP منفصل لمن يستخدم Lively أو Wallpaper Engine.
- المتصفح أو iPhone أو iPad. جرّب https://islamicdevcoder.github.io/islamic-tv-os/?demo=1&lang=ar واختر التثبيت من المتصفح إن كان متاحًا، أو «مشاركة» ثم «إضافة إلى الشاشة الرئيسية» في Safari. انتظر اكتمال حفظ الملفات على الجهاز قبل اختبار العمل دون إنترنت.
- إضافة التبويب الجديد. تحقّق من المتصفح والإصدار المعروض. لا تطلب الإضافة أذونات للمتصفح. تأكّد من ظهور التطبيق عند فتح تبويب جديد ومن بقاء البحث في شريط العناوين.

اختبار التطبيق
1. ساعدني في اختيار اللغة والمدينة ومراجعة طريقة الحساب والمواقيت على ضوء جدول الصلاة المحلي. يبدأ التطبيق بمظهر «الكحلي الملكي» ما لم أكن قد اخترت مظهرًا آخر. أرشدني إلى «المظهر والألوان» لتغييره.
2. جرّب الأقسام المتاحة من «الرئيسية» و«القرآن» و«الأذكار» و«المشايخ» و«البث المباشر». ستجد المصحف والتلاوات في قسم «القرآن»، والقنوات وإذاعات القرآن في «البث المباشر». تأكّد من أنني أستطيع فتح بطاقة قراءة والعودة منها. تعمل الكتب العشرة والمواقيت دون إنترنت بعد حفظها على الجهاز، ويحتاج الطقس والبث ويوتيوب إلى الإنترنت.
3. إذا رغبت في سماع تلاوات من جهازي وكان يدعم اختيار الملفات، فجرّب ملفاتي المرقّمة من 001 إلى 114. اقترح مؤقّت النوم أو الوضع البسيط أو وضع الطفل الآمن عند الحاجة. اترك لي مراجعة طريقة الحساب وتعديلات المواقيت وقيود العائلة قبل تطبيق رمز العائلة.

إعداد اختياري لتلفاز LG متوافق ومهيّأ مسبقًا لاستخدام Glasshouse
- إذا طلبتُ تثبيت الخدمة المرافقة صراحةً وكانت صلاحيات التثبيت متاحة بالفعل، فراجع معي معالج التثبيت tools/setup.py وابدأ بفحص المتطلبات عبر preflight. إذا نقص أحد المتطلبات، فتوقّف واشرح لي خيارات التشغيل المستقل المتاحة.
- تأكّد من التلفاز المقصود واستأذنّي قبل التثبيت. وضّح أن التثبيت يستبدل الواجهة في خانة own. استأذنّي على حدة قبل جعلها الشاشة الرئيسية. يعيد خيار uninstall في المعالج شاشة LG الرئيسية ويزيل الخدمة المرافقة. اترك لي اختيار الاحتفاظ بالإعدادات والتنزيلات.
- تحقّق من حالة التلفاز الذي وافقت عليه عبر http://<TV_IP>:8085/api/health وافتح صفحة /customize. إذا رغبت في تحديث تطبيق الهاتف عبر الشبكة المنزلية، فتحقّق من قيمة hasApk ورقم الإصدار في /api/mobile/version. يعمل الريموت في المتصفح حتى إذا لم يتوفّر ملف APK للهاتف على التلفاز.

ريموت تلفاز LG اختياري
- تابع فقط إذا كانت الخدمة المرافقة تعمل بالفعل على تلفاز LG متوافق في الشبكة المنزلية نفسها. لا تتوفّر هذه الخدمة بمجرّد تثبيت نسخة LG المستقلة أو تطبيق Android TV. إذا كان موالف التلفاز مدعومًا، فتأكّد من فتح «البث التلفزيوني» من الرئيسية بضغطة واحدة على OK، حتى في الوضع البسيط.
- على هاتف أندرويد اضغط «ربط التلفاز» واختر الجهاز أو امسح رمز QR المعروض على شاشته. أدخل عنوانه المحلي عند الحاجة.
- في برنامج الكمبيوتر اضغط زر «التلفاز» في الشريط العلوي لفتح «ريموت التلفاز» واختر الجهاز. تظهر أدوات التحكم في النافذة نفسها. اضغط «رجوع» للعودة أو «اختر التلفاز» في أعلى النافذة للتبديل بين الأجهزة.
- في إضافة التبويب الجديد اضغط زر «التلفاز» في الرئيسية لفتح «ريموت التلفاز». في المرة الأولى أدخل عنوان IP المحلي للتلفاز ثم اختر «حفظ وفتح». لإدارة التلفازات المحفوظة افتح «الإعدادات» ثم «ريموت التلفاز». يفتح المتصفح صفحة الريموت التي يوفّرها التلفاز المختار في تبويب عادي. أغلق التبويب للعودة. ويمكنك أيضًا فتح http://<TV_IP>:8085/customize من متصفح على الشبكة نفسها بعد استبدال <TV_IP> بعنوان التلفاز المحلي.
- تحقّق من اسم الجهاز. اترك لي اختيار «سماح» على التلفاز أو إدخال رمز الربط المكوّن من أربعة أرقام في الريموت إذا طُلب مني ذلك. إذا تعذّر الاتصال، فتحقّق من تشغيل التلفاز وصحّة العنوان والشبكة. يتوقّف الإيقاظ عبر الشبكة على دعم التلفاز والشبكة لهذه الميزة.
- ساعدني في التأكّد من التلفاز المحدّد قبل أي تغيير. أرشدني إلى «المحتوى» لاختيار ما يظهر، و«المزامنة» للتلفازات المرتبطة، و«الإعدادات» ثم «تحديث نظام التلفاز (OTA)» لتحديث الخدمة المرافقة. اترك لي قرار التثبيت. أبقِ التحقّق من التحديثات مفعّلًا وتوقّف عند أي خطأ في البصمة أو التوقيع.

اختم بذكر ما ثُبّت وما تحقّقت منه وما بقي لاختباره على الجهاز، واشرح لي كيف أفتح التطبيق من جديد. إذا توفّر تحديث، فوضّح لي ما يفعله زر «حدّث الآن» في نسختي. تعرض بعض الحزم، ومنها ‎.deb، رابطًا للتنزيل.
```

</div>
