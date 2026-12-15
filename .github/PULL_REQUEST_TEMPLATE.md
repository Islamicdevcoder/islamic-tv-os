## Summary

<!-- Briefly explain what this PR changes and why. -->

## Surfaces Tested

- [ ] Browser Demo / Mobile PWA (`?demo=1`)
- [ ] Browser New Tab Extension (Chrome / Edge / Firefox)
- [ ] Native Desktop App (Windows / macOS / Linux)
- [ ] Live Desktop Wallpaper
- [ ] Android TV / Google TV / Fire TV APK
- [ ] LG webOS TV (No-Root `.ipk`)
- [ ] LG webOS TV (Rooted Glasshouse + Companion)
- [ ] Android Remote Companion
- [ ] Documentation / Store Kits only

## Verification Checklist

- [ ] **Syntax & builds pass:** Checked modified JS/Python/HTML/JSON/YAML files and ran `python tools/build_standalone.py` (when frontend or packaging changed).
- [ ] **Contrast & UI verified:** Ran `python tools/qa_contrast.py` (when CSS/themes changed) and confirmed zero `backdrop-filter` / `blur()` in TV CSS.
- [ ] **Privacy & zero-tracking preserved:** No new accounts, analytics, telemetry, external CDN fonts/scripts, or extension permissions (`"permissions": []`).
- [ ] **i18n & RTL checked:** Verified both English (`LTR`) and Arabic (`RTL`) layouts and updated relevant translations/docs.
- [ ] **Hygiene:** No personal information, private keystores, pairing PINs, or home IPs included.
