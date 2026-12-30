# Islamic TV OS · New Tab store copy

**Live** · [Chrome Web Store](https://chromewebstore.google.com/detail/fckijnloohonggkipfeedfcclibfapma) · [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/meellfgjfakonbkdioggenanbgbdkonc)

**Submitted** · [Firefox AMO](https://addons.mozilla.org/en-US/firefox/addon/islamic-tv-os/)

## Arabic localization

- **Chrome Web Store** — Localize the package name and description with `__MSG_…__` keys, `default_locale: "en"` and matching `_locales/en/messages.json` and `_locales/ar/messages.json` files. Upload the localized ZIP, select Arabic in the listing editor and add the Arabic details and screenshots.
- **Edge Add-ons** — Upload the localized Chromium ZIP. In Partner Center, complete the Arabic store listing under the listing languages, including description, keywords and screenshots.
- **Firefox AMO** — In Developer Hub, edit the listing, select Arabic in the locale picker and translate the name, summary and description. Save the translation and check the Arabic listing preview.

Use the recommended names below wherever the store permits. If a name comes from the manifest, coordinate the package change before submission. Check right-to-left layout and search terms in each store. The app’s language switch controls only the app interface.

## English

**Recommended name**

Islamic TV OS — Prayer Times & Quran New Tab

**Short description** (114/132)  
Open a new tab to see local prayer times, read a daily reminder or turn the pages of the Quran. No account needed.

**Detailed description**

Islamic TV OS replaces your New Tab page with a prayer clock and a daily reading. See how long you have until the next prayer, check the Hijri date and return to a passage you saved.

Choose your city and calculation method. Prayer times, Adhkar and the built-in reading cards work offline. Open a card in full-screen Reading Mode, pause the rotation or mark a favorite. Choose one of five Appearance & Colors themes (starting in Royal Navy), use any of 15 languages or switch to the Arabic right-to-left layout.

Browse the same five sections across devices — Home, Quran (Mushaf and recitations), Adhkar, Scholars and Live (channels and Quran radio). Open the two-page Mushaf to follow a recitation, repeat a verse or read an explanation. Online pages, audio and live streams need a connection. Lists of scholars, live channels and radio stations are open and customizable in Settings.

No account, analytics or tracking. The extension requests zero browser permissions.

**Category**  
Chrome — Lifestyle / Well-being · Edge — Productivity · Firefox — Tabs

**Search tags**  
prayer times, Quran, new tab, Mushaf, Hijri calendar, adhkar, Islam

**Permissions justification**  
`"permissions": []`. Zero extension permissions and no host permissions. The manifest uses `chrome_url_overrides.newtab` to open a bundled page. Its own local storage saves preferences and reading progress.

**Single purpose for reviewers**  
Replace the New Tab page with an Islamic dashboard for checking prayer times and reading daily reminders. All controls belong to that page.

**Privacy disclosures**  
The developer collects no user data and uses no analytics, telemetry, accounts or tracking. Prayer times are calculated locally. Opening online Quran pages or playing audio requests the chosen content directly from its provider. Opening the Scholars room can fetch optional or updated scholar playlist catalogs on demand from `islamicdevcoder.github.io`, and the project's list of the latest videos from `raw.githubusercontent.com` (never at startup or on New Tab open). Weather is off by default and requires an opt-in toggle before sending coordinates to Open-Meteo. Network providers receive normal connection details. Search stays in the browser’s address bar.

## العربية

**الاسم المقترح**

الواجهة الإسلامية — مواقيت الصلاة والمصحف

**الوصف المختصر** (108/132)  
افتح علامة تبويب جديدة لتعرف مواقيت الصلاة في مدينتك، وتقرأ تذكرة يومية أو تتصفح المصحف دون الحاجة إلى حساب.

**الوصف التفصيلي**

تحل الواجهة الإسلامية محل صفحة علامة التبويب الجديدة. تعرف على الوقت المتبقي للصلاة القادمة، وراجع التاريخ الهجري، واقرأ تذكرة اليوم أو ارجع إلى ما حفظته في المفضلة.

اختر مدينتك وطريقة الحساب. تعمل مواقيت الصلاة والأذكار وبطاقات القراءة المدمجة دون اتصال بالإنترنت. افتح البطاقة في وضع القراءة بملء الشاشة، وأوقف التقليب التلقائي متى شئت. اختر من خمسة خيارات للمظهر والألوان (تبدأ بالكحلي الملكي) ومن خمس عشرة لغة، واستمتع بواجهة عربية من اليمين إلى اليسار.

تنقّل بين الأقسام الموحدة: الرئيسية، القرآن (المصحف والتلاوات)، الأذكار، المشايخ، والبث المباشر (القنوات وإذاعات القرآن). تصفح المصحف في صفحتين متقابلتين، وتابع التلاوة أو كرر آية أو اقرأ تفسيرها. تحتاج صفحات المصحف عبر الإنترنت والتلاوات والبث المباشر إلى اتصال بالشبكة. قوائم المشايخ والقنوات والإذاعات مفتوحة وقابلة للتخصيص من الإعدادات.

لا حاجة إلى حساب، ولا توجد تحليلات أو أدوات تتبع. الإضافة لا تطلب أي أذونات من المتصفح.

**الفئة**  
كروم — نمط الحياة والرفاهية · إيدج — الإنتاجية · فايرفوكس — علامات التبويب

**كلمات البحث**  
مواقيت الصلاة، القرآن الكريم، علامة تبويب جديدة، المصحف، التاريخ الهجري، الأذكار، الإسلام

**مبرر الأذونات**  
قائمة الأذونات فارغة `"permissions": []` ولا توجد أذونات للوصول إلى المواقع. يفتح المتصفح صفحة مضمّنة عند إنشاء علامة تبويب جديدة، وتحفظ الصفحة التفضيلات وتقدم القراءة محليًا.

**الغرض الوحيد للإضافة**  
استبدال صفحة علامة التبويب الجديدة بواجهة إسلامية تعرض مواقيت الصلاة والتذكيرات اليومية، وتجمع أدوات القراءة داخل الصفحة نفسها.

**الإفصاح عن الخصوصية**  
لا يجمع المطور بيانات المستخدمين، ولا توجد حسابات أو تحليلات أو أدوات تتبع أو قياس عن بُعد. تُحسب مواقيت الصلاة محليًا. عند فتح صفحات المصحف عبر الإنترنت أو تشغيل التلاوات، يُطلب المحتوى مباشرة من مزوده. وعند فتح قسم المشايخ، قد يُطلب تحديث فهارس سلاسل المشايخ الاختيارية عند الطلب من `islamicdevcoder.github.io`، وقائمة آخر الفيديوهات الخاصة بالمشروع من `raw.githubusercontent.com` (ولا يُرسل أي طلب عند بدء التشغيل أو فتح علامة تبويب جديدة). الطقس معطّل افتراضيًا ويتطلب تفعيلًا صريحًا قبل إرسال الإحداثيات إلى Open-Meteo. يتلقى مزودو الخدمات بيانات الاتصال المعتادة. يبقى البحث في شريط عناوين المتصفح.

---

**Publisher notes** · Use the [privacy policy](PRIVACY_POLICY.md) as a public link. Enter tags only where the store provides a field. The [checklist](PUBLISHING_CHECKLIST.md) covers the release checks before pasting these fields.
