# Security Policy

## Supported Versions

Security fixes are released on the latest minor release line and distributed through GitHub Releases, store listings, and verified OTA updates.

| Version | Supported |
| --- | --- |
| `6.4.x` | Yes |
| `< 6.4.0` | No — please update to the latest `6.4.x` release |

## Reporting a Vulnerability

Please do **not** open a public GitHub issue for security vulnerabilities.

Instead, report vulnerabilities privately through [GitHub Security Advisories](https://github.com/Islamicdevcoder/islamic-tv-os/security/advisories/new). Include:

- Affected surface (LG companion, Android TV, unified Android phone app / TV Remote, desktop app, browser extension, or web/PWA)
- Exact version or commit hash
- Steps to reproduce and expected security impact
- Any suggested remediation, if known

You will receive an acknowledgment as soon as possible. Please avoid posting pairing PINs, private network addresses, or personal data in any public report.

## Security Boundaries & Design

Islamic TV OS is built to minimize attack surface and keep household data local:

- **LAN-only TV companion (`:8085`).** The optional LG webOS companion service is designed strictly for a trusted home network. Do not expose port `8085` to the public internet.
- **PIN authentication and loopback isolation.** Protected LAN requests to the companion require `X-Studio-Pin`. Wrong PINs trigger per-IP exponential back-off, and 10 wrong PINs from the network within 15 minutes freeze all network PIN checks for 15 minutes and show a notice on the TV. The TV's own loopback screens are never frozen. PINs are compared in constant time, and parent-PIN hashing runs asynchronously so floods cannot stall the service. Requests whose `Host` header is not an IP address, `localhost` or a local name are rejected to block DNS rebinding. Unauthenticated LAN responses omit both the pairing PIN and the Child Safe PIN (`safePin`). Sensitive launcher server-sent events (`remote-cmd`, `next-room`) are restricted to loopback connections.
- **Verified OTA updates (Ed25519 + SHA-256).**
  - On rooted LG webOS TVs, `server/ota.js` verifies `SHA256SUMS.txt` checksums and a valid Ed25519 signature over `update-manifest.json` (`update-manifest.json.sig`) before staging updates. The public key is pinned in `server/ota.js` from v6.3.2 on, and the release workflow refuses to publish unless the signing key matches that pin. Releases up to v6.3.1 shipped without a signature. A separate restart watcher restores the previous companion automatically if the post-update health check fails.
  - On Android TV, the built-in updater verifies `SHA256SUMS.txt`, package ID, version, and signing certificate before handing the APK to the Android package installer for user confirmation.
- **Zero-permission Manifest V3 browser extensions.** Chrome, Edge, and Firefox New Tab packages declare `"permissions": []` and zero host permissions, ship zero inline scripts, leave weather off by default, and keep web search in the browser's native address bar.
- **Non-rooted TV options first.** Standalone LG webOS (`.ipk`), Android TV / Google TV / Fire TV APK, desktop installers, and the offline PWA require zero root access. Rooted LG Glasshouse deployment is optional and user-initiated.
- **Zero tracking.** There are no user accounts, analytics, telemetry beacons, or cloud-synced personal profiles. See the [Privacy Policy](docs/stores/PRIVACY_POLICY.md) for network request details.
