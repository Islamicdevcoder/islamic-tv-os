# Islamic TV OS privacy policy

**Applies to** the Chrome, Edge and Firefox Browser extensions (New Tab), Desktop app, Live Wallpaper, Web app (PWA), Android TV app and Android app (with built-in TV Remote).

Islamic TV OS has **no accounts, analytics, telemetry, advertising identifiers or tracking**. The project team collects no personal data through these apps. We do not sell data, build profiles or operate a cloud service for your settings.

## What stays on your devices

Prayer times are calculated **100% locally and offline** using the date, calculation method and selected city or coordinates. Bundled readings work offline once installed or cached. Your device can store settings, favorites, reading progress, custom sources, update preferences and cached content. The PWA first downloads its files from its web host.

The browser extensions declare `"permissions": []` and no host permissions. They replace the New Tab page and use its local storage. They do not read browsing history, other tabs or the contents of sites you visit.

## When a network connection is used

- Opening the Mushaf, translation or commentary can request public Quran pages, verse references and nearby pages directly from Hefz Moyaser or Quran.com. Playing audio, enabling an online prayer call or opening streams can contact the chosen provider. A provider can see which resource was requested.
- Opening the Scholars room can check `islamicdevcoder.github.io` on demand for updated scholar playlist catalogs and optional non-bundled scholar libraries, and `raw.githubusercontent.com` for the project's list of the latest videos. Pictures of the videos and series come from YouTube. No scholar catalog or video list request is sent at startup or on New Tab open; core bundled scholar data stays available offline, and the Live Wallpaper package makes no outbound requests.
- Weather is off by default in the New Tab extensions and requires an explicit opt-in toggle there. In other editions, weather can refresh automatically when enabled (at startup, on city changes and periodically). A weather request sends the default or selected city's coordinates, including custom coordinates if set, to [Open-Meteo](https://open-meteo.com/en/terms). Firefox declares this transmission as optional `locationInfo` under `data_collection_permissions`, with `required` set to `["none"]`. It does not request access to device geolocation. Prayer calculation works without weather.
- Opening external content can contact video, radio or other sites. Browser searches remain in your browser's address bar.
- Software stores, the PWA host and supported builds may check for updates automatically. Release checks can request public version information from GitHub. Downloads contact the relevant store, release host or paired TV.

These requests either go directly to providers or through your own TV companion. Providers receive ordinary connection details such as your IP address and may keep logs under their own policies. The team does not receive a copy of your reading or listening activity.

## Phones, TVs and the local network

The Android app's built-in TV Remote discovers compatible TVs on your local network and exchanges commands, settings and status with the TV companion. It can remember TV addresses, load controls and retrieve updates from the TV. Use a trusted network because local connections may use unencrypted HTTP. With your permission, the camera scans Pair TV QR codes locally and location helps set prayer coordinates on the TV. You can select a city and enter a TV address manually.

A paired companion can cache weather and public feeds automatically. If you configure smart-home integrations, your selected broker or webhook receives the enabled device and prayer events. Its retention settings apply separately.

## Your controls

Clear the app or browser site data to remove local preferences and caches. Remove saved settings on paired devices separately. Revoke camera or location access in Android settings. Restrict network access to use only installed offline features. There is no project account to delete.

For privacy questions, use the [project issue tracker](https://github.com/Islamicdevcoder/islamic-tv-os/issues). It is public. Omit personal information, precise locations and device details.
