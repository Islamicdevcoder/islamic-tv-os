/* Islamic TV OS · Desktop app: the words of the live wallpaper's on/off switch, for the app's page and the in-app settings panel. */
(function () {
  'use strict';
  // [switch, where it appears, Lively can be closed, Lively shows it now, battery saver, could not be shown]
  var LIVE = {
    ar: ['عرض الخلفية الحية', 'خلف أيقونات سطح المكتب', 'التطبيق يعرض الخلفية بنفسه الآن، ويمكنك إغلاق Lively.', 'يعرضها Lively الآن. فعّل هذا ليعرضها التطبيق بنفسه.', 'متوقفة مؤقتًا لأن وضع توفير الطاقة يعمل.', 'تعذّر عرض الخلفية. أوقفها ثم شغّلها مرة أخرى.'],
    en: ['Show the live wallpaper', 'Behind the desktop icons', 'The app now shows the wallpaper itself. You can close Lively.', 'Lively shows it now. Turn this on to let the app show it itself.', 'Paused while battery saver is on.', 'The wallpaper could not be shown. Turn it off and on again.'],
    fr: ['Afficher le fond d’écran animé', 'Derrière les icônes du bureau', 'L’application affiche maintenant le fond elle-même. Vous pouvez fermer Lively.', 'Lively l’affiche actuellement. Activez ceci pour que l’application l’affiche elle-même.', 'En pause pendant l’économie d’énergie.', 'Impossible d’afficher le fond. Désactivez-le puis réactivez-le.'],
    tr: ['Canlı duvar kâğıdını göster', 'Masaüstü simgelerinin arkasında', 'Duvar kâğıdını artık uygulama gösteriyor. Lively’yi kapatabilirsiniz.', 'Şu anda Lively gösteriyor. Uygulamanın göstermesi için bunu açın.', 'Pil tasarrufu açıkken duraklatılır.', 'Duvar kâğıdı gösterilemedi. Kapatıp yeniden açın.'],
    ur: ['لائیو وال پیپر دکھائیں', 'ڈیسک ٹاپ آئیکنز کے پیچھے', 'اب ایپ خود وال پیپر دکھا رہی ہے۔ آپ Lively بند کر سکتے ہیں۔', 'ابھی Lively دکھا رہا ہے۔ ایپ سے دکھانے کے لیے اسے آن کریں۔', 'بیٹری سیور آن ہے، اس لیے رکا ہوا ہے۔', 'وال پیپر نہیں دکھایا جا سکا۔ بند کر کے دوبارہ آن کریں۔'],
    id: ['Tampilkan wallpaper hidup', 'Di belakang ikon desktop', 'Aplikasi kini menampilkan wallpaper sendiri. Anda bisa menutup Lively.', 'Lively sedang menampilkannya. Aktifkan ini agar aplikasi menampilkannya sendiri.', 'Dijeda selama penghemat baterai aktif.', 'Wallpaper tidak dapat ditampilkan. Matikan lalu nyalakan lagi.'],
    bn: ['লাইভ ওয়ালপেপার দেখান', 'ডেস্কটপ আইকনের পেছনে', 'এখন অ্যাপ নিজেই ওয়ালপেপার দেখাচ্ছে। Lively বন্ধ করতে পারেন।', 'এখন Lively দেখাচ্ছে। অ্যাপ দিয়ে দেখাতে এটি চালু করুন।', 'ব্যাটারি সেভার চালু থাকায় থেমে আছে।', 'ওয়ালপেপার দেখানো যায়নি। বন্ধ করে আবার চালু করুন।'],
    ms: ['Paparkan kertas dinding hidup', 'Di belakang ikon desktop', 'Aplikasi kini memaparkan kertas dinding sendiri. Anda boleh menutup Lively.', 'Lively sedang memaparkannya. Hidupkan ini supaya aplikasi memaparkannya sendiri.', 'Dijeda semasa penjimat bateri dihidupkan.', 'Kertas dinding tidak dapat dipaparkan. Matikan dan hidupkan semula.'],
    ru: ['Показывать живые обои', 'За значками рабочего стола', 'Теперь обои показывает само приложение. Lively можно закрыть.', 'Сейчас их показывает Lively. Включите, чтобы их показывало приложение.', 'Приостановлены в режиме экономии заряда.', 'Не удалось показать обои. Выключите и включите снова.'],
    de: ['Live-Hintergrund anzeigen', 'Hinter den Desktopsymbolen', 'Die App zeigt den Hintergrund jetzt selbst. Sie können Lively schließen.', 'Lively zeigt ihn gerade. Einschalten, damit die App ihn selbst zeigt.', 'Pausiert, solange der Stromsparmodus an ist.', 'Der Hintergrund konnte nicht angezeigt werden. Bitte aus- und wieder einschalten.'],
    zh: ['显示动态壁纸', '位于桌面图标后面', '现在由应用自己显示壁纸，您可以关闭 Lively。', '目前由 Lively 显示。开启后由应用自己显示。', '节电模式开启时暂停。', '无法显示壁纸。请关闭后重新开启。'],
    es: ['Mostrar el fondo animado', 'Detrás de los iconos del escritorio', 'La aplicación ya muestra el fondo por sí misma. Puedes cerrar Lively.', 'Ahora lo muestra Lively. Activa esto para que lo muestre la aplicación.', 'En pausa mientras el ahorro de batería está activo.', 'No se pudo mostrar el fondo. Desactívalo y vuelve a activarlo.'],
    fa: ['نمایش تصویر زمینهٔ زنده', 'پشت آیکون‌های دسکتاپ', 'اکنون خود برنامه تصویر زمینه را نشان می‌دهد. می‌توانید Lively را ببندید.', 'اکنون Lively آن را نشان می‌دهد. این را روشن کنید تا خود برنامه نشان دهد.', 'تا وقتی صرفه‌جویی باتری روشن است متوقف است.', 'نمایش تصویر زمینه ممکن نشد. خاموش و دوباره روشن کنید.'],
    hi: ['लाइव वॉलपेपर दिखाएँ', 'डेस्कटॉप आइकन के पीछे', 'अब ऐप खुद वॉलपेपर दिखा रहा है। आप Lively बंद कर सकते हैं।', 'अभी Lively दिखा रहा है। ऐप से दिखाने के लिए इसे चालू करें।', 'बैटरी सेवर चालू रहने तक रुका है।', 'वॉलपेपर नहीं दिखाया जा सका। बंद करके फिर चालू करें।'],
    sw: ['Onyesha mandhari hai', 'Nyuma ya ikoni za kompyuta', 'Programu sasa inaonyesha mandhari yenyewe. Unaweza kufunga Lively.', 'Lively inaionyesha sasa. Washa hii ili programu iionyeshe yenyewe.', 'Imesitishwa wakati kiokoa betri kimewashwa.', 'Mandhari haikuweza kuonyeshwa. Izime kisha uiwashe tena.']
  };
  // [Loading settings, read failed, Saving, Saved]
  var STATUS = {
    ar: ['جارٍ تحميل الإعدادات…', 'تعذّر تحميل الإعدادات.', 'جارٍ الحفظ…', 'تم الحفظ'],
    en: ['Loading settings…', 'Could not load settings.', 'Saving…', 'Saved'],
    fr: ['Chargement des réglages…', 'Impossible de charger les réglages.', 'Enregistrement…', 'Enregistré'],
    tr: ['Ayarlar yükleniyor…', 'Ayarlar yüklenemedi.', 'Kaydediliyor…', 'Kaydedildi'],
    ur: ['ترتیبات لوڈ ہو رہی ہیں…', 'ترتیبات لوڈ نہیں ہو سکیں۔', 'محفوظ ہو رہا ہے…', 'محفوظ ہو گیا'],
    id: ['Memuat pengaturan…', 'Tidak dapat memuat pengaturan.', 'Menyimpan…', 'Tersimpan'],
    bn: ['সেটিংস লোড হচ্ছে…', 'সেটিংস লোড করা যায়নি।', 'সংরক্ষণ করা হচ্ছে…', 'সংরক্ষিত হয়েছে'],
    ms: ['Memuatkan tetapan…', 'Tetapan tidak dapat dimuatkan.', 'Menyimpan…', 'Disimpan'],
    ru: ['Загрузка настроек…', 'Не удалось загрузить настройки.', 'Сохранение…', 'Сохранено'],
    de: ['Einstellungen werden geladen…', 'Einstellungen konnten nicht geladen werden.', 'Wird gespeichert…', 'Gespeichert'],
    zh: ['正在加载设置…', '无法加载设置。', '正在保存…', '已保存'],
    es: ['Cargando ajustes…', 'No se pudieron cargar los ajustes.', 'Guardando…', 'Guardado'],
    fa: ['در حال بارگیری تنظیمات…', 'تنظیمات بارگیری نشد.', 'در حال ذخیره…', 'ذخیره شد'],
    hi: ['सेटिंग लोड हो रही हैं…', 'सेटिंग लोड नहीं हो सकीं।', 'सहेजा जा रहा है…', 'सहेजा गया'],
    sw: ['Inapakia mipangilio…', 'Imeshindwa kupakia mipangilio.', 'Inahifadhi…', 'Imehifadhiwa']
  };
  window.WallpaperStatus = function (i) {
    return (STATUS[(document.documentElement.lang || 'ar').slice(0, 2)] || STATUS.en)[i];
  };
  /** The switch's label and the one line under it, for the state the app reports. */
  window.WallpaperLive = function (state) {
    var w = LIVE[(document.documentElement.lang || 'ar').slice(0, 2)] || LIVE.en;
    var note = !state.on ? (state.lively ? 3 : 1) : state.status === 'failed' ? 5 : state.status === 'saver' ? 4 : state.lively ? 2 : 1;
    return { label: w[0], note: w[note] };
  };
})();
