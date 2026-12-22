[English](../../README.md) · [العربية](../../README.ar.md) · [Français](./README.fr.md) · [Türkçe](./README.tr.md) · [اردو](./README.ur.md) · [Bahasa Indonesia](./README.id.md) · [বাংলা](./README.bn.md) · [Bahasa Melayu](./README.ms.md) · [Русский](./README.ru.md) · [Deutsch](./README.de.md) · [中文](./README.zh.md) · [Español](./README.es.md) · [فارسی](./README.fa.md) · [हिन्दी](./README.hi.md) · [Kiswahili](./README.sw.md)

# Islamic TV OS

Baca Al-Qur’an, lihat jadwal salat, dan dengarkan murottal di TV. Pada TV LG webOS yang kompatibel, Islamic TV OS dapat menggantikan layar utama. Layanan lokal di TV menghubungkannya dengan aplikasi remot Android.

[![Demo langsung ▶](https://img.shields.io/badge/Demo%20langsung-%E2%96%B6-13795B?style=for-the-badge)](https://islamicdevcoder.github.io/islamic-tv-os/?demo=1&lang=id)
[![Versi v6.4.0](https://img.shields.io/badge/Versi-v6.4.0-1B3554?style=for-the-badge)](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest)
[![Remot Android v6.4.0](https://img.shields.io/badge/Remot%20Android-v6.4.0-297342?style=for-the-badge)](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/Islamic-TV-Remote.apk)
[![Android TV APK v6.4.0](https://img.shields.io/badge/Android%20TV%20APK-v6.4.0-08665B?style=for-the-badge)](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/Islamic-TV-AndroidTV.apk)
![Bahasa 15](https://img.shields.io/badge/Bahasa-15-465880?style=for-the-badge)
![Kendali lokal 100%](https://img.shields.io/badge/Kendali%20lokal-100%25-08665B?style=for-the-badge)
[![Lisensi MIT](https://img.shields.io/badge/Lisensi-MIT-775511?style=for-the-badge)](../../LICENSE)

> **[Coba demo dengan sekali klik](https://islamicdevcoder.github.io/islamic-tv-os/?demo=1&lang=id)**
>
> Di peramban, tampilan demo menyesuaikan diri dengan layar ponsel dalam posisi tegak maupun layar lebar PC dan TV. Tanpa instalasi dan tanpa akses root. Pilih kartu bacaan lalu tekan **OK** untuk membuka layar penuh.

[![Pilih perangkat Anda →](https://img.shields.io/badge/Pilih%20perangkat%20Anda-%E2%86%92-126457?style=for-the-badge)](https://islamicdevcoder.github.io/islamic-tv-os/get.html)
[![Chrome Web Store LIVE](https://img.shields.io/badge/Chrome%20Web%20Store-LIVE-146C42?style=for-the-badge)](https://chromewebstore.google.com/detail/fckijnloohonggkipfeedfcclibfapma)
[![Microsoft Edge Add-ons LIVE](https://img.shields.io/badge/Microsoft%20Edge%20Add--ons-LIVE-096692?style=for-the-badge)](https://microsoftedge.microsoft.com/addons/detail/meellfgjfakonbkdioggenanbgbdkonc)
[![macOS Homebrew Tap LIVE](https://img.shields.io/badge/macOS%20Homebrew%20Tap-LIVE-795016?style=for-the-badge)](https://github.com/Islamicdevcoder/homebrew-tap)

macOS (Apple Silicon) · `brew install --cask islamicdevcoder/tap/islamic-tv-os`

> **[Siapkan TV dari awal dengan bantuan AI](../../AI_SETUP_PROMPT.md)**
>
> Salin petunjuk berbahasa Inggris atau Arab ke Claude Code, Codex, atau Cursor di folder proyek. Asisten memeriksa model TV dan versi webOS, memandu Anda memilih mode mandiri atau menyiapkan root dan Glasshouse, lalu memasang dan menguji sistem. Anda juga bisa mengatur ulang tombol remot, memasang YouTube bebas iklan, memilih muazin, dan menyinkronkan beberapa TV.

## Video pengenalan · 2 menit 52 detik · Tanpa musik

https://github.com/user-attachments/assets/0939e22a-9741-4ccb-81b7-e089bf52b977

[Unduh video lengkap 1080p (34 MB)](https://github.com/Islamicdevcoder/islamic-tv-os/releases/download/v5.0.0/Islamic-TV-OS-Showcase-Final-Web.mp4) · [Rilis terbaru dan paket TV](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest)

## Tampilan aplikasi

| Layar TV | Bacaan dan kendali |
|:---:|:---:|
| ![Beranda dengan waktu salat berikutnya](../../docs/gallery/01-home-sanctuary.webp)<br>**Lihat sisa waktu menuju salat** | ![Mushaf dan panel tafsir](../../docs/gallery/02-mushaf-tafsir.webp)<br>**Baca ayat beserta tafsirnya** |
| ![Pilihan buku dan bacaan layar penuh](../../docs/gallery/03-reading-10books.webp)<br>**Pilih dari 10 buku dan kumpulan bacaan** | ![Papan masjid dan penghitung zikir](../../docs/gallery/04-masjid-dhikr.webp)<br>**Tampilkan jadwal atau fokus pada satu zikir** |
| ![Pilihan tema dan bahasa](../../docs/gallery/05-themes-languages.webp)<br>**Atur tampilan untuk keluarga** | ![Remot di ponsel Android](../../docs/gallery/06-android-remote.webp)<br>**Kendalikan TV dari ponsel** |

## Cara menggunakan Islamic TV OS

| Pilihan | Kebutuhan | Fitur |
|---|---|---|
| **Android TV / Google TV / Fire TV** | [APK v6.4.0](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/Islamic-TV-AndroidTV.apk) · Tanpa root | D-Pad · Leanback · OTA (SHA-256) |
| **Demo langsung / PWA desktop luring** | Peramban modern di Smart TV, komputer, atau tablet. Tanpa root. | Mushaf 604 halaman, teks tersembunyi untuk hafalan, tafsir dan terjemahan, 15 bahasa, jadwal 263 kota, 851 kartu dari 10 buku, papan masjid, zikir, dan radio Al-Qur’an. |
| **Aplikasi desktop native** | Windows / macOS / Linux ([Tauri v2](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest)) | Aplikasi ringan ini berjalan di baki sistem, memutar azan di latar belakang, dan mengirim notifikasi waktu salat melalui sistem operasi. Aplikasi bisa berjalan saat komputer dinyalakan. Tekan `F11` untuk mode ambien layar penuh. Saat diminimalkan, penggunaan GPU hampir nol. |
| **Ekstensi tab baru** | Chrome / Edge / Firefox (`islamic-tv-extension-*.zip`, Manifest V3, tanpa izin apa pun) | Setiap tab baru menampilkan jadwal salat dan bacaan dalam tata letak yang tenang, sementara pencarian tetap berada di bilah alamat bawaan browser (tidak memerlukan izin apa pun). |
| **Wallpaper desktop dinamis** | [Lively Wallpaper](https://www.rocksdanister.com/lively/) (gratis dan bersumber terbuka) atau Wallpaper Engine (`islamic-tv-wallpaper.zip`) | Jadwal salat tetap terlihat saat ayat dan hadis berganti. Ubah tema, bahasa, dan kota secara langsung. |
| **LG webOS (Tanpa root `.ipk`)** | Developer Mode atau [webOS Homebrew Channel](https://github.com/webosbrew/webos-homebrew-channel) | Baca dan lihat waktu salat secara luring di aplikasi mandiri. Layar utama LG tetap seperti semula. |
| **LG webOS dengan root** | Firmware yang kompatibel, Homebrew Channel, SSH, dan Glasshouse. | Semua fitur di atas ditambah penggantian layar utama, azan saat menonton HDMI, siaran TV atau YouTube, peredupan lampu latar, pemadaman panel, siaran satelit tanpa internet, pengaturan tombol fisik, serta penyimpanan luring. |
| **Remot Android v6.4.0** | Android 8.0 ke atas dan TV dengan layanan pendamping di jaringan rumah yang sama. Tanpa inframerah. | Pasangkan lewat kode QR, atur volume dan pemutaran, bangunkan TV dari siaga, kelola konten, dan sinkronkan beberapa TV. |

## Baru di v6.4.0 · yang berfungsi tanpa internet

- **Satu aplikasi Android.** `Islamic-TV-Remote.apk` kini menjadi aplikasi lengkap untuk ponsel Anda, dengan remot TV di dalamnya.
- **Bahasa Anda di mana-mana.** Kontrol Mushaf, navigasi perpustakaan ulama, nama kitab dan qari, serta pesan pemutaran tersedia dalam 15 bahasa. Teks Al-Qur'an, hadis, dan bacaan tetap berbahasa Arab.
- **Tanpa internet di semua edisi:** jadwal salat dan 10 kitab (di peramban setelah kunjungan pertama), serta file audio Al-Qur'an yang Anda tambahkan sendiri.
- **Aplikasi Android ponsel, juga tanpa internet:** teks Mushaf lengkap dan lima rekaman azan bawaan (Makkah, Madinah, Mesir, Al-Aqsa, dan Subuh). Tafsir dan tilawah daring memerlukan internet.
- **LG yang di-root dengan layanan pendamping, juga tanpa internet:** 604 halaman Mushaf dan tafsir setelah diunduh, setiap rekaman azan setelah unduhan pertamanya, audio USB, dan saluran satelit.
- **Selalu daring:** radio, siaran langsung, dan video ulama yang dibuka di YouTube; daftar serinya tetap bisa dijelajahi tanpa internet. Di peramban, aplikasi desktop, dan Android TV, rekaman azan, Mushaf, tafsir, dan tilawah juga dialirkan secara daring.

## Fitur utama

- **Audio Al-Qur’an lokal.** Pilih folder di komputer, PWA, atau Android TV, atau gunakan penyimpanan USB di LG webOS dengan akses root. Putar berkas MP3, M4A, dan OGG secara luring. Pemutar mencocokkan nomor `001`–`114` pada nama berkas dengan surah secara otomatis. Gunakan pengatur waktu tidur dan pengulangan untuk hafalan.
- **Mode Ramadan lengkap.** Volume alarm sahur meningkat perlahan. Kartu doa berbuka muncul otomatis saat Magrib. Buka juz untuk tarawih malam ini di mushaf dengan sekali ketuk dan pantau capaian bacaan harian untuk khatam dalam 30 hari.
- **Kiblat dan aksesibilitas.** Papan Masjid dan remot menunjukkan sudut kiblat yang tepat dalam derajat dari arah utara. Mode Sederhana memperbesar teks dan mengurangi animasi agar lansia lebih nyaman membaca.
- **Pembaruan OTA terverifikasi.** Satu tag rilis memulai penyiapan otomatis pembaruan untuk Chrome Web Store, Microsoft Edge Add-ons, Firefox AMO, webOS Homebrew Channel (`manifest.json`), Android TV APK, Android Phone & Remote APK (v6.4.0), macOS Homebrew Tap, dan WinGet. Pengajuan untuk Firefox AMO, webOS Homebrew, dan WinGet masih ditinjau. Perangkat mungkin meminta konfirmasi sebelum pemasangan.
- **Android TV, Google TV, dan Fire TV.** Pasang [`Islamic-TV-AndroidTV.apk`](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/Islamic-TV-AndroidTV.apk) tanpa root. Buka aplikasi dari banner Leanback dan gunakan tombol arah (D-Pad) pada remot. Seluruh 851 kartu dan perhitungan waktu salat tersedia luring. Pembaru OTA bawaan memverifikasi SHA-256 APK.
- **Pembaruan lintas platform.** Setelah pemasangan awal, satu ketukan di Mobile Studio memperbarui layar utama Glasshouse di LG, layanan pendamping, serta APK remot jika tersedia, tanpa PC atau SSH. TV memeriksa SHA-256 dan otomatis memulihkan layanan jika gagal dimulai ulang. Android Remote diperbarui melalui jaringan lokal. Versi desktop dan web memeriksa rilis baru. Service worker memperbarui PWA seluler secara otomatis.
- **[Home Assistant](../HOME_ASSISTANT.md) dan rumah pintar.** Layanan LG mendukung penemuan otomatis MQTT 3.1.1 tanpa dependensi tambahan. Gunakan webhook HTTP/HTTPS untuk memicu otomatisasi saat azan, peredupan malam, atau layar dimatikan.
- **PWA seluler luring.** Buka [demo](https://islamicdevcoder.github.io/islamic-tv-os/?demo=1&lang=id) di iOS atau Android dan pilih **Tambahkan ke Layar Utama**. Tata letaknya dirancang untuk layar ponsel dalam posisi tegak. Setelah tersimpan di cache, semua 10 buku (851 kartu) dan perhitungan waktu salat tersedia tanpa internet.
- **Perangkat publikasi.** Ekstensi tab baru untuk Chrome, Edge, dan Firefox tidak meminta izin apa pun (`permissions: []`). Lihat [daftar periksa publikasi](../stores/PUBLISHING_CHECKLIST.md), [kebijakan privasi](../stores/PRIVACY_POLICY.md), serta manifes dan panduan distribusi untuk [WinGet](../stores/winget/README.md), [Homebrew](../stores/homebrew/README.md), [webOS Homebrew](../stores/webosbrew/README.md), [Obtainium](../stores/obtainium/README.md) dan [IzzyOnDroid](../stores/izzyondroid/README.md).

### Membaca dengan nyaman dari sofa

Tekan **OK** pada kartu di beranda untuk membaca dalam layar penuh. Ukuran huruf menyesuaikan panjang teks dan tombol kontrol menghilang sendiri. Saring **851 kartu** berdasarkan [10 buku dan kumpulan sumber](../../app/assets/library/manifest.json), simpan favorit, atau sematkan satu kartu di beranda. Atur pergantian otomatis setiap **15–120 detik**. Pilih tampilan sesuai tema, warna kertas hangat, atau **Malam Tenang**. Beranda juga menampilkan cuaca dan kontrol audio tetap tersedia saat Anda berpindah bagian.

### Mengikuti waktu salat

Pilih dari **263 kota dan 13 metode perhitungan** atau kirim koordinat GPS dari Android. Jam menampilkan tanggal Hijriah dan Masehi, hitung mundur, pengingat Surah Al-Kahfi setiap Jumat, informasi Ramadan, dan takbir hari raya. **Papan masjid** menampilkan jadwal dalam layar penuh.

Di LG, layanan pendamping memperbarui jadwal azan tujuh hari meski Anda beralih ke sumber lain. Pilih muazin, atur azan per salat termasuk Subuh, tentukan jeda ikamah, dan nyalakan layar saat masuk waktu salat. Pemberitahuan muncul menjelang salat, disusul doa setelah azan (Sahih al-Bukhari 614).

### Menguji hafalan dan melanjutkan khatam

**Mushaf Madinah 604 halaman** riwayat Hafs menampilkan dua halaman berdampingan dan menyorot ayat yang dibaca. Ulangi ayat atau halaman, sembunyikan teks saat menyimak untuk menguji hafalan, lalu buka tafsir, terjemahan, atau mode malam. Lanjutkan bacaan di TV lain yang terhubung. Setelah memeriksa ruang kosong, layanan dapat menyimpan seluruh halaman dan *At-Tafsir al-Muyassar* untuk 6.236 ayat agar bisa dibaca luring.

### Memilih konten dari ponsel

Di **Pusat Konten**, tambahkan kanal YouTube ustaz melalui tautan, nama pengguna, atau ID. Sembunyikan atau tampilkan kembali saran, coba siaran radio Al-Qur’an, dan cadangkan daftar sebagai JSON. Cari saluran di penala TV berdasarkan nama atau nomor untuk menonton siaran satelit atau antena tanpa internet. Tersedia 50 zikir dalam enam kumpulan, termasuk zikir sebelum tidur dengan tampilan gelap dan penghitung tasbih melingkar untuk satu zikir.

### Mendengarkan dengan panel mati

Tombol **Apps** beralih antara mode normal, redup malam, dan panel mati. Lampu latar diredupkan dan tingkat sebelumnya disimpan. Audio tetap berjalan melalui `pulse-pcm`. Atur pewaktu tidur dalam menit atau **hingga akhir surah**. **Alexa** kembali ke beranda atau berpindah bagian. Kosongkan `apps` dan `alexa` di **Remote Keys** Glasshouse, lalu tetapkan tombol lain untuk aplikasi, siaran TV, atau kecerahan.

### Mengatur tampilan untuk keluarga

Panduan awal menyediakan **5 tema dan 15 bahasa** dengan dua arah penulisan. Mode sederhana memperbesar huruf untuk lansia. **PIN anak empat digit** membatasi akses ke aplikasi, masukan HDMI, dan saluran TV.

### Menjadikan Android sebagai remot

Aplikasi **v6.4.0** menggunakan Wi-Fi untuk tombol arah, bidang sentuh, angka, pilihan HDMI, dan tombol volume ponsel. PIN penyandingan muncul otomatis di layar TV. Aplikasi tetap mengenali TV meski alamat IP berubah karena DHCP. Bangunkan TV dengan satu ketukan melalui **Wake-on-LAN**. Sinkronkan tema, pengaturan, konten, dan progres khatam. Antarmuka dimuat dari TV dan pembaruan OTA untuk APK bertanda tangan tersedia lewat jaringan lokal.

## Mulai cepat

1. **LG webOS (Tanpa root)** · Pasang paket [`.ipk`](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest) melalui Developer Mode atau webOS Homebrew Channel jika sudah tersedia. Buka aplikasi dari layar utama LG dan coba tombol arah.
2. **Peramban.** Buka [demo](https://islamicdevcoder.github.io/islamic-tv-os/?demo=1&lang=id) di Chrome atau Edge dan klik **Install App (PWA)** untuk menggunakannya secara luring. Lihat juga pratinjau [tab baru](https://islamicdevcoder.github.io/islamic-tv-os/?newtab=1&lang=id) dan [wallpaper](https://islamicdevcoder.github.io/islamic-tv-os/?wallpaper=1&lang=id). Jalankan [skrip pembuat versi mandiri](../../tools/build_standalone.py) dengan Python dan sajikan `dist/standalone/` sebagai situs statis. [Pratinjau untuk pengembang](../../tools/preview.py) memerlukan Node.js. Versi mandiri bisa dijalankan tanpanya.
3. Unduh paket siap pakai untuk aplikasi desktop, ekstensi, dan wallpaper dari [rilis terbaru](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest). Windows `.exe` / `.msi` · macOS `.dmg` · Linux `.AppImage` / `.deb` · Chrome / Edge / Firefox `.zip` · Lively / Wallpaper Engine `.zip`

### Pengaturan opsional untuk LG dengan akses root dan Glasshouse

1. **TV LG.** Periksa firmware dengan [petunjuk AI](../../AI_SETUP_PROMPT.md). Pada TV dengan root, aktifkan SSH dan skrip awal dengan hak root di [webOS Homebrew Channel](https://github.com/webosbrew/webos-homebrew-channel), lalu pasang [Glasshouse](https://github.com/rorygallagher2024/glasshouse) di porta `8080`.
2. **Komputer.** Klon [repositori](https://github.com/Islamicdevcoder/islamic-tv-os) di komputer dengan Python 3.9 ke atas dan OpenSSH. Jalankan [panduan instalasi](../../tools/setup.py) dengan Python, masukkan alamat lokal TV atau alias SSH, lalu pilih `preflight`. Jalankan lagi dengan `install` dan aktifkan Custom Home. Gunakan [deploy.py](../../tools/deploy.py) untuk otomatisasi.
3. **Ponsel.** [Unduh APK](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/Islamic-TV-Remote.apk) dan pindai kode QR di TV atau buka `http://<TV_IP>:8085/customize` di peramban ponsel. Untuk [membuat APK sendiri](../../tools/build_android_apk.py), gunakan JDK 11 ke atas, Android SDK, dan variabel rahasia `ISLAMIC_TV_KS_PASS`.

Jika Anda mengklon proyek ke `C:\Projects\islamic-tv-os`, jalankan panduan berikut di Command Prompt Windows. Pilihan `install` mengganti peluncur di slot `own` pada Glasshouse. Pilih `uninstall` di alat yang sama untuk mengembalikan layar utama LG.

```bat
cd /d "C:\Projects\islamic-tv-os"
python tools/setup.py
```

## Privasi dan penghargaan

Kendali, pengaturan, PIN, dan sinkronisasi tetap berada di jaringan rumah tanpa akun cloud. Demo daring, cuaca, siaran internet, pemeriksaan pembaruan, dan unduhan memerlukan internet. Proyek independen ini tidak berafiliasi dengan LG Electronics. Periksa kompatibilitas terlebih dahulu. Risiko akses root dan penggantian layar utama menjadi tanggung jawab Anda.

[Arsitektur](../../ARCHITECTURE.md) · [Sumber dan penghargaan](../../LICENSES.md) · [Lisensi MIT](../../LICENSE)
