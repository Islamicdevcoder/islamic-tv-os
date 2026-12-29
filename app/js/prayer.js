/*
 * Afnon LG: prayer times, places and local time, shared by the page (window.Prayer) and the service (require).
 * Times come from adhan-js with the same methods and parameters as the Android app's adhan-java 1.2.1, with two
 * rules from meypod/al-azan on top: Umm al-Qura's Isha in Ramadan and the high-latitude rule above 48°.
 * ES5 only: the page runs on Chromium 68, the service on Node 8.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./adhan.js'));
  else root.Prayer = factory(root.adhan);
})(this, function (adhan) {
  'use strict';

  var FAJR = 0, SUNRISE = 1, DHUHR = 2, ASR = 3, MAGHRIB = 4, ISHA = 5;

  // Prefs.METHODS order; the names are adhan-java's enum names (kept in settings, as on Android).
  var METHODS = ['EGYPTIAN', 'UMM_AL_QURA', 'MUSLIM_WORLD_LEAGUE', 'KARACHI', 'DUBAI', 'KUWAIT', 'QATAR',
    'NORTH_AMERICA', 'MOON_SIGHTING_COMMITTEE', 'SINGAPORE', 'OMAN_AWQAF', 'DIYANET', 'TEHRAN'];
  var JS_NAME = {
    EGYPTIAN: 'Egyptian', UMM_AL_QURA: 'UmmAlQura', MUSLIM_WORLD_LEAGUE: 'MuslimWorldLeague', KARACHI: 'Karachi',
    DUBAI: 'Dubai', KUWAIT: 'Kuwait', QATAR: 'Qatar', NORTH_AMERICA: 'NorthAmerica',
    MOON_SIGHTING_COMMITTEE: 'MoonsightingCommittee', SINGAPORE: 'Singapore'
  };

  /**
   * Prefs.CITIES: id, Arabic, English, country (Arabic, English), lat, lng, method, time zone and, where it isn't
   * Shafi'i, the Asr school. The zone is used when the TV itself reports GMT (as this LG does): the city's own
   * clock, from ZONES below. Picking a city also picks its method and Asr school, as Prefs.setCity does.
   */
  var EG = 'EGYPTIAN', MWL = 'MUSLIM_WORLD_LEAGUE', UQ = 'UMM_AL_QURA', DU = 'DUBAI', KA = 'KARACHI',
    SGP = 'SINGAPORE', NA = 'NORTH_AMERICA', MSC = 'MOON_SIGHTING_COMMITTEE';
  /** Oman's Ministry of Awqaf: 18° Fajr and Isha, +5 min on Dhuhr, Asr and Maghrib (Afnon 0.7's Method.OMAN_AWQAF). */
  var OM = 'OMAN_AWQAF', DIY = 'DIYANET', TEH = 'TEHRAN';
  /** Hanafi Asr (about an hour later), the usual school in Pakistan, Bangladesh and most of North India. */
  var HANAFI = 'hanafi';
  function c(id, ar, en, car, cen, lat, lng, method, zone, madhab) {
    return { id: id, ar: ar, en: en, countryAr: car, countryEn: cen, lat: lat, lng: lng, method: method, zone: zone,
      madhab: madhab || 'shafi' };
  }
  var CITIES = [
    c('cairo', 'القاهرة', 'Cairo', 'مصر', 'Egypt', 30.0444, 31.2357, EG, 'EG'),
    c('giza', 'الجيزة', 'Giza', 'مصر', 'Egypt', 30.0131, 31.2089, EG, 'EG'),
    c('alexandria', 'الإسكندرية', 'Alexandria', 'مصر', 'Egypt', 31.2001, 29.9187, EG, 'EG'),
    c('mansoura', 'المنصورة', 'Mansoura', 'مصر', 'Egypt', 31.0409, 31.3785, EG, 'EG'),
    c('tanta', 'طنطا', 'Tanta', 'مصر', 'Egypt', 30.7865, 31.0004, EG, 'EG'),
    c('portsaid', 'بورسعيد', 'Port Said', 'مصر', 'Egypt', 31.2653, 32.3019, EG, 'EG'),
    c('suez', 'السويس', 'Suez', 'مصر', 'Egypt', 29.9668, 32.5498, EG, 'EG'),
    c('asyut', 'أسيوط', 'Asyut', 'مصر', 'Egypt', 27.1783, 31.1859, EG, 'EG'),
    c('luxor', 'الأقصر', 'Luxor', 'مصر', 'Egypt', 25.6872, 32.6396, EG, 'EG'),
    c('aswan', 'أسوان', 'Aswan', 'مصر', 'Egypt', 24.0889, 32.8998, EG, 'EG'),
    c('makkah', 'مكة المكرمة', 'Makkah', 'السعودية', 'Saudi Arabia', 21.3891, 39.8579, UQ, 'SA'),
    c('madinah', 'المدينة المنورة', 'Madinah', 'السعودية', 'Saudi Arabia', 24.5247, 39.5692, UQ, 'SA'),
    c('riyadh', 'الرياض', 'Riyadh', 'السعودية', 'Saudi Arabia', 24.7136, 46.6753, UQ, 'SA'),
    c('jeddah', 'جدة', 'Jeddah', 'السعودية', 'Saudi Arabia', 21.5292, 39.1611, UQ, 'SA'),
    c('dammam', 'الدمام', 'Dammam', 'السعودية', 'Saudi Arabia', 26.4333, 50.1000, UQ, 'SA'),
    c('taif', 'الطائف', 'Taif', 'السعودية', 'Saudi Arabia', 21.2667, 40.4167, UQ, 'SA'),
    c('tabuk', 'تبوك', 'Tabuk', 'السعودية', 'Saudi Arabia', 28.3972, 36.5789, UQ, 'SA'),
    c('abha', 'أبها', 'Abha', 'السعودية', 'Saudi Arabia', 18.2167, 42.5000, UQ, 'SA'),
    c('dubai', 'دبي', 'Dubai', 'الإمارات', 'UAE', 25.2048, 55.2708, DU, 'AE'),
    c('abudhabi', 'أبو ظبي', 'Abu Dhabi', 'الإمارات', 'UAE', 24.4511, 54.3969, DU, 'AE'),
    c('sharjah', 'الشارقة', 'Sharjah', 'الإمارات', 'UAE', 25.3375, 55.4119, DU, 'AE'),
    c('alain', 'العين', 'Al Ain', 'الإمارات', 'UAE', 24.2075, 55.7447, DU, 'AE'),
    c('kuwait', 'الكويت', 'Kuwait City', 'الكويت', 'Kuwait', 29.3759, 47.9774, 'KUWAIT', 'KW'),
    c('doha', 'الدوحة', 'Doha', 'قطر', 'Qatar', 25.2854, 51.5310, 'QATAR', 'QA'),
    c('amman', 'عمّان', 'Amman', 'الأردن', 'Jordan', 31.9539, 35.9106, MWL, 'JO'),
    c('irbid', 'إربد', 'Irbid', 'الأردن', 'Jordan', 32.5556, 35.8500, MWL, 'JO'),
    c('zarqa', 'الزرقاء', 'Zarqa', 'الأردن', 'Jordan', 32.0833, 36.1000, MWL, 'JO'),
    c('aqaba', 'العقبة', 'Aqaba', 'الأردن', 'Jordan', 29.5322, 35.0061, MWL, 'JO'),
    c('jerusalem', 'القدس', 'Jerusalem', 'فلسطين', 'Palestine', 31.7789, 35.2256, MWL, 'PS'),
    c('ramallah', 'رام الله', 'Ramallah', 'فلسطين', 'Palestine', 31.8969, 35.2017, MWL, 'PS'),
    c('nablus', 'نابلس', 'Nablus', 'فلسطين', 'Palestine', 32.2211, 35.2608, MWL, 'PS'),
    c('hebron', 'الخليل', 'Hebron', 'فلسطين', 'Palestine', 31.5286, 35.0969, MWL, 'PS'),
    c('bethlehem', 'بيت لحم', 'Bethlehem', 'فلسطين', 'Palestine', 31.7044, 35.2064, MWL, 'PS'),
    c('jenin', 'جنين', 'Jenin', 'فلسطين', 'Palestine', 32.4611, 35.3000, MWL, 'PS'),
    c('tulkarm', 'طولكرم', 'Tulkarm', 'فلسطين', 'Palestine', 32.3111, 35.0308, MWL, 'PS'),
    c('qalqilya', 'قلقيلية', 'Qalqilya', 'فلسطين', 'Palestine', 32.1904, 34.9685, MWL, 'PS'),
    c('salfit', 'سلفيت', 'Salfit', 'فلسطين', 'Palestine', 32.0819, 35.1822, MWL, 'PS'),
    c('tubas', 'طوباس', 'Tubas', 'فلسطين', 'Palestine', 32.3222, 35.3686, MWL, 'PS'),
    c('jericho', 'أريحا', 'Jericho', 'فلسطين', 'Palestine', 31.8561, 35.4600, MWL, 'PS'),
    c('gaza', 'غزة', 'Gaza', 'فلسطين', 'Palestine', 31.5075, 34.4597, MWL, 'PS'),
    c('jabalia', 'جباليا', 'Jabalia', 'فلسطين', 'Palestine', 31.5281, 34.4831, MWL, 'PS'),
    c('deiralbalah', 'دير البلح', 'Deir al-Balah', 'فلسطين', 'Palestine', 31.4167, 34.3500, MWL, 'PS'),
    c('khanyunis', 'خان يونس', 'Khan Yunis', 'فلسطين', 'Palestine', 31.3444, 34.3031, MWL, 'PS'),
    c('rafah', 'رفح', 'Rafah', 'فلسطين', 'Palestine', 31.2725, 34.2586, MWL, 'PS'),
    c('beirut', 'بيروت', 'Beirut', 'لبنان', 'Lebanon', 33.8869, 35.5131, MWL, 'LB'),
    c('tripoli', 'طرابلس', 'Tripoli', 'لبنان', 'Lebanon', 34.4367, 35.8344, MWL, 'LB'),
    c('sidon', 'صيدا', 'Sidon', 'لبنان', 'Lebanon', 33.5606, 35.3758, MWL, 'LB'),
    c('tyre', 'صور', 'Tyre', 'لبنان', 'Lebanon', 33.2667, 35.2000, MWL, 'LB'),
    c('baalbek', 'بعلبك', 'Baalbek', 'لبنان', 'Lebanon', 34.0061, 36.2086, MWL, 'LB'),
    c('damascus', 'دمشق', 'Damascus', 'سوريا', 'Syria', 33.5131, 36.2919, MWL, 'SY'),
    c('aleppo', 'حلب', 'Aleppo', 'سوريا', 'Syria', 36.2000, 37.1600, MWL, 'SY'),
    c('homs', 'حمص', 'Homs', 'سوريا', 'Syria', 34.7333, 36.7167, MWL, 'SY'),
    c('hama', 'حماة', 'Hama', 'سوريا', 'Syria', 35.1350, 36.7500, MWL, 'SY'),
    c('latakia', 'اللاذقية', 'Latakia', 'سوريا', 'Syria', 35.5200, 35.7781, MWL, 'SY'),
    c('deirezzor', 'دير الزور', 'Deir ez-Zor', 'سوريا', 'Syria', 35.3333, 40.1500, MWL, 'SY'),
    c('baghdad', 'بغداد', 'Baghdad', 'العراق', 'Iraq', 33.3153, 44.3661, MWL, 'IQ'),
    c('basra', 'البصرة', 'Basra', 'العراق', 'Iraq', 30.5150, 47.8100, MWL, 'IQ'),
    c('mosul', 'الموصل', 'Mosul', 'العراق', 'Iraq', 36.3417, 43.1292, MWL, 'IQ'),
    c('erbil', 'أربيل', 'Erbil', 'العراق', 'Iraq', 36.1911, 44.0094, MWL, 'IQ'),
    c('najaf', 'النجف', 'Najaf', 'العراق', 'Iraq', 32.0290, 44.3396, MWL, 'IQ'),
    c('karbala', 'كربلاء', 'Karbala', 'العراق', 'Iraq', 32.6167, 44.0333, MWL, 'IQ'),
    c('kirkuk', 'كركوك', 'Kirkuk', 'العراق', 'Iraq', 35.4667, 44.4000, MWL, 'IQ'),
    c('sulaymaniyah', 'السليمانية', 'Sulaymaniyah', 'العراق', 'Iraq', 35.5500, 45.4333, MWL, 'IQ'),
    c('manama', 'المنامة', 'Manama', 'البحرين', 'Bahrain', 26.2167, 50.5833, MWL, 'BH'),
    c('muharraq', 'المحرق', 'Muharraq', 'البحرين', 'Bahrain', 26.2533, 50.6083, MWL, 'BH'),
    // Oman: the Ministry of Awqaf's method (Afnon 0.7). Muscat sits where the ministry's Muscat timetable matches.
    c('muscat', 'مسقط', 'Muscat', 'عُمان', 'Oman', 23.6139, 58.2800, OM, 'OM'),
    c('salalah', 'صلالة', 'Salalah', 'عُمان', 'Oman', 17.0197, 54.0897, OM, 'OM'),
    c('sohar', 'صحار', 'Sohar', 'عُمان', 'Oman', 24.3420, 56.7299, OM, 'OM'),
    c('nizwa', 'نزوى', 'Nizwa', 'عُمان', 'Oman', 22.9333, 57.5333, OM, 'OM'),
    c('barka', 'بركاء', 'Barka', 'عُمان', 'Oman', 23.6807, 57.8860, OM, 'OM'),
    c('rustaq', 'الرستاق', 'Rustaq', 'عُمان', 'Oman', 23.3908, 57.4244, OM, 'OM'),
    c('sur', 'صور', 'Sur', 'عُمان', 'Oman', 22.5667, 59.5289, OM, 'OM'),
    c('ibri', 'عبري', 'Ibri', 'عُمان', 'Oman', 23.2257, 56.5157, OM, 'OM'),
    c('buraimi', 'البريمي', 'Al Buraimi', 'عُمان', 'Oman', 24.2500, 55.7933, OM, 'OM'),
    c('khasab', 'خصب', 'Khasab', 'عُمان', 'Oman', 26.1800, 56.2400, OM, 'OM'),
    c('duqm', 'الدقم', 'Duqm', 'عُمان', 'Oman', 19.6667, 57.7050, OM, 'OM'),
    c('bahla', 'بهلاء', 'Bahla', 'عُمان', 'Oman', 22.9667, 57.3000, OM, 'OM'),
    c('ibra', 'إبراء', 'Ibra', 'عُمان', 'Oman', 22.6900, 58.5300, OM, 'OM'),
    c('samail', 'سمائل', 'Samail', 'عُمان', 'Oman', 23.3033, 57.9833, OM, 'OM'),
    c('adam', 'أدم', 'Adam', 'عُمان', 'Oman', 22.3799, 57.5260, OM, 'OM'),
    c('sanaa', 'صنعاء', 'Sanaa', 'اليمن', 'Yemen', 15.3500, 44.2000, MWL, 'YE'),
    c('aden', 'عدن', 'Aden', 'اليمن', 'Yemen', 12.8000, 45.0333, MWL, 'YE'),
    c('taiz', 'تعز', 'Taiz', 'اليمن', 'Yemen', 13.5789, 44.0219, MWL, 'YE'),
    c('hodeidah', 'الحديدة', 'Hodeidah', 'اليمن', 'Yemen', 14.8022, 42.9511, MWL, 'YE'),
    c('mukalla', 'المكلا', 'Mukalla', 'اليمن', 'Yemen', 14.5333, 49.1333, MWL, 'YE'),
    // United States & Canada
    c('newyork', 'نيويورك', 'New York', 'الولايات المتحدة', 'United States', 40.7128, -74.0060, NA, 'ET'),
    // New York's times are up to 15 minutes off in Albany over the year (Afnon 0.7).
    c('albany', 'ألباني، نيويورك', 'Albany, NY', 'الولايات المتحدة', 'United States', 42.6526, -73.7562, NA, 'ET'),
    c('chicago', 'شيكاغو', 'Chicago', 'الولايات المتحدة', 'United States', 41.8781, -87.6298, NA, 'CT'),
    c('dallas', 'دالاس', 'Dallas', 'الولايات المتحدة', 'United States', 32.7767, -96.7970, NA, 'CT'),
    c('houston', 'هيوستن', 'Houston', 'الولايات المتحدة', 'United States', 29.7604, -95.3698, NA, 'CT'),
    c('losangeles', 'لوس أنجلوس', 'Los Angeles', 'الولايات المتحدة', 'United States', 34.0522, -118.2437, NA, 'PT'),
    c('detroit', 'ديترويت', 'Detroit', 'الولايات المتحدة', 'United States', 42.3314, -83.0458, NA, 'ET'),
    c('washington', 'واشنطن', 'Washington, DC', 'الولايات المتحدة', 'United States', 38.9072, -77.0369, NA, 'ET'),
    c('minneapolis', 'مينيابوليس', 'Minneapolis', 'الولايات المتحدة', 'United States', 44.9778, -93.2650, NA, 'CT'),
    c('toronto', 'تورونتو', 'Toronto', 'كندا', 'Canada', 43.6532, -79.3832, NA, 'ET'),
    c('montreal', 'مونتريال', 'Montréal', 'كندا', 'Canada', 45.5017, -73.5673, NA, 'ET'),
    c('ottawa', 'أوتاوا', 'Ottawa', 'كندا', 'Canada', 45.4215, -75.6972, NA, 'ET'),
    c('vancouver', 'فانكوفر', 'Vancouver', 'كندا', 'Canada', 49.2827, -123.1207, NA, 'BC'),
    // India
    c('bangalore', 'بنغالور', 'Bengaluru', 'الهند', 'India', 12.9716, 77.5946, KA, 'IN', HANAFI),
    c('kozhikode', 'كوزيكود', 'Kozhikode', 'الهند', 'India', 11.2588, 75.7804, KA, 'IN'),
    c('mumbai', 'مومباي', 'Mumbai', 'الهند', 'India', 19.0760, 72.8777, KA, 'IN', HANAFI),
    c('delhi', 'دلهي', 'Delhi', 'الهند', 'India', 28.6139, 77.2090, KA, 'IN', HANAFI),
    c('hyderabad', 'حيدر أباد', 'Hyderabad', 'الهند', 'India', 17.3850, 78.4867, KA, 'IN', HANAFI),
    c('chennai', 'تشيناي', 'Chennai', 'الهند', 'India', 13.0827, 80.2707, KA, 'IN'),
    c('kolkata', 'كولكاتا', 'Kolkata', 'الهند', 'India', 22.5726, 88.3639, KA, 'IN', HANAFI),
    c('ahmedabad', 'أحمد أباد', 'Ahmedabad', 'الهند', 'India', 23.0225, 72.5714, KA, 'IN', HANAFI),
    c('pune', 'بونه', 'Pune', 'الهند', 'India', 18.5204, 73.8567, KA, 'IN', HANAFI),
    c('lucknow', 'لكهنؤ', 'Lucknow', 'الهند', 'India', 26.8467, 80.9462, KA, 'IN', HANAFI),
    c('srinagar', 'سرينغار', 'Srinagar', 'الهند', 'India', 34.0837, 74.7973, KA, 'IN', HANAFI),
    c('kochi', 'كوتشي', 'Kochi', 'الهند', 'India', 9.9312, 76.2673, KA, 'IN'),
    c('malappuram', 'ملابورام', 'Malappuram', 'الهند', 'India', 11.0510, 76.0711, KA, 'IN'),
    c('bhopal', 'بوبال', 'Bhopal', 'الهند', 'India', 23.2599, 77.4126, KA, 'IN', HANAFI),
    c('patna', 'باتنا', 'Patna', 'الهند', 'India', 25.5941, 85.1376, KA, 'IN', HANAFI),
    c('jaipur', 'جايبور', 'Jaipur', 'الهند', 'India', 26.9124, 75.7873, KA, 'IN', HANAFI),
    // Pakistan
    c('karachi', 'كراتشي', 'Karachi', 'باكستان', 'Pakistan', 24.8607, 67.0011, KA, 'PK', HANAFI),
    c('lahore', 'لاهور', 'Lahore', 'باكستان', 'Pakistan', 31.5204, 74.3587, KA, 'PK', HANAFI),
    c('islamabad', 'إسلام أباد', 'Islamabad', 'باكستان', 'Pakistan', 33.6844, 73.0479, KA, 'PK', HANAFI),
    c('rawalpindi', 'راولبندي', 'Rawalpindi', 'باكستان', 'Pakistan', 33.5651, 73.0169, KA, 'PK', HANAFI),
    c('peshawar', 'بيشاور', 'Peshawar', 'باكستان', 'Pakistan', 34.0151, 71.5249, KA, 'PK', HANAFI),
    // Bangladesh
    c('dhaka', 'دكا', 'Dhaka', 'بنغلاديش', 'Bangladesh', 23.8103, 90.4125, KA, 'BD', HANAFI),
    c('chittagong', 'شيتاغونغ', 'Chittagong', 'بنغلاديش', 'Bangladesh', 22.3569, 91.7832, KA, 'BD', HANAFI),
    c('sylhet', 'سيلهيت', 'Sylhet', 'بنغلاديش', 'Bangladesh', 24.8949, 91.8687, KA, 'BD', HANAFI),
    c('rajshahi', 'راجشاهي', 'Rajshahi', 'بنغلاديش', 'Bangladesh', 24.3745, 88.6042, KA, 'BD', HANAFI),
    // Sri Lanka & Maldives (Shafi'i, as are Kerala and Tamil Nadu above)
    c('colombo', 'كولمبو', 'Colombo', 'سريلانكا', 'Sri Lanka', 6.9271, 79.8612, KA, 'LK'),
    c('male', 'ماليه', 'Malé', 'المالديف', 'Maldives', 4.1755, 73.5093, MWL, 'MV'),
    // Southeast Asia. Indonesia, Singapore and Brunei use 20°/18°. Malaysia (JAKIM) moved Subuh to 18° in 2020;
    // Moon Sighting Committee comes within 2 minutes of e-solat for Kuala Lumpur (upstream's note, 2026-10-22).
    // Indonesia (Afnon 0.7: the province capitals and the big cities, largest first), each in its own zone: ID
    // Western (WIB, +7: Sumatra, Java, West and Central Kalimantan), IDC Central (WITA, +8: Bali, Nusa Tenggara,
    // South, East and North Kalimantan, Sulawesi), IDE Eastern (WIT, +9: Maluku, Papua).
    c('jakarta', 'جاكرتا', 'Jakarta', 'إندونيسيا', 'Indonesia', -6.2088, 106.8456, SGP, 'ID'),
    c('surabaya', 'سورابايا', 'Surabaya', 'إندونيسيا', 'Indonesia', -7.2575, 112.7521, SGP, 'ID'),
    c('bekasi', 'بيكاسي', 'Bekasi', 'إندونيسيا', 'Indonesia', -6.2383, 106.9756, SGP, 'ID'),
    c('bandung', 'باندونغ', 'Bandung', 'إندونيسيا', 'Indonesia', -6.9175, 107.6191, SGP, 'ID'),
    c('medan', 'ميدان', 'Medan', 'إندونيسيا', 'Indonesia', 3.5952, 98.6722, SGP, 'ID'),
    c('depok', 'ديبوك', 'Depok', 'إندونيسيا', 'Indonesia', -6.4025, 106.7942, SGP, 'ID'),
    c('tangerang', 'تانغيرانغ', 'Tangerang', 'إندونيسيا', 'Indonesia', -6.1783, 106.6319, SGP, 'ID'),
    c('palembang', 'باليمبانغ', 'Palembang', 'إندونيسيا', 'Indonesia', -2.9761, 104.7754, SGP, 'ID'),
    c('semarang', 'سمارانغ', 'Semarang', 'إندونيسيا', 'Indonesia', -6.9667, 110.4167, SGP, 'ID'),
    c('makassar', 'مكاسر', 'Makassar', 'إندونيسيا', 'Indonesia', -5.1477, 119.4327, SGP, 'IDC'),
    c('tangsel', 'جنوب تانغيرانغ', 'Tangerang Selatan', 'إندونيسيا', 'Indonesia', -6.2886, 106.7179, SGP, 'ID'),
    c('batam', 'باتام', 'Batam', 'إندونيسيا', 'Indonesia', 1.0456, 104.0305, SGP, 'ID'),
    c('bogor', 'بوغور', 'Bogor', 'إندونيسيا', 'Indonesia', -6.5950, 106.8166, SGP, 'ID'),
    c('pekanbaru', 'بيكانبارو', 'Pekanbaru', 'إندونيسيا', 'Indonesia', 0.5071, 101.4478, SGP, 'ID'),
    c('bandarlampung', 'باندار لامبونغ', 'Bandar Lampung', 'إندونيسيا', 'Indonesia', -5.4292, 105.2610, SGP, 'ID'),
    c('padang', 'بادانغ', 'Padang', 'إندونيسيا', 'Indonesia', -0.9471, 100.4172, SGP, 'ID'),
    c('malang', 'مالانغ', 'Malang', 'إندونيسيا', 'Indonesia', -7.9666, 112.6326, SGP, 'ID'),
    c('samarinda', 'ساماريندا', 'Samarinda', 'إندونيسيا', 'Indonesia', -0.5022, 117.1536, SGP, 'IDC'),
    c('denpasar', 'دينباسار', 'Denpasar', 'إندونيسيا', 'Indonesia', -8.6705, 115.2126, SGP, 'IDC'),
    c('banjarmasin', 'بانجارماسين', 'Banjarmasin', 'إندونيسيا', 'Indonesia', -3.3186, 114.5944, SGP, 'IDC'),
    c('serang', 'سيرانغ', 'Serang', 'إندونيسيا', 'Indonesia', -6.1200, 106.1503, SGP, 'ID'),
    c('pontianak', 'بونتياناك', 'Pontianak', 'إندونيسيا', 'Indonesia', -0.0263, 109.3425, SGP, 'ID'),
    c('balikpapan', 'باليكبابان', 'Balikpapan', 'إندونيسيا', 'Indonesia', -1.2379, 116.8529, SGP, 'IDC'),
    c('jambi', 'جامبي', 'Jambi', 'إندونيسيا', 'Indonesia', -1.6101, 103.6131, SGP, 'ID'),
    c('surakarta', 'سوراكارتا', 'Surakarta', 'إندونيسيا', 'Indonesia', -7.5755, 110.8243, SGP, 'ID'),
    c('manado', 'مانادو', 'Manado', 'إندونيسيا', 'Indonesia', 1.4748, 124.8421, SGP, 'IDC'),
    c('kupang', 'كوبانغ', 'Kupang', 'إندونيسيا', 'Indonesia', -10.1772, 123.6070, SGP, 'IDC'),
    c('mataram', 'ماتارام', 'Mataram', 'إندونيسيا', 'Indonesia', -8.5833, 116.1167, SGP, 'IDC'),
    c('yogyakarta', 'يوغياكارتا', 'Yogyakarta', 'إندونيسيا', 'Indonesia', -7.7956, 110.3695, SGP, 'ID'),
    c('jayapura', 'جايابورا', 'Jayapura', 'إندونيسيا', 'Indonesia', -2.5337, 140.7181, SGP, 'IDE'),
    c('bengkulu', 'بنغكولو', 'Bengkulu', 'إندونيسيا', 'Indonesia', -3.8004, 102.2655, SGP, 'ID'),
    c('palu', 'بالو', 'Palu', 'إندونيسيا', 'Indonesia', -0.8917, 119.8707, SGP, 'IDC'),
    c('ambon', 'أمبون', 'Ambon', 'إندونيسيا', 'Indonesia', -3.6954, 128.1814, SGP, 'IDE'),
    c('kendari', 'كنداري', 'Kendari', 'إندونيسيا', 'Indonesia', -3.9985, 122.5130, SGP, 'IDC'),
    c('cirebon', 'تشيريبون', 'Cirebon', 'إندونيسيا', 'Indonesia', -6.7320, 108.5523, SGP, 'ID'),
    c('bandaaceh', 'باندا آتشيه', 'Banda Aceh', 'إندونيسيا', 'Indonesia', 5.5483, 95.3238, SGP, 'ID'),
    c('pangkalpinang', 'بانغكال بينانغ', 'Pangkal Pinang', 'إندونيسيا', 'Indonesia', -2.1316, 106.1169, SGP, 'ID'),
    c('tanjungpinang', 'تانجونغ بينانغ', 'Tanjung Pinang', 'إندونيسيا', 'Indonesia', 0.9186, 104.4554, SGP, 'ID'),
    c('sorong', 'سورونغ', 'Sorong', 'إندونيسيا', 'Indonesia', -0.8762, 131.2558, SGP, 'IDE'),
    c('palangkaraya', 'بالانغكا رايا', 'Palangka Raya', 'إندونيسيا', 'Indonesia', -2.2136, 113.9108, SGP, 'ID'),
    c('gorontalo', 'غورونتالو', 'Gorontalo', 'إندونيسيا', 'Indonesia', 0.5435, 123.0568, SGP, 'IDC'),
    c('ternate', 'تيرناتي', 'Ternate', 'إندونيسيا', 'Indonesia', 0.7893, 127.3842, SGP, 'IDE'),
    c('tarakan', 'تاراكان', 'Tarakan', 'إندونيسيا', 'Indonesia', 3.3000, 117.6333, SGP, 'IDC'),
    c('mamuju', 'ماموجو', 'Mamuju', 'إندونيسيا', 'Indonesia', -2.6748, 118.8886, SGP, 'IDC'),
    c('manokwari', 'مانوكواري', 'Manokwari', 'إندونيسيا', 'Indonesia', -0.8615, 134.0620, SGP, 'IDE'),
    c('merauke', 'ميراوكي', 'Merauke', 'إندونيسيا', 'Indonesia', -8.4932, 140.4018, SGP, 'IDE'),
    c('nabire', 'نابيري', 'Nabire', 'إندونيسيا', 'Indonesia', -3.3667, 135.4833, SGP, 'IDE'),
    c('wamena', 'وامينا', 'Wamena', 'إندونيسيا', 'Indonesia', -4.0956, 138.9481, SGP, 'IDE'),
    c('kualalumpur', 'كوالالمبور', 'Kuala Lumpur', 'ماليزيا', 'Malaysia', 3.1390, 101.6869, MSC, 'MY'),
    c('penang', 'بينانغ', 'Penang', 'ماليزيا', 'Malaysia', 5.4164, 100.3327, MSC, 'MY'),
    c('johorbahru', 'جوهر بهرو', 'Johor Bahru', 'ماليزيا', 'Malaysia', 1.4927, 103.7414, MSC, 'MY'),
    c('kotabharu', 'كوتا بهارو', 'Kota Bharu', 'ماليزيا', 'Malaysia', 6.1254, 102.2381, MSC, 'MY'),
    c('singapore', 'سنغافورة', 'Singapore', 'سنغافورة', 'Singapore', 1.3521, 103.8198, SGP, 'SG'),
    c('brunei', 'بندر سري بكاوان', 'Bandar Seri Begawan', 'بروناي', 'Brunei', 4.9031, 114.9398, SGP, 'BN'),
    c('bangkok', 'بانكوك', 'Bangkok', 'تايلاند', 'Thailand', 13.7563, 100.5018, SGP, 'TH'),
    // East Asia
    c('tokyo', 'طوكيو', 'Tokyo', 'اليابان', 'Japan', 35.6762, 139.6503, MWL, 'JP'),
    c('osaka', 'أوساكا', 'Osaka', 'اليابان', 'Japan', 34.6937, 135.5023, MWL, 'JP'),
    c('seoul', 'سيول', 'Seoul', 'كوريا الجنوبية', 'South Korea', 37.5665, 126.9780, MWL, 'KR'),
    // China and Hong Kong
    c('beijing', 'بكين', 'Beijing', 'الصين', 'China', 39.9042, 116.4074, MWL, 'CN'),
    c('shanghai', 'شنغهاي', 'Shanghai', 'الصين', 'China', 31.2304, 121.4737, MWL, 'CN'),
    c('xian', 'شيآن', 'Xi\'an', 'الصين', 'China', 34.3416, 108.9398, MWL, 'CN'),
    c('urumqi', 'أورومتشي', 'Urumqi', 'الصين', 'China', 43.8256, 87.6168, MWL, 'CN'),
    c('guangzhou', 'قوانغتشو', 'Guangzhou', 'الصين', 'China', 23.1291, 113.2644, MWL, 'CN'),
    c('lanzhou', 'لانتشو', 'Lanzhou', 'الصين', 'China', 36.0611, 103.8343, MWL, 'CN'),
    c('hongkong', 'هونغ كونغ', 'Hong Kong', 'هونغ كونغ', 'Hong Kong', 22.3193, 114.1694, MWL, 'HK'),
    // Turkey: Diyanet's angles, without the local timetable's safety minutes (temkin).
    c('istanbul', 'إسطنبول', 'Istanbul', 'تركيا', 'Turkey', 41.0082, 28.9784, DIY, 'TR'),
    c('ankara', 'أنقرة', 'Ankara', 'تركيا', 'Turkey', 39.9334, 32.8597, DIY, 'TR'),
    c('izmir', 'إزمير', 'Izmir', 'تركيا', 'Turkey', 38.4237, 27.1428, DIY, 'TR'),
    c('bursa', 'بورصة', 'Bursa', 'تركيا', 'Turkey', 40.1950, 29.0600, DIY, 'TR'),
    c('konya', 'قونية', 'Konya', 'تركيا', 'Turkey', 37.8746, 32.4932, DIY, 'TR'),
    c('gaziantep', 'غازي عنتاب', 'Gaziantep', 'تركيا', 'Turkey', 37.0662, 37.3833, DIY, 'TR'),
    // Russia, Central Asia and the Caucasus
    c('moscow', 'موسكو', 'Moscow', 'روسيا', 'Russia', 55.7558, 37.6173, MWL, 'RU'),
    c('kazan', 'قازان', 'Kazan', 'روسيا', 'Russia', 55.7961, 49.1064, MWL, 'RU', HANAFI),
    c('grozny', 'غروزني', 'Grozny', 'روسيا', 'Russia', 43.3183, 45.6982, MWL, 'RU'),
    c('stpetersburg', 'سانت بطرسبرغ', 'St. Petersburg', 'روسيا', 'Russia', 59.9343, 30.3351, MWL, 'RU'),
    c('makhachkala', 'محج قلعة', 'Makhachkala', 'روسيا', 'Russia', 42.9849, 47.5047, MWL, 'RU'),
    c('tashkent', 'طشقند', 'Tashkent', 'أوزبكستان', 'Uzbekistan', 41.2995, 69.2401, MWL, 'UZ', HANAFI),
    c('samarkand', 'سمرقند', 'Samarkand', 'أوزبكستان', 'Uzbekistan', 39.6542, 66.9597, MWL, 'UZ', HANAFI),
    c('almaty', 'ألماتي', 'Almaty', 'كازاخستان', 'Kazakhstan', 43.2220, 76.8512, MWL, 'KZ', HANAFI),
    c('astana', 'أستانا', 'Astana', 'كازاخستان', 'Kazakhstan', 51.1694, 71.4491, MWL, 'KZ', HANAFI),
    c('baku', 'باكو', 'Baku', 'أذربيجان', 'Azerbaijan', 40.4093, 49.8671, MWL, 'AZ'),
    c('bishkek', 'بيشكيك', 'Bishkek', 'قيرغيزستان', 'Kyrgyzstan', 42.8746, 74.5698, MWL, 'KG', HANAFI),
    // Iran and Afghanistan
    c('tehran', 'طهران', 'Tehran', 'إيران', 'Iran', 35.6892, 51.3890, TEH, 'IR'),
    c('mashhad', 'مشهد', 'Mashhad', 'إيران', 'Iran', 36.2605, 59.6168, TEH, 'IR'),
    c('isfahan', 'أصفهان', 'Isfahan', 'إيران', 'Iran', 32.6546, 51.6680, TEH, 'IR'),
    c('kabul', 'كابول', 'Kabul', 'أفغانستان', 'Afghanistan', 34.5553, 69.2075, KA, 'AF', HANAFI),
    c('herat', 'هرات', 'Herat', 'أفغانستان', 'Afghanistan', 34.3529, 62.2040, KA, 'AF', HANAFI),
    // Europe
    c('london', 'لندن', 'London', 'المملكة المتحدة', 'United Kingdom', 51.5074, -0.1278, MWL, 'GB'),
    c('birmingham', 'برمنغهام', 'Birmingham', 'المملكة المتحدة', 'United Kingdom', 52.4862, -1.8904, MWL, 'GB'),
    c('manchester', 'مانشستر', 'Manchester', 'المملكة المتحدة', 'United Kingdom', 53.4808, -2.2426, MWL, 'GB'),
    c('glasgow', 'غلاسكو', 'Glasgow', 'المملكة المتحدة', 'United Kingdom', 55.8642, -4.2518, MWL, 'GB'),
    c('leeds', 'ليدز', 'Leeds', 'المملكة المتحدة', 'United Kingdom', 53.8008, -1.5491, MWL, 'GB'),
    c('paris', 'باريس', 'Paris', 'فرنسا', 'France', 48.8566, 2.3522, MWL, 'CE'),
    c('lyon', 'ليون', 'Lyon', 'فرنسا', 'France', 45.7640, 4.8357, MWL, 'CE'),
    c('marseille', 'مرسيليا', 'Marseille', 'فرنسا', 'France', 43.2965, 5.3698, MWL, 'CE'),
    c('lille', 'ليل', 'Lille', 'فرنسا', 'France', 50.6292, 3.0573, MWL, 'CE'),
    c('berlin', 'برلين', 'Berlin', 'ألمانيا', 'Germany', 52.5200, 13.4050, MWL, 'CE'),
    c('frankfurt', 'فرانكفورت', 'Frankfurt', 'ألمانيا', 'Germany', 50.1109, 8.6821, MWL, 'CE'),
    c('munich', 'ميونخ', 'Munich', 'ألمانيا', 'Germany', 48.1351, 11.5820, MWL, 'CE'),
    c('hamburg', 'هامبورغ', 'Hamburg', 'ألمانيا', 'Germany', 53.5511, 9.9937, MWL, 'CE'),
    c('cologne', 'كولونيا', 'Cologne', 'ألمانيا', 'Germany', 50.9375, 6.9603, MWL, 'CE'),
    c('amsterdam', 'أمستردام', 'Amsterdam', 'هولندا', 'Netherlands', 52.3676, 4.9041, MWL, 'CE'),
    c('brussels', 'بروكسل', 'Brussels', 'بلجيكا', 'Belgium', 50.8503, 4.3517, MWL, 'CE'),
    c('vienna', 'فيينا', 'Vienna', 'النمسا', 'Austria', 48.2082, 16.3738, MWL, 'CE'),
    c('zurich', 'زيورخ', 'Zurich', 'سويسرا', 'Switzerland', 47.3769, 8.5417, MWL, 'CE'),
    c('rome', 'روما', 'Rome', 'إيطاليا', 'Italy', 41.9028, 12.4964, MWL, 'CE'),
    c('madrid', 'مدريد', 'Madrid', 'إسبانيا', 'Spain', 40.4168, -3.7038, MWL, 'CE'),
    c('barcelona', 'برشلونة', 'Barcelona', 'إسبانيا', 'Spain', 41.3874, 2.1686, MWL, 'CE'),
    c('granada', 'غرناطة', 'Granada', 'إسبانيا', 'Spain', 37.1773, -3.5986, MWL, 'CE'),
    c('valencia', 'بلنسية', 'Valencia', 'إسبانيا', 'Spain', 39.4699, -0.3763, MWL, 'CE'),
    c('sarajevo', 'سراييفو', 'Sarajevo', 'البوسنة والهرسك', 'Bosnia and Herzegovina', 43.8563, 18.4131, MWL, 'CE'),
    // Latin America
    c('saopaulo', 'ساو باولو', 'São Paulo', 'البرازيل', 'Brazil', -23.5505, -46.6333, MWL, 'BR'),
    c('riodejaneiro', 'ريو دي جانيرو', 'Rio de Janeiro', 'البرازيل', 'Brazil', -22.9068, -43.1729, MWL, 'BR'),
    c('buenosaires', 'بوينس آيرس', 'Buenos Aires', 'الأرجنتين', 'Argentina', -34.6037, -58.3816, MWL, 'AR'),
    c('mexicocity', 'مكسيكو سيتي', 'Mexico City', 'المكسيك', 'Mexico', 19.4326, -99.1332, MWL, 'MX'),
    c('bogota', 'بوغوتا', 'Bogotá', 'كولومبيا', 'Colombia', 4.7110, -74.0721, MWL, 'CO'),
    // Africa & North Africa
    c('casablanca', 'الدار البيضاء', 'Casablanca', 'المغرب', 'Morocco', 33.5731, -7.5898, MWL, 'MA'),
    c('rabat', 'الرباط', 'Rabat', 'المغرب', 'Morocco', 34.0209, -6.8416, MWL, 'MA'),
    c('algiers', 'الجزائر', 'Algiers', 'الجزائر', 'Algeria', 36.7538, 3.0588, MWL, 'DZ'),
    c('tunis', 'تونس', 'Tunis', 'تونس', 'Tunisia', 36.8065, 10.1815, MWL, 'TN'),
    c('tripolilibya', 'طرابلس', 'Tripoli', 'ليبيا', 'Libya', 32.8872, 13.1913, EG, 'LY'),
    c('khartoum', 'الخرطوم', 'Khartoum', 'السودان', 'Sudan', 15.5007, 32.5599, EG, 'SD'),
    c('nairobi', 'نيروبي', 'Nairobi', 'كينيا', 'Kenya', -1.2921, 36.8219, MWL, 'KE'),
    c('lagos', 'لاغوس', 'Lagos', 'نيجيريا', 'Nigeria', 6.5244, 3.3792, MWL, 'NG'),
    c('kano', 'كانو', 'Kano', 'نيجيريا', 'Nigeria', 12.0022, 8.5920, MWL, 'NG'),
    c('abuja', 'أبوجا', 'Abuja', 'نيجيريا', 'Nigeria', 9.0765, 7.3986, MWL, 'NG'),
    c('johannesburg', 'جوهانسبرغ', 'Johannesburg', 'جنوب أفريقيا', 'South Africa', -26.2041, 28.0473, MWL, 'ZA'),
    // West and East Africa
    c('dakar', 'داكار', 'Dakar', 'السنغال', 'Senegal', 14.7167, -17.4677, MWL, 'SN'),
    c('daressalaam', 'دار السلام', 'Dar es Salaam', 'تنزانيا', 'Tanzania', -6.7924, 39.2083, MWL, 'TZ'),
    c('zanzibar', 'زنجبار', 'Zanzibar City', 'تنزانيا', 'Tanzania', -6.1659, 39.2026, MWL, 'TZ'),
    c('mogadishu', 'مقديشو', 'Mogadishu', 'الصومال', 'Somalia', 2.0469, 45.3182, MWL, 'SO'),
    c('addisababa', 'أديس أبابا', 'Addis Ababa', 'إثيوبيا', 'Ethiopia', 9.0300, 38.7400, MWL, 'ETH'),
    c('accra', 'أكرا', 'Accra', 'غانا', 'Ghana', 5.6037, -0.1870, MWL, 'GH'),
    // Oceania
    c('sydney', 'سيدني', 'Sydney', 'أستراليا', 'Australia', -33.8688, 151.2093, MWL, 'AU'),
    c('melbourne', 'ملبورن', 'Melbourne', 'أستراليا', 'Australia', -37.8136, 144.9631, MWL, 'AU'),
    c('canberra', 'كانبرا', 'Canberra', 'أستراليا', 'Australia', -35.2809, 149.1300, MWL, 'AU'),
    c('auckland', 'أوكلاند', 'Auckland', 'نيوزيلندا', 'New Zealand', -36.8485, 174.7633, MWL, 'NZ'),
    c('wellington', 'ويلينغتون', 'Wellington', 'نيوزيلندا', 'New Zealand', -41.2866, 174.7756, MWL, 'NZ')
  ];

  /**
   * Location's first step: each region's countries (English names, as in CITIES), in the order of Text.regions.
   * Every country in CITIES must be in exactly one region, or its cities can't be picked (Prefs.REGIONS).
   */
  var REGIONS = [
    ['Egypt', 'Saudi Arabia', 'UAE', 'Kuwait', 'Qatar', 'Jordan', 'Palestine', 'Lebanon', 'Syria', 'Iraq', 'Bahrain',
      'Oman', 'Yemen', 'Morocco', 'Algeria', 'Tunisia', 'Libya', 'Sudan'],
    ['India', 'Pakistan', 'Bangladesh', 'Sri Lanka', 'Maldives', 'Indonesia', 'Malaysia', 'Singapore', 'Brunei',
      'Thailand', 'Japan', 'South Korea', 'Turkey', 'China', 'Hong Kong', 'Uzbekistan', 'Kazakhstan', 'Azerbaijan',
      'Kyrgyzstan', 'Iran', 'Afghanistan'],
    ['United Kingdom', 'France', 'Germany', 'Netherlands', 'Belgium', 'Austria', 'Switzerland', 'Italy', 'Spain',
      'Bosnia and Herzegovina', 'Russia'],
    ['United States', 'Canada', 'Brazil', 'Argentina', 'Mexico', 'Colombia'],
    ['Kenya', 'Nigeria', 'South Africa', 'Senegal', 'Tanzania', 'Somalia', 'Ethiopia', 'Ghana'],
    ['Australia', 'New Zealand']
  ];

  /** The region (index into REGIONS) a city's country is in; -1 if it is in none. */
  function region(city) {
    for (var r = 0; r < REGIONS.length; r++) if (REGIONS[r].indexOf(city.countryEn) >= 0) return r;
    return -1;
  }

  function cityById(id) {
    for (var i = 0; i < CITIES.length; i++) if (CITIES[i].id === id) return CITIES[i];
    return CITIES[0];
  }

  // ---------------------------------------------------------------- local time

  /**
   * Standard offset in minutes and the summer-time rule, as of 2026: a country's code, or for the United States
   * and Canada the zone's (ET, CT, PT), and CE for the Central European countries. Written out rather than taken
   * from the engines' time-zone data: Chromium 68 and Node 8 predate Egypt's return to summer time (2023) and
   * Jordan's and Syria's move to +3 all year (2022).
   */
  var ZONES = {
    EG: { std: 120, dst: 'egypt' }, SA: { std: 180 }, AE: { std: 240 }, KW: { std: 180 }, QA: { std: 180 },
    JO: { std: 180 }, PS: { std: 120, dst: 'palestine' }, LB: { std: 120, dst: 'lebanon' }, SY: { std: 180 },
    IQ: { std: 180 }, BH: { std: 180 }, OM: { std: 240 }, YE: { std: 180 },
    ET: { std: -300, dst: 'us' }, CT: { std: -360, dst: 'us' }, PT: { std: -480, dst: 'us' },
    IN: { std: 330 }, PK: { std: 300 }, BD: { std: 360 }, LK: { std: 330 }, MV: { std: 300 }, ID: { std: 420 },
    IDC: { std: 480 }, IDE: { std: 540 },
    MY: { std: 480 }, SG: { std: 480 }, BN: { std: 480 }, TH: { std: 420 }, JP: { std: 540 }, KR: { std: 540 },
    TR: { std: 180 }, GB: { std: 0, dst: 'eu' }, CE: { std: 60, dst: 'eu' }, KE: { std: 180 }, NG: { std: 60 },
    MA: { std: 0, iana: 'Africa/Casablanca' }, DZ: { std: 60 }, TN: { std: 60 }, LY: { std: 120 }, SD: { std: 120 },
    ZA: { std: 120 }, AU: { std: 600, dst: 'australia' }, NZ: { std: 720, dst: 'newzealand' },
    CN: { std: 480 }, HK: { std: 480 }, RU: { std: 180 }, UZ: { std: 300 }, KZ: { std: 300 },
    AZ: { std: 240 }, KG: { std: 360 }, IR: { std: 210 }, AF: { std: 270 },
    SN: { std: 0 }, TZ: { std: 180 }, SO: { std: 180 }, ETH: { std: 180 }, GH: { std: 0 },
    BR: { std: -180 }, AR: { std: -180 }, MX: { std: -360 }, CO: { std: -300 },
    BC: { std: -480, dst: 'britishcolumbia' }
  };

  /** UTC ms of day `day` (1-based) of month `m` (0-based) in year y at the given UTC hour. */
  function utcAt(y, m, day, hour) { return Date.UTC(y, m, day, hour); }

  /** Day of month of the last given weekday (0 Sunday … 6 Saturday) of a month. */
  function lastWeekday(y, m, weekday) {
    var last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    var wd = new Date(Date.UTC(y, m, last)).getUTCDay();
    return last - ((wd - weekday + 7) % 7);
  }

  /** Day of month of the first given weekday of a month. */
  function firstWeekday(y, m, weekday) {
    return 1 + ((weekday - new Date(Date.UTC(y, m, 1)).getUTCDay() + 7) % 7);
  }

  /** The last Saturday on or before the 30th. */
  function saturdayOnOrBefore30(y, m) {
    var wd = new Date(Date.UTC(y, m, 30)).getUTCDay();
    return 30 - ((wd - 6 + 7) % 7);
  }

  /**
   * Summer time [start, end) as UTC ms for a rule and year; std is the zone's standard offset in minutes. In the
   * southern rules the start (spring, October) comes after the end (autumn, April) of the same year.
   */
  function dstRange(rule, y, std) {
    var s = std * 60000, d = s + 3600000;
    if (rule === 'britishcolumbia' && y > 2026) return [-Infinity, Infinity];
    if (rule === 'us' || rule === 'britishcolumbia') {
      // Second Sunday of March 02:00 (standard) to the first Sunday of November 02:00 (summer).
      var start = utcAt(y, 2, firstWeekday(y, 2, 0) + 7, 2) - s;
      // British Columbia keeps UTC-7 after its March 2026 clock change.
      var end = rule === 'britishcolumbia' && y === 2026 ? Infinity : utcAt(y, 10, firstWeekday(y, 10, 0), 2) - d;
      return [start, end];
    }
    if (rule === 'eu') {
      // Last Sunday of March to the last Sunday of October, both 01:00 UTC.
      return [utcAt(y, 2, lastWeekday(y, 2, 0), 1), utcAt(y, 9, lastWeekday(y, 9, 0), 1)];
    }
    if (rule === 'australia') {
      // First Sunday of October 02:00 (standard); ends the first Sunday of April 03:00 (summer).
      return [utcAt(y, 9, firstWeekday(y, 9, 0), 2) - s, utcAt(y, 3, firstWeekday(y, 3, 0), 3) - d];
    }
    if (rule === 'newzealand') {
      // Last Sunday of September 02:00 (standard); ends the first Sunday of April 03:00 (summer).
      return [utcAt(y, 8, lastWeekday(y, 8, 0), 2) - s, utcAt(y, 3, firstWeekday(y, 3, 0), 3) - d];
    }
    if (rule === 'egypt') {
      // Last Friday of April 00:00 (+2) to the end of the last Thursday of October (24:00, +3).
      return [utcAt(y, 3, lastWeekday(y, 3, 5), 0) - 2 * 3600000, utcAt(y, 9, lastWeekday(y, 9, 4) + 1, 0) - 3 * 3600000];
    }
    if (rule === 'lebanon') {
      // Last Sunday of March 00:00 (+2) to the last Sunday of October 00:00 (+3).
      return [utcAt(y, 2, lastWeekday(y, 2, 0), 0) - 2 * 3600000, utcAt(y, 9, lastWeekday(y, 9, 0), 0) - 3 * 3600000];
    }
    // Palestine: the Saturday on or before 30 March 02:00 (+2) to the Saturday on or before 30 October 02:00 (+3).
    return [utcAt(y, 2, saturdayOnOrBefore30(y, 2), 2) - 2 * 3600000, utcAt(y, 9, saturdayOnOrBefore30(y, 9), 2) - 3 * 3600000];
  }

  var moroccoClock;
  function moroccoOffset(ms) {
    // Ramadan changes are announced locally. Use the installed IANA rules when available.
    try {
      if (moroccoClock === undefined) moroccoClock = new Intl.DateTimeFormat('en-GB', {
        timeZone: ZONES.MA.iana, hour: '2-digit', minute: '2-digit', hour12: false
      });
      if (moroccoClock) {
        var fields = {}, date = new Date(ms);
        moroccoClock.formatToParts(date).forEach(function (p) { fields[p.type] = Number(p.value); });
        var delta = (fields.hour - date.getUTCHours()) * 60 + fields.minute - date.getUTCMinutes();
        if (isFinite(delta)) return (delta + 2160) % 1440 - 720;
      }
    } catch (e) { moroccoClock = null; }
    return -new Date(ms).getTimezoneOffset();
  }

  /** Minutes east of UTC for a zone code at a moment. */
  function zoneOffset(zone, ms) {
    if (zone === 'MA') return moroccoOffset(ms);
    var z = ZONES[zone] || ZONES.EG;
    if (!z.dst) return z.std;
    var r = dstRange(z.dst, new Date(ms).getUTCFullYear(), z.std);
    // A southern summer runs over the new year: from this year's start, or until this year's end.
    var summer = r[0] < r[1] ? ms >= r[0] && ms < r[1] : ms >= r[0] || ms < r[1];
    return summer ? z.std + 60 : z.std;
  }

  /** The engine's time zone name, '' when it has none to tell. */
  function deviceZoneName() {
    try { return new Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; }
  }

  /**
   * Whether the engine runs in a real local time zone. This LG's own zone was UTC ("Etc/GMT-0") until it was set,
   * and then the page and the service saw UTC too.
   */
  function deviceHasZone() {
    var name = deviceZoneName();
    if (name && /^(Etc\/)?(UTC|UCT|GMT|Universal|Zulu|Greenwich)([-+]?0)?$/i.test(name)) return false;
    if (name) return true;
    return new Date().getTimezoneOffset() !== 0 || new Date(Date.UTC(new Date().getUTCFullYear(), 6, 1)).getTimezoneOffset() !== 0;
  }

  /** The IANA zones of the cities' zones (Jerusalem as Palestine, as the city list has it). */
  var IANA = {
    'Africa/Cairo': 'EG', 'Egypt': 'EG', 'Africa/Casablanca': 'MA', 'Africa/Algiers': 'DZ', 'Africa/Tunis': 'TN',
    'Africa/Tripoli': 'LY', 'Africa/Khartoum': 'SD', 'Asia/Riyadh': 'SA', 'Asia/Dubai': 'AE', 'Asia/Kuwait': 'KW', 'Asia/Qatar': 'QA',
    'Asia/Amman': 'JO', 'Asia/Hebron': 'PS', 'Asia/Gaza': 'PS', 'Asia/Jerusalem': 'PS', 'Asia/Tel_Aviv': 'PS',
    'Israel': 'PS', 'Asia/Beirut': 'LB', 'Asia/Damascus': 'SY', 'Asia/Baghdad': 'IQ', 'Asia/Bahrain': 'BH',
    'Asia/Muscat': 'OM', 'Asia/Aden': 'YE',
    'America/New_York': 'ET', 'US/Eastern': 'ET', 'America/Toronto': 'ET', 'Canada/Eastern': 'ET',
    'America/Chicago': 'CT', 'US/Central': 'CT', 'America/Los_Angeles': 'PT', 'US/Pacific': 'PT',
    'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Asia/Karachi': 'PK', 'Asia/Dhaka': 'BD', 'Asia/Dacca': 'BD',
    'Asia/Colombo': 'LK', 'Indian/Maldives': 'MV', 'Asia/Jakarta': 'ID', 'Asia/Pontianak': 'ID',
    'Asia/Makassar': 'IDC', 'Asia/Ujung_Pandang': 'IDC', 'Asia/Jayapura': 'IDE', 'Asia/Kuala_Lumpur': 'MY',
    'Asia/Singapore': 'SG', 'Singapore': 'SG', 'Asia/Brunei': 'BN', 'Asia/Bangkok': 'TH', 'Asia/Tokyo': 'JP',
    'Japan': 'JP', 'Asia/Seoul': 'KR', 'Europe/Istanbul': 'TR', 'Asia/Istanbul': 'TR', 'Turkey': 'TR',
    'Europe/London': 'GB', 'Europe/Paris': 'CE', 'Europe/Berlin': 'CE', 'Europe/Amsterdam': 'CE',
    'Europe/Brussels': 'CE', 'Europe/Vienna': 'CE', 'Europe/Zurich': 'CE', 'Europe/Rome': 'CE', 'Europe/Madrid': 'CE',
    'Europe/Sarajevo': 'CE', 'Africa/Nairobi': 'KE', 'Africa/Lagos': 'NG', 'Africa/Johannesburg': 'ZA',
    'Australia/Sydney': 'AU', 'Australia/Melbourne': 'AU', 'Pacific/Auckland': 'NZ',
    'Asia/Shanghai': 'CN', 'Asia/Hong_Kong': 'HK', 'Europe/Moscow': 'RU', 'Asia/Tashkent': 'UZ',
    'Asia/Almaty': 'KZ', 'Asia/Baku': 'AZ', 'Asia/Bishkek': 'KG', 'Asia/Tehran': 'IR', 'Asia/Kabul': 'AF',
    'Africa/Dakar': 'SN', 'Africa/Dar_es_Salaam': 'TZ', 'Africa/Mogadishu': 'SO', 'Africa/Addis_Ababa': 'ETH',
    'Africa/Accra': 'GH', 'America/Sao_Paulo': 'BR', 'America/Argentina/Buenos_Aires': 'AR', 'America/Buenos_Aires': 'AR',
    'America/Mexico_City': 'MX', 'America/Bogota': 'CO', 'America/Vancouver': 'BC', 'Canada/Pacific': 'BC',
    'America/Detroit': 'ET', 'America/Montreal': 'ET'
  };

  /**
   * The clock for a city on this device: the city's own rules (ZONES, current to 2026), whatever the TV says. This
   * LG first had no zone (UTC), then a fixed "GMT+3:00" (LG lists no zone for Palestine), which won't move to +2 in
   * the winter; a named zone can be years old in Chromium 68, Node 8 and the firmware. Only a TV set to a named
   * zone of another country keeps its own, as Android does: then the viewer lives by the clock the TV shows.
   * Every time is a UTC moment shifted by the chosen offset, so the TV's own offset is never added twice.
   */
  function clockFor(city) {
    var name = deviceZoneName();
    var named = /^[A-Za-z]+\/[A-Za-z_\-]+(\/[A-Za-z_\-]+)?$/.test(name) && !/^Etc\//.test(name);
    var other = named && deviceHasZone() && IANA[name] !== city.zone;
    return new Clock(city, other);
  }

  /**
   * A clock for a city: the TV's own time zone when it has one; when the TV says UTC (no zone set), the city's.
   * Its wall() gives the local wall time of a moment as UTC fields of a shifted Date.
   */
  function Clock(city, device) {
    this.city = city;
    // true (or a non-zero offset, as older callers pass): the device's own zone; else the city's.
    this.useDevice = device === true || (typeof device === 'number' && device !== 0);
  }
  Clock.prototype.offset = function (ms) {
    if (this.useDevice) return -new Date(ms).getTimezoneOffset();
    return zoneOffset(this.city.zone, ms);
  };
  /** A Date whose UTC fields are the local wall time of ms. */
  Clock.prototype.wall = function (ms) {
    return new Date(ms + this.offset(ms) * 60000);
  };
  /** UTC ms of local midnight that starts the local day containing ms, plus `days`. */
  Clock.prototype.dayStart = function (ms, days) {
    var w = this.wall(ms);
    var guess = Date.UTC(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate() + (days || 0));
    return guess - this.offset(guess) * 60000;
  };

  // ---------------------------------------------------------------- calculation

  function params(method, madhab) {
    var p;
    if (method === 'OMAN_AWQAF') {
      // Oman's Ministry of Awqaf publishes no parameters; these were fitted to its own timetable
      // (mara.gov.om/arabic/calendar_page1.asp): every prayer within about two minutes across 2026.
      p = new adhan.CalculationParameters('Other', 18, 18);
      p.methodAdjustments = { fajr: 0, sunrise: 0, dhuhr: 5, asr: 5, maghrib: 5, isha: 0 };
    } else if (method === 'DIYANET') {
      // Turkish Presidency of Religious Affairs.
      p = new adhan.CalculationParameters('Other', 18, 17);
    } else if (method === 'TEHRAN') {
      // Institute of Geophysics, University of Tehran.
      p = new adhan.CalculationParameters('Other', 17.7, 14);
    } else p = adhan.CalculationMethod[JS_NAME[method] || JS_NAME.EGYPTIAN]();
    p.madhab = madhab === 'hanafi' ? adhan.Madhab.Hanafi : adhan.Madhab.Shafi;
    // adhan-java 1.2.1 rounds every method to the nearest minute (adhan-js rounds Singapore up).
    p.rounding = adhan.Rounding.Nearest;
    return p;
  }

  var hijriFmt;
  /**
   * Umm al-Qura month lengths, 1446 to 1500 AH (7 July 2024 to 16 November 2077): one number a year, bit 0 = Muharram,
   * set for a 30-day month. Built in, so the page, the LG service (Node 8 has no Islamic calendars) and older TV
   * browsers agree on Ramadan, Eid and the Umm al-Qura Isha. Two sources confirm 1446 to 1450. Later years follow
   * the calendar in today's browsers and Android: check them against the published one before May 2029.
   */
  var UQ_YEAR = 1446, UQ_FIRST_DAY = 19911; // 1 Muharram 1446, in days since 1970-01-01
  var UQ_MONTHS = [
    622, 1373, 2778, 1748, 1701, 2855, 2637, 1197, 1389, 2906, 1876, 3913, 3730, 3366, 2646, 854, 1717, 2986, 2962,
    2853, 1675, 2715, 1370, 2778, 1460, 3497, 2898, 2714, 1334, 630, 1397, 2802, 1748, 1705, 1365, 685, 1213, 2490,
    1396, 2921, 2898, 2709, 1325, 2653, 1242, 2777, 1714, 3733, 3626, 3222, 2350, 2733, 1386, 3429, 3402
  ];
  function builtInHijri(days) {
    var left = days - UQ_FIRST_DAY;
    if (!(left >= 0)) return null;
    for (var i = 0; i < UQ_MONTHS.length; i++) {
      for (var mo = 0; mo < 12; mo++) {
        var length = 29 + (UQ_MONTHS[i] >> mo & 1);
        if (left < length) return { day: left + 1, month: mo, year: UQ_YEAR + i };
        left -= length;
      }
    }
    return null;
  }
  /**
   * The Umm al-Qura date of a calendar day (month 0-based; the day may run past the month's end):
   * {day, month (0 = Muharram), year}. Outside the built-in years it comes from the engine's own calendar, or from
   * the tabular (Kuwaiti) one where the engine has none, up to two days off.
   */
  function hijriOf(y, m, d) {
    var known = builtInHijri(Math.floor(Date.UTC(y, m, d) / 86400000));
    if (known) return known;
    try {
      if (hijriFmt === undefined) {
        var fmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { timeZone: 'UTC', day: 'numeric', month: 'numeric', year: 'numeric' });
        // Small ICU builds may silently substitute the Gregorian calendar.
        hijriFmt = /^islamic/.test(fmt.resolvedOptions().calendar) ? fmt : null;
      }
      if (hijriFmt) {
        var o = {};
        hijriFmt.formatToParts(new Date(Date.UTC(y, m, d, 12))).forEach(function (p) { o[p.type] = parseInt(p.value, 10); });
        if (o.month) return { day: o.day, month: o.month - 1, year: o.year };
      }
    } catch (e) { hijriFmt = null; }
    var jd = Math.floor(Date.UTC(y, m, d) / 86400000) + 2440588;
    var l = jd - 1948440 + 10632, n = Math.floor((l - 1) / 10631);
    l = l - 10631 * n + 354;
    var j = Math.floor((10985 - l) / 5316) * Math.floor((50 * l) / 17719) + Math.floor(l / 5670) * Math.floor((43 * l) / 15238);
    l = l - Math.floor((30 - j) / 15) * Math.floor((17719 * j) / 50) - Math.floor(j / 16) * Math.floor((15238 * j) / 43) + 29;
    var mo = Math.floor((24 * l) / 709);
    return { day: l - Math.floor((709 * mo) / 24), month: mo - 1, year: 30 * n + j - 30 };
  }
  /** The Umm al-Qura month, 1–12. */
  function hijriMonth(y, m, d) {
    return hijriOf(y, m, d).month + 1;
  }

  // ---------------------------------------------------------------- voluntary fasts (Afnon's Fasts.java)

  /**
   * Kinds; each but Thursday has its switch bit, and Thursday shares Monday's: one switch deliberately controls
   * both weekly fasts together (fastKind below), so its label must say so — "Mondays & Thursdays".
   */
  var WHITE_DAYS = 0, DHUL_HIJJAH = 1, ARAFAH = 2, TASUA = 3, ASHURA = 4, SHAWWAL = 5, MONDAY = 6, THURSDAY = 7;
  var FAST_SWITCHES = 7;
  /**
   * Each switch's label for a toggle, [Arabic, English], by switch bit (0 … FAST_SWITCHES - 1). The MONDAY bit
   * also brings Thursday, so it is labelled as the pair; no switch exists for THURSDAY on its own.
   */
  var FAST_LABELS = [
    ['الأيام البيض (١٣–١٥)', 'White Days (13–15)'],
    ['العشر من ذي الحجة', 'First 9 days of Dhul-Hijjah'],
    ['يوم عرفة', 'Day of Arafah'],
    ['تاسوعاء', "Tasu'a (9 Muharram)"],
    ['عاشوراء', 'Ashura (10 Muharram)'],
    ['ستّ من شوال', 'Six days of Shawwal'],
    ['الإثنين والخميس', 'Mondays & Thursdays']
  ];
  /** A switch's toggle label: Arabic for 'ar' and the other RTL Arabic-script UIs (ur, fa), else English. */
  function fastSwitchLabel(bit, lang) {
    var row = FAST_LABELS[bit === THURSDAY ? MONDAY : bit];
    if (!row) return '';
    return (lang === 'ar' || lang === 'ur' || lang === 'fa') ? row[0] : row[1];
  }
  /** All on, Monday and Thursday too (the user's choice, 2026-11-25; Afnon leaves those two off). */
  var FAST_DEFAULT = 127;
  /** A fast's card comes this long after each prayer's time, so the call and the prayer come first. */
  var FAST_AFTER_PRAYER_MS = 10 * 60000;
  /** The five prayers whose time brings a fast's card (Sunrise is not one). */
  var FAST_PRAYERS = [FAJR, DHUHR, ASR, MAGHRIB, ISHA];
  var MUHARRAM = 0, SHABAN = 7, RAMADAN = 8, SHAWWAL_M = 9, DHU_AL_HIJJAH = 11;

  function on(bits, kind) { return (bits & (1 << kind)) !== 0; }
  /**
   * The fast on this Hijri date (month 0-based) and weekday (0 = Sunday) among the switched-on bits; -1 if none. No
   * reminder for Eid, the Days of Tashriq, Ramadan or the day of doubt.
   */
  function fastKind(month, day, weekday, bits) {
    if (month === RAMADAN) return -1;
    if (month === SHAWWAL_M && day === 1) return -1;
    if (month === DHU_AL_HIJJAH && day >= 10 && day <= 13) return -1;
    if (month === SHABAN && day >= 29) return -1;
    if (month === DHU_AL_HIJJAH && day === 9 && on(bits, ARAFAH)) return ARAFAH;
    if (month === MUHARRAM && day === 10 && on(bits, ASHURA)) return ASHURA;
    // Fasting the 9th with Ashura is the Sunnah, so the Ashura switch brings Tasu'a's evening too.
    if (month === MUHARRAM && day === 9 && (on(bits, TASUA) || on(bits, ASHURA))) return TASUA;
    if (month === DHU_AL_HIJJAH && day <= 8 && on(bits, DHUL_HIJJAH)) return DHUL_HIJJAH;
    // Once, the evening before the first day they can be fasted, not every night of the month.
    if (month === SHAWWAL_M && day === 2 && on(bits, SHAWWAL)) return SHAWWAL;
    if (day >= 13 && day <= 15 && on(bits, WHITE_DAYS)) return WHITE_DAYS;
    // One switch, both days ("Mondays & Thursdays", FAST_LABELS): Thursday reads Monday's bit on purpose.
    if (weekday === 1 && on(bits, MONDAY)) return MONDAY;
    if (weekday === 4 && on(bits, MONDAY)) return THURSDAY;
    return -1;
  }
  /**
   * The latest of the five prayers whose time was FAST_AFTER_PRAYER_MS ago or more (an index), or -1. times are the
   * day's moments; after Isha its Fajr may be tomorrow's, so Isha's slot lasts until midnight.
   */
  function fastSlot(times, nowMs) {
    for (var i = FAST_PRAYERS.length - 1; i >= 0; i--) {
      var p = FAST_PRAYERS[i];
      if (times[p] + FAST_AFTER_PRAYER_MS <= nowMs) return p;
    }
    return -1;
  }
  /**
   * A fast as its card, Home's chip and the dim screen show it: the fast's Hijri date and weekday (0 = Sunday), and
   * whether it is also a Monday or Thursday (one fast, both intentions; whatever that switch says). key is its
   * Hijri date; slotKey the date and the prayer ("eve" for the quiet ones, "today" before its Fajr).
   */
  function fastInfo(kind, h, weekday, slot) {
    var key = h.year + '-' + h.month + '-' + h.day;
    return {
      kind: kind, day: h.day, month: h.month, year: h.year, weekday: weekday,
      also: !fastQuiet(kind) && (weekday === 1 || weekday === 4),
      key: key, slotKey: key + ':' + slot
    };
  }
  /**
   * Afnon's Fasts.next: the fast of the calendar day after this moment's, if its card is due after prayer slot (a
   * fastSlot), or null. Each of the five prayers before its suhoor brings one: Fajr, Dhuhr and Asr of the day
   * before, then Maghrib and Isha of its evening, so the second White Day's start after Fajr of the first. Monday
   * and Thursday are quiet: once, after Maghrib. hijriAdjust is Settings' ±days.
   */
  function fastDue(clock, moment, slot, hijriAdjust, bits) {
    if (slot < 0) return null;
    var w = clock.wall(moment);
    var h = hijriOf(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate() + 1 + (hijriAdjust | 0));
    var weekday = (w.getUTCDay() + 1) % 7, kind = fastKind(h.month, h.day, weekday, bits);
    if (kind < 0) return null;
    if (fastQuiet(kind)) return slot >= MAGHRIB ? fastInfo(kind, h, weekday, 'eve') : null;
    return fastInfo(kind, h, weekday, String(slot));
  }
  /** Monday and Thursday: a smaller card, with no extra lines. */
  function fastQuiet(kind) { return kind === MONDAY || kind === THURSDAY; }
  /** The row of dots under the title: [how many, which is tomorrow (-1 none)], or null. */
  function fastDots(kind, hijriDay) {
    switch (kind) {
      case WHITE_DAYS: return [3, hijriDay - 13];
      case DHUL_HIJJAH: return [9, hijriDay - 1];
      case ARAFAH: return [9, 8];
      case TASUA: return [2, 0];
      case ASHURA: return [2, 1];
      case SHAWWAL: return [6, -1];
      default: return null;
    }
  }
  /** Each kind's [Hijri day, month], for the test hook. */
  var FAST_SAMPLE = [[13, 6], [3, 11], [9, 11], [9, 0], [10, 0], [2, 9], [20, 1], [23, 1]];

  /** Angles for Text.methodAngles: fajr, isha and the Isha interval in minutes (0 when by angle). */
  function angles(method) {
    var p = params(method, 'shafi');
    // plus: the minutes the method adds to Dhuhr, Asr and Maghrib (Oman), else 0.
    return { fajr: p.fajrAngle, isha: p.ishaAngle, interval: p.ishaInterval,
      plus: (p.methodAdjustments && p.methodAdjustments.dhuhr) | 0 };
  }

  /**
   * The six times (UTC ms) for a local calendar day y, m (0-based), d, as adhan-java's DateComponents does:
   * the calendar day only, whatever the engine's own zone. Whole minutes: where the high-latitude rule sets Fajr
   * or Isha (Manchester in June), adhan-js's rounding keeps half a second.
   */
  function times(lat, lng, method, madhab, y, m, d, adjust, hijriAdjust) {
    var p = params(method, madhab);
    // Minutes to add to each time (Fajr, Sunrise, Dhuhr, Asr, Maghrib, Isha), to match a mosque's timetable.
    if (adjust) {
      p.adjustments = { fajr: adjust[0] | 0, sunrise: adjust[1] | 0, dhuhr: adjust[2] | 0, asr: adjust[3] | 0,
        maghrib: adjust[4] | 0, isha: adjust[5] | 0 };
    }
    // Umm al-Qura's Isha is 2 hours after Maghrib in Ramadan, not 1½ (as Saudi Arabia's calendar has it, and
    // meypod/al-azan applies it). An evening belongs to the next Hijri day, so this starts with the first night
    // of Ramadan (the first tarawih) and ends before the night of Eid.
    if (method === 'UMM_AL_QURA' && hijriMonth(y, m, d + 1 + (hijriAdjust | 0)) === 9) p.ishaInterval = 120;
    var co = new adhan.Coordinates(lat, lng);
    // Where summer nights never get dark enough for Fajr's and Isha's angles (above 48°: London, Paris, Berlin…),
    // a seventh of the night after Maghrib and before sunrise, as al-azan does, close to the mosques' timetables;
    // adhan's default, the middle of the night, put both near 1 a.m. Below 48° nothing changes.
    p.highLatitudeRule = adhan.HighLatitudeRule.recommended(co);
    var t = new adhan.PrayerTimes(co, new Date(y, m, d, 12), p);
    return [t.fajr, t.sunrise, t.dhuhr, t.asr, t.maghrib, t.isha].map(function (x) {
      return Math.floor(x.getTime() / 60000) * 60000;
    });
  }

  /** The six times for the local day containing ms (+ days), in a clock's zone; s: { method, madhab, adjust }. */
  function timesFor(s, clock, ms, days) {
    var w = clock.wall(clock.dayStart(ms, days || 0) + 12 * 3600000);
    var city = clock.city;
    var result = times(city.lat, city.lng, s.method || city.method, s.madhab, w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate(),
      s.adjust, s.hijriAdjust);
    Object.defineProperty(result, 'clock', { value: clock });
    return result;
  }

  function getReligiousHijriDate(now, times, hijriAdjust, clock) {
    clock = clock || (times && times.clock);
    var w = clock ? clock.wall(+now) : new Date(+now - new Date(+now).getTimezoneOffset() * 60000);
    var sunset = times && (times[MAGHRIB] != null ? times[MAGHRIB] : times.maghrib);
    var advance = sunset != null && +now >= +sunset ? 1 : 0;
    return hijriOf(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate() + (hijriAdjust | 0) + advance);
  }

  function isPrayerDue(prayer, now, graceMs) {
    return !!prayer && isFinite(prayer.timeMs) && +now >= prayer.timeMs &&
      +now - prayer.timeMs <= (graceMs == null ? 300000 : graceMs);
  }

  // Keep the calculation day independent of the day the event fires on.
  function buildPrayerSchedule(settings, clock, now, graceMs, daysAhead) {
    var keys = ['fajr', '', 'dhuhr', 'asr', 'maghrib', 'isha'];
    var seen = {}, result = [];
    for (var day = -1; day <= (daysAhead == null ? 1 : daysAhead); day++) {
      var dayTimes = timesFor(settings, clock, +now, day);
      dayTimes.forEach(function (timeMs, index) {
        var key = keys[index], id = key + ':' + timeMs;
        if (!key || seen[id] || !isFinite(timeMs) || +now - timeMs > (graceMs == null ? 300000 : graceMs)) return;
        seen[id] = true;
        result.push({ key: key, index: index, day: day, timeMs: timeMs });
      });
    }
    return result.sort(function (a, b) { return a.timeMs - b.timeMs; });
  }

  function qibla(lat, lng) {
    return adhan.Qibla(new adhan.Coordinates(lat, lng));
  }

  var COMPASS_EN = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  var COMPASS_AR = ['شمال', 'شمال شرق', 'شرق', 'جنوب شرق', 'جنوب', 'جنوب غرب', 'غرب', 'شمال غرب'];
  /**
   * The Qibla bearing for display: degrees clockwise from true north (0–359, rounded) and its 8-point compass
   * name in English and Arabic. Within 50 km return only distance and nearMakkah. Invalid coordinates return null.
   */
  function qiblaInfo(lat, lng) {
    var la = Number(lat), lo = Number(lng);
    if (!isFinite(la) || !isFinite(lo)) return null;
    // City-level coordinates are too coarse for a reliable bearing near the Kaaba.
    var rad = Math.PI / 180, kaabaLat = 21.422487, kaabaLng = 39.826206;
    var dy = Math.sin((kaabaLat - la) * rad / 2), dx = Math.sin((kaabaLng - lo) * rad / 2);
    var a = dy * dy + Math.cos(la * rad) * Math.cos(kaabaLat * rad) * dx * dx;
    var km = 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
    if (km < 50) return { nearMakkah: true, distanceKm: km };
    var deg = Number(qibla(la, lo));
    if (!isFinite(deg)) return null;
    deg = ((deg % 360) + 360) % 360;
    var idx = Math.round(deg / 45) % 8;
    return { distanceKm: km, deg: deg, rounded: Math.round(deg) % 360, idx: idx, en: COMPASS_EN[idx], ar: COMPASS_AR[idx] };
  }

  /** Whether the moment falls on a Friday in the clock's zone. */
  function isFriday(clock, ms) {
    return clock.wall(ms).getUTCDay() === 5;
  }

  return {
    FAJR: FAJR, SUNRISE: SUNRISE, DHUHR: DHUHR, ASR: ASR, MAGHRIB: MAGHRIB, ISHA: ISHA,
    METHODS: METHODS, CITIES: CITIES, REGIONS: REGIONS, region: region, ZONES: ZONES, cityById: cityById,
    Clock: Clock, zoneOffset: zoneOffset,
    deviceHasZone: deviceHasZone, deviceZoneName: deviceZoneName, clockFor: clockFor,
    getReligiousHijriDate: getReligiousHijriDate, isPrayerDue: isPrayerDue, buildPrayerSchedule: buildPrayerSchedule,
    times: times, timesFor: timesFor, qibla: qibla, qiblaInfo: qiblaInfo, angles: angles, isFriday: isFriday, hijriOf: hijriOf,
    FAST_LABELS: FAST_LABELS, fastSwitchLabel: fastSwitchLabel,
    WHITE_DAYS: WHITE_DAYS, DHUL_HIJJAH: DHUL_HIJJAH, ARAFAH: ARAFAH, TASUA: TASUA, ASHURA: ASHURA,
    SHAWWAL_FAST: SHAWWAL, MONDAY: MONDAY, THURSDAY: THURSDAY, FAST_SWITCHES: FAST_SWITCHES, FAST_DEFAULT: FAST_DEFAULT,
    FAST_AFTER_PRAYER_MS: FAST_AFTER_PRAYER_MS, FAST_PRAYERS: FAST_PRAYERS, FAST_SAMPLE: FAST_SAMPLE,
    fastKind: fastKind, fastSlot: fastSlot, fastInfo: fastInfo, fastDue: fastDue, fastQuiet: fastQuiet, fastDots: fastDots
  };
});
