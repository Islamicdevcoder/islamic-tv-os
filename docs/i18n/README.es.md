[English](../../README.md) · [العربية](../../README.ar.md) · [Français](./README.fr.md) · [Türkçe](./README.tr.md) · [اردو](./README.ur.md) · [Bahasa Indonesia](./README.id.md) · [বাংলা](./README.bn.md) · [Bahasa Melayu](./README.ms.md) · [Русский](./README.ru.md) · [Deutsch](./README.de.md) · [中文](./README.zh.md) · [Español](./README.es.md) · [فارسی](./README.fa.md) · [हिन्दी](./README.hi.md) · [Kiswahili](./README.sw.md)

# Islamic TV OS

**El Corán, los horarios de oración y la llamada a la oración (adhan) en la pantalla de inicio de tu televisor LG con webOS. Puedes seguir la recitación en pantalla o apagarla y controlar el audio desde tu móvil Android.**

[![Islamic TV OS v5.2.0](https://img.shields.io/badge/Islamic%20TV%20OS-v5.2.0-1B3554?style=for-the-badge)](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest)
[![Mando Android v1.4.5](https://img.shields.io/badge/Mando%20Android-v1.4.5-297342?style=for-the-badge)](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/Islamic-TV-Remote.apk)
[![Android TV APK v5.2.0](https://img.shields.io/badge/Android%20TV%20APK-v5.2.0-08665B?style=for-the-badge)](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/Islamic-TV-AndroidTV.apk)
[![Idiomas 15](https://img.shields.io/badge/Idiomas-15-264653?style=for-the-badge)](https://islamicdevcoder.github.io/islamic-tv-os/?demo=1&lang=es)
[![Licencia MIT](https://img.shields.io/badge/Licencia-MIT-8C641F?style=for-the-badge)](../../LICENSE)

> **[Probar la demo en español con un clic](https://islamicdevcoder.github.io/islamic-tv-os/?demo=1&lang=es)** La demo se adapta al móvil en vertical y a las pantallas panorámicas de PC y TV. Se abre en el navegador sin instalación ni acceso root.

[Paquete para TV y Android Remote v1.4.5](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest) · [Guía de configuración con IA](../../AI_SETUP_PROMPT.md) · [Arquitectura](../../ARCHITECTURE.md) · [Licencias y créditos](../../LICENSES.md) · [Licencia MIT](../../LICENSE)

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
| **Android TV / Google TV / Fire TV** | [APK v5.2.0](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/Islamic-TV-AndroidTV.apk) · Sin acceso root | D-Pad · Leanback · OTA (SHA-256) |
| **Demo en línea / PWA de escritorio sin conexión** | Cualquier Smart TV u ordenador con un navegador moderno | Consulta el mushaf de Medina sin conexión, oculta el texto para memorizarlo y accede al tafsir, las traducciones, los horarios de oración, las tarjetas de lectura, el panel de la mezquita, los adhkar y la radio coránica. |
| **Aplicación nativa de escritorio** | Windows / macOS / Linux ([Tauri v2](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest)) | Esta aplicación ligera se aloja en la bandeja del sistema, reproduce el adhan en segundo plano y envía notificaciones del sistema a la hora de rezar. Puede iniciarse al encender el equipo. `F11` activa el modo ambiente a pantalla completa. Minimizada, apenas usa la GPU. |
| **Extensión para pestañas nuevas** | Chrome / Edge / Firefox (`islamic-tv-extension-*.zip`, Manifest V3, sin permisos invasivos) | Cada pestaña nueva muestra un panel despejado con horarios de oración y lecturas. La discreta barra de búsqueda permite cambiar de buscador (`/` · Google / DuckDuckGo / Bing / Startpage). |
| **Fondo de escritorio animado** | [Lively Wallpaper](https://www.rocksdanister.com/lively/) (gratuito y de código abierto) o Wallpaper Engine (`islamic-tv-wallpaper.zip`) | Los horarios de oración permanecen visibles mientras se alternan aleyas y hadices. Cambia el tema, el idioma y la ciudad en tiempo real. |
| Versión completa para LG webOS | Televisor compatible con acceso root, Homebrew Channel, SSH y Glasshouse | Sustituir la pantalla de inicio, escuchar el adhan incluso al usar HDMI y ajustar la retroiluminación. |
| Mando para Android | Android 8.0 o posterior y el servicio Companion en un televisor de la misma red doméstica | Controlar el volumen, cambiar de entrada HDMI y sincronizar varios televisores. |

## Funciones de v5.2.0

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

1. **Prueba la versión web.** Abre [la demo](https://islamicdevcoder.github.io/islamic-tv-os/?demo=1&lang=es) en Chrome o Edge y pulsa **Install App (PWA)** para usarla sin conexión. También puedes previsualizar [la pestaña nueva](https://islamicdevcoder.github.io/islamic-tv-os/?newtab=1&lang=es) y [el fondo de escritorio](https://islamicdevcoder.github.io/islamic-tv-os/?wallpaper=1&lang=es). Para alojar tu propia copia, ejecuta con Python el [generador de la versión web](../../tools/build_standalone.py) y publica el contenido de `dist/standalone/` como sitio estático.
2. Descarga los paquetes listos para usar de la aplicación de escritorio, la extensión y el fondo animado desde [la última versión](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest). Windows `.exe` / `.msi` · macOS `.dmg` · Linux `.AppImage` / `.deb` · Chrome / Edge / Firefox `.zip` · Lively / Wallpaper Engine `.zip`
3. **Comprueba la compatibilidad.** Copia las [instrucciones de configuración](../../AI_SETUP_PROMPT.md) en tu asistente de programación con IA. Indica el modelo del televisor y la versión de webOS para que te guíe.
4. **Instala la versión completa en LG.** En el televisor con acceso root, configura [Homebrew Channel](https://github.com/webosbrew/webos-homebrew-channel), SSH y [Glasshouse](https://github.com/rorygallagher2024/glasshouse). En un ordenador con Python 3.9 o posterior y OpenSSH, ejecuta el [asistente de instalación](../../tools/setup.py). Introduce la dirección del televisor en la red local y elige `preflight`. Si la comprobación es satisfactoria, vuelve a ejecutar el asistente, elige `install` y activa `Custom Home`.
5. **Vincula el móvil.** Instala [Islamic-TV-Remote.apk](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/Islamic-TV-Remote.apk), conecta el teléfono a la misma red doméstica que el televisor y escanea el código QR de la pantalla.

## Privacidad, licencia y responsabilidad

Los ajustes, los PIN, las asignaciones de canales y los datos que se sincronizan entre televisores permanecen en la red doméstica. No hace falta una cuenta en la nube. YouTube, la información meteorológica, la radio por internet y la búsqueda de actualizaciones se conectan a servicios externos.

Islamic TV OS es un proyecto independiente de la comunidad, sin vinculación con LG Electronics ni respaldo oficial de la empresa. Se distribuye bajo la [licencia MIT](../../LICENSE), sin garantías. Obtener acceso root y sustituir la pantalla de inicio son decisiones que tomas bajo tu responsabilidad. Consulta las [fuentes y licencias de terceros](../../LICENSES.md).
