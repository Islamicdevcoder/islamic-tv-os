[English](../../README.md) · [العربية](../../README.ar.md) · [Français](./README.fr.md) · [Türkçe](./README.tr.md) · [اردو](./README.ur.md) · [Bahasa Indonesia](./README.id.md) · [বাংলা](./README.bn.md) · [Bahasa Melayu](./README.ms.md) · [Русский](./README.ru.md) · [Deutsch](./README.de.md) · [中文](./README.zh.md) · [Español](./README.es.md) · [فارسی](./README.fa.md) · [हिन्दी](./README.hi.md) · [Kiswahili](./README.sw.md)

# Islamic TV OS

**El Corán, los horarios de oración y la llamada a la oración (adhan) en la pantalla de inicio de tu televisor LG con webOS. Puedes seguir la recitación en pantalla o apagarla y controlar el audio desde tu móvil Android.**

[![Islamic TV OS v6.3.2](https://img.shields.io/badge/Islamic%20TV%20OS-v6.3.2-1B3554?style=for-the-badge)](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest)
[![Mando Android v6.3.2](https://img.shields.io/badge/Mando%20Android-v6.3.2-297342?style=for-the-badge)](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/Islamic-TV-Remote.apk)
[![Android TV APK v6.3.2](https://img.shields.io/badge/Android%20TV%20APK-v6.3.2-08665B?style=for-the-badge)](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/Islamic-TV-AndroidTV.apk)
[![Idiomas 15](https://img.shields.io/badge/Idiomas-15-264653?style=for-the-badge)](https://islamicdevcoder.github.io/islamic-tv-os/?demo=1&lang=es)
[![Licencia MIT](https://img.shields.io/badge/Licencia-MIT-8C641F?style=for-the-badge)](../../LICENSE)

> **[Probar la demo en español con un clic](https://islamicdevcoder.github.io/islamic-tv-os/?demo=1&lang=es)** La demo se adapta al móvil en vertical y a las pantallas panorámicas de PC y TV. Se abre en el navegador sin instalación ni acceso root.

[![Elige tu dispositivo →](https://img.shields.io/badge/Elige%20tu%20dispositivo-%E2%86%92-126457?style=for-the-badge)](https://islamicdevcoder.github.io/islamic-tv-os/get.html)
[![Chrome Web Store LIVE](https://img.shields.io/badge/Chrome%20Web%20Store-LIVE-146C42?style=for-the-badge)](https://chromewebstore.google.com/detail/fckijnloohonggkipfeedfcclibfapma)
[![Microsoft Edge Add-ons LIVE](https://img.shields.io/badge/Microsoft%20Edge%20Add--ons-LIVE-096692?style=for-the-badge)](https://microsoftedge.microsoft.com/addons/detail/meellfgjfakonbkdioggenanbgbdkonc)
[![macOS Homebrew Tap LIVE](https://img.shields.io/badge/macOS%20Homebrew%20Tap-LIVE-795016?style=for-the-badge)](https://github.com/Islamicdevcoder/homebrew-tap)

macOS (Apple Silicon) · `brew install --cask islamicdevcoder/tap/islamic-tv-os`

[Paquete para TV y Android Remote v6.3.2](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest) · [Guía de configuración con IA](../../AI_SETUP_PROMPT.md) · [Arquitectura](../../ARCHITECTURE.md) · [Licencias y créditos](../../LICENSES.md) · [Licencia MIT](../../LICENSE)

## Recorrido en vídeo de 2 min y 52 s · sin música

https://github.com/user-attachments/assets/0939e22a-9741-4ccb-81b7-e089bf52b977

[Descargar el vídeo en 1080p (34 MB)](https://github.com/Islamicdevcoder/islamic-tv-os/releases/download/v5.0.0/Islamic-TV-OS-Showcase-Final-Web.mp4) · [Ver la última versión](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest)

## Así se ve en el televisor y en el móvil

| En el televisor | Otras funciones |
| :---: | :---: |
| ![Próxima oración y tarjeta de lectura](../../docs/gallery/01-home-sanctuary.webp)<br>**Próxima oración y tarjeta de lectura** | ![Mushaf de Medina con tafsir](../../docs/gallery/02-mushaf-tafsir.webp)<br>**Mushaf de Medina con tafsir** |
| ![Lectura a pantalla completa y selección de libros](../../docs/gallery/03-reading-10books.webp)<br>**Lectura a pantalla completa y selección de libros** | ![Panel de la mezquita y contador de dhikr](../../docs/gallery/04-masjid-dhikr.webp)<br>**Panel de la mezquita y contador de dhikr** |
| ![Selección de tema e idioma](../../docs/gallery/05-themes-languages.webp)<br>**Selección de tema e idioma** | ![Mando para Android sin infrarrojos](../../docs/gallery/06-android-remote.webp)<br>**Mando para Android sin infrarrojos** |

## Cómo usar Islamic TV OS

| Modalidad | Qué necesitas | Qué puedes hacer |
| --- | --- | --- |
| **Android TV / Google TV / Fire TV** | [APK v6.3.2](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/Islamic-TV-AndroidTV.apk) · Sin acceso root | D-Pad · Leanback · OTA (SHA-256) |
| **Demo en línea / PWA de escritorio sin conexión** | Cualquier Smart TV u ordenador con un navegador moderno | Consulta el mushaf de Medina sin conexión, oculta el texto para memorizarlo y accede al tafsir, las traducciones, los horarios de oración, las tarjetas de lectura, el panel de la mezquita, los adhkar y la radio coránica. |
| **Aplicación nativa de escritorio** | Windows / macOS / Linux ([Tauri v2](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest)) | Esta aplicación ligera se aloja en la bandeja del sistema, reproduce el adhan en segundo plano y envía notificaciones del sistema a la hora de rezar. Puede iniciarse al encender el equipo. `F11` activa el modo ambiente a pantalla completa. Minimizada, apenas usa la GPU. |
| **Extensión para pestañas nuevas** | Chrome / Edge / Firefox (`islamic-tv-extension-*.zip`, Manifest V3, cero permisos) | Cada pestaña nueva muestra un panel despejado con horarios de oración y lecturas; la búsqueda permanece en la barra de direcciones nativa del navegador (no requiere permisos). |
| **Fondo de escritorio animado** | [Lively Wallpaper](https://www.rocksdanister.com/lively/) (gratuito y de código abierto) o Wallpaper Engine (`islamic-tv-wallpaper.zip`) | Los horarios de oración permanecen visibles mientras se alternan aleyas y hadices. Cambia el tema, el idioma y la ciudad en tiempo real. |
| **LG webOS (Sin root `.ipk`)** | Developer Mode o [webOS Homebrew Channel](https://github.com/webosbrew/webos-homebrew-channel) | Lee sin conexión y consulta los horarios de oración en una aplicación independiente. Conservas la pantalla de inicio de LG. |
| Versión completa para LG webOS | Televisor compatible con acceso root, Homebrew Channel, SSH y Glasshouse | Sustituir la pantalla de inicio, escuchar el adhan incluso al usar HDMI y ajustar la retroiluminación. |
| Mando para Android | Android 8.0 o posterior y el servicio Companion en un televisor de la misma red doméstica | Controlar el volumen, cambiar de entrada HDMI y sincronizar varios televisores. |

## Novedades de v6.3.2 · qué funciona sin internet

- **Una sola app para Android.** `Islamic-TV-Remote.apk` es ahora la app completa para tu móvil, con el mando del televisor integrado.
- **Tu idioma en todas partes.** Los controles del Mushaf, la navegación por las bibliotecas de los sabios, los nombres de libros y recitadores y los mensajes de reproducción están en 15 idiomas. El Corán, los hadices y los textos de lectura siguen en árabe.
- **Sin internet en todas las ediciones:** los horarios de oración y los 10 libros (en el navegador tras la primera visita), además de los archivos de audio del Corán que añadas tú.
- **App de Android para móvil, también sin internet:** el texto completo del Mushaf y cinco grabaciones del adhan integradas (La Meca, Medina, Egipto, Al-Aqsa y Fayr). El tafsir y las recitaciones en línea necesitan internet.
- **LG con root y el servicio complementario, también sin internet:** las 604 páginas del Mushaf y el tafsir una vez descargados, cada grabación del adhan tras su primera descarga, el audio por USB y los canales por satélite.
- **Siempre en línea:** la radio, las emisiones en directo y los vídeos de los sabios, que se abren en YouTube; las listas de series se pueden consultar sin conexión. En el navegador, la app de escritorio y Android TV, la grabación del adhan, el Mushaf, el tafsir y las recitaciones también se cargan en línea.

## Funciones principales

- **Audio local del Corán.** Elige una carpeta en el ordenador, la PWA o Android TV, o usa una memoria USB en LG webOS con root. Escucha archivos MP3, M4A y OGG sin conexión. El reproductor asigna cada archivo a su sura según la numeración `001`–`114` e incluye temporizador de apagado y repetición para memorizar (Hifz).
- **Modo Ramadán completo.** La alarma del suhur sube de volumen poco a poco. Al llegar el Magrib aparece automáticamente la tarjeta con la súplica del iftar. Abre con un toque el yuz de esta noche para el tarawih en el Mushaf y sigue tu ritmo diario para completar la lectura en 30 días.
- **Quibla y accesibilidad.** El panel de la mezquita y el mando muestran el rumbo exacto de la quibla en grados desde el norte. El modo sencillo amplía la letra y reduce las animaciones para las personas mayores.
- **Actualizaciones OTA verificadas.** Una sola etiqueta de versión inicia la preparación automática de actualizaciones para Chrome Web Store, Microsoft Edge Add-ons, Firefox AMO, webOS Homebrew Channel (`manifest.json`), Android TV APK, Android Phone & Remote APK (v6.3.2), macOS Homebrew Tap y WinGet. Las solicitudes de Firefox AMO, webOS Homebrew y WinGet siguen en revisión. El dispositivo puede pedirte que confirmes la instalación.
- **Android TV, Google TV y Fire TV.** Instala [`Islamic-TV-AndroidTV.apk`](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/Islamic-TV-AndroidTV.apk) sin acceso root. Abre la aplicación desde el banner de Leanback y usa la cruceta del mando (D-Pad). Las 851 fichas y el cálculo de los horarios de oración funcionan sin conexión. El actualizador OTA integrado comprueba la suma SHA-256 del APK.
- **Actualizaciones en todas las plataformas.** Tras la instalación inicial, con un toque en Mobile Studio actualizas el inicio de Glasshouse en LG, el servicio auxiliar y el APK del mando si está disponible, sin PC ni SSH. El televisor verifica las sumas SHA-256 y restaura el servicio automáticamente si falla el reinicio. Android Remote se actualiza por la red local. Las versiones de escritorio y web avisan de nuevas versiones. El service worker actualiza la PWA móvil automáticamente.
- **[Home Assistant](../HOME_ASSISTANT.md) y domótica.** El servicio de LG admite el descubrimiento automático por MQTT 3.1.1 sin dependencias adicionales. Usa webhooks HTTP/HTTPS para activar automatizaciones con el adhan, la atenuación nocturna o el apagado de la pantalla.
- **PWA móvil sin conexión.** Abre [la demo](https://islamicdevcoder.github.io/islamic-tv-os/?demo=1&lang=es) en iOS o Android y elige **Añadir a la pantalla de inicio**. La interfaz está diseñada para uso vertical. Una vez en caché, los 10 libros (851 fichas) y el cálculo de las oraciones funcionan sin conexión.
- **Kit de publicación.** Las extensiones de nueva pestaña para Chrome, Edge y Firefox no piden permisos (`permissions: []`). Consulta la [lista de comprobación](../stores/PUBLISHING_CHECKLIST.md), la [política de privacidad](../stores/PRIVACY_POLICY.md) y los manifiestos y recursos de distribución para [WinGet](../stores/winget/README.md), [Homebrew](../stores/homebrew/README.md), [webOS Homebrew](../stores/webosbrew/README.md), [Obtainium](../stores/obtainium/README.md) e [IzzyOnDroid](../stores/izzyondroid/README.md).

### Horarios de oración, adhan e iqama

Elige tu ciudad y el método de cálculo o envía las coordenadas GPS desde el móvil. El reloj indica cuánto falta para la próxima oración. Puedes elegir al almuédano y activar el adhan por separado para cada oración, incluida la del alba (fajr). Tras la llamada aparece la súplica y, si lo deseas, una cuenta atrás hasta la iqama. Los viernes verás un recordatorio para leer la sura de la Caverna (Al-Kahf). También hay avisos durante el Ramadán.

### Leer y memorizar el Corán

El mushaf de Medina, de 604 páginas y según la transmisión de Hafs, se abre a doble página. Cada aleya se ilumina al escucharla. Repite un pasaje, oculta el texto y recítalo de memoria. Puedes consultar la traducción o el tafsir y descargar las páginas y el comentario Al-Tafsir al-Muyassar para leer sin conexión.

### Lectura cómoda desde el sofá

Pulsa **OK** sobre una tarjeta para ampliar una aleya, un hadiz o una reflexión. El tamaño de la letra se adapta a la extensión del texto. Puedes consultar la fuente, guardar favoritos y fijar una tarjeta en la pantalla de inicio. Por la noche puedes oscurecer solo el fondo de lectura.

### Charlas, emisoras del Corán y dhikr

Desde el móvil puedes añadir los canales de YouTube de los estudiosos que sigues, incorporar emisiones públicas de radio coránica y ocultar lo que no quieras ver. El sintonizador del televisor recibe los canales por satélite sin consumir datos de internet. Un contador circular te ayuda a llevar la cuenta de las repeticiones durante el dhikr de la mañana y de la tarde.

### Escucha nocturna y uso en familia

En los televisores LG compatibles puedes atenuar la luz o apagar la pantalla mientras se sigue oyendo la recitación. Programa el temporizador por minutos o hasta el final de la sura. Hay un modo sencillo con letra grande y un PIN para restringir el acceso a aplicaciones, entradas y canales.

### Un mando para varias habitaciones

Las teclas de volumen del móvil regulan el sonido del televisor. El PIN de vinculación aparece automáticamente en el televisor. La app reconoce el televisor aunque cambie su dirección IP por DHCP. Con Wake-on-LAN puedes sacarlo del modo de espera con un toque. Vincula los televisores para sincronizar los temas, el contenido que añadas y el punto de lectura del Corán al cambiar de habitación.

## Primeros pasos

1. **LG webOS (Sin root)** · Instala el paquete [`.ipk`](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest) mediante el modo de desarrollador (Developer Mode) o webOS Homebrew Channel si ya lo tienes. Abre la aplicación desde el inicio de LG y prueba la cruceta.
2. **Prueba la versión web.** Abre [la demo](https://islamicdevcoder.github.io/islamic-tv-os/?demo=1&lang=es) en Chrome o Edge y pulsa **Install App (PWA)** para usarla sin conexión. También puedes previsualizar [la pestaña nueva](https://islamicdevcoder.github.io/islamic-tv-os/?newtab=1&lang=es) y [el fondo de escritorio](https://islamicdevcoder.github.io/islamic-tv-os/?wallpaper=1&lang=es). Para alojar tu propia copia, ejecuta con Python el [generador de la versión web](../../tools/build_standalone.py) y publica el contenido de `dist/standalone/` como sitio estático.
3. Descarga los paquetes listos para usar de la aplicación de escritorio, la extensión y el fondo animado desde [la última versión](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest). Windows `.exe` / `.msi` · macOS `.dmg` · Linux `.AppImage` / `.deb` · Chrome / Edge / Firefox `.zip` · Lively / Wallpaper Engine `.zip`

### Configuración opcional para LG con root y Glasshouse

1. **Comprueba la compatibilidad.** Copia las [instrucciones de configuración](../../AI_SETUP_PROMPT.md) en tu asistente de programación con IA. Indica el modelo del televisor y la versión de webOS para que te guíe.
2. **Instala la versión completa en LG.** En el televisor con acceso root, configura [Homebrew Channel](https://github.com/webosbrew/webos-homebrew-channel), SSH y [Glasshouse](https://github.com/rorygallagher2024/glasshouse). En un ordenador con Python 3.9 o posterior y OpenSSH, ejecuta el [asistente de instalación](../../tools/setup.py). Introduce la dirección del televisor en la red local y elige `preflight`. Si la comprobación es satisfactoria, vuelve a ejecutar el asistente, elige `install` y activa `Custom Home`.
3. **Vincula el móvil.** Instala [Islamic-TV-Remote.apk](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/Islamic-TV-Remote.apk), conecta el teléfono a la misma red doméstica que el televisor y escanea el código QR de la pantalla.

## Privacidad, licencia y responsabilidad

Los ajustes, los PIN, las asignaciones de canales y los datos que se sincronizan entre televisores permanecen en la red doméstica. No hace falta una cuenta en la nube. YouTube, la información meteorológica, la radio por internet y la búsqueda de actualizaciones se conectan a servicios externos.

Islamic TV OS es un proyecto independiente de la comunidad, sin vinculación con LG Electronics ni respaldo oficial de la empresa. Se distribuye bajo la [licencia MIT](../../LICENSE), sin garantías. Obtener acceso root y sustituir la pantalla de inicio son decisiones que tomas bajo tu responsabilidad. Consulta las [fuentes y licencias de terceros](../../LICENSES.md).
