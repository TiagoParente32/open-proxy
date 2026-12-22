# Changelog

What changed in each OpenProxy release. The release workflow writes each
entry from the "Release notes" section of the pull requests it ships, and
the app shows it in its "What's New" dialog after an update.

## 1.0.39 — 2026-12-22

- Brand the certificate pages with the OpenProxy logo and design ([#84](https://github.com/TiagoParente32/open-proxy/pull/84))

## 1.0.38 — 2026-12-22

- Serve openproxy-ca.crt from the QR link when the phone uses the proxy ([#83](https://github.com/TiagoParente32/open-proxy/pull/83))

## 1.0.37 — 2026-12-18

- Let rule groups nest inside other groups ([#81](https://github.com/TiagoParente32/open-proxy/pull/81))
- After an update, a **What's New** dialog shows what changed since the version you last used. You can open it any time from Help › What's New… ([#82](https://github.com/TiagoParente32/open-proxy/pull/82))
- Explain the firewall block and per-version Android certificate steps ([#80](https://github.com/TiagoParente32/open-proxy/pull/80))

## 1.0.36 — 2026-12-15

- Label the inspector actions and show long URLs in full ([#79](https://github.com/TiagoParente32/open-proxy/pull/79))

## 1.0.35 — 2026-12-11

- Add Map Local delay field, themed group picker, auto-closing groups ([#77](https://github.com/TiagoParente32/open-proxy/pull/77))
- Redesign the app with a macOS Liquid Glass look ([#78](https://github.com/TiagoParente32/open-proxy/pull/78))

## 1.0.34 — 2026-11-10

- Add colour-coded rule groups to Map Local, Map Remote and Breakpoints ([#74](https://github.com/TiagoParente32/open-proxy/pull/74))

## 1.0.33 — 2026-10-30

- Add rule search and resizable rule list to Map Local and Map Remote ([#71](https://github.com/TiagoParente32/open-proxy/pull/71))
- Let MCP agents switch proxy tools; auto-enable Map Local for mocks ([#72](https://github.com/TiagoParente32/open-proxy/pull/72))
- MCP: let agents list, edit, add, delete and reorder the user's own rules ([#73](https://github.com/TiagoParente32/open-proxy/pull/73))

## 1.0.32 — 2026-09-28

- Fix release build: run CI on Python 3.13 and require mitmproxy 12+ ([#70](https://github.com/TiagoParente32/open-proxy/pull/70))
- Fix macOS privileges elevation before updating, now asks for permission ([#66](https://github.com/TiagoParente32/open-proxy/pull/66))
- Fix WebSocket crash loop from oversized message rejection ([#68](https://github.com/TiagoParente32/open-proxy/pull/68))
- MCP integration: agents read traffic and mock endpoints, bundled server ([#69](https://github.com/TiagoParente32/open-proxy/pull/69))

## 1.0.30 — 2026-08-18

- Prompt to trust the mitmproxy CA on this machine ([#64](https://github.com/TiagoParente32/open-proxy/pull/64))

## 1.0.29 — 2026-08-14

- Overhaul README: linked TOC, platform setup guides, installation notes ([#60](https://github.com/TiagoParente32/open-proxy/pull/60))
- Mitm.it HTTP/HTTPS warnings, QR shortcut, and adb cert push to Downloads ([#62](https://github.com/TiagoParente32/open-proxy/pull/62))

## 1.0.28 — 2026-08-13

- Persist onboarding completion when dismissed via Escape ([#59](https://github.com/TiagoParente32/open-proxy/pull/59))
- Harden Windows auto-update (CWD lock + job-object breakaway) ([#58](https://github.com/TiagoParente32/open-proxy/pull/58))
- Use white text on accent-colored buttons in InspectorPane ([#56](https://github.com/TiagoParente32/open-proxy/pull/56))

## 1.0.27 — 2026-08-10

- Add Copy cURL option ([#52](https://github.com/TiagoParente32/open-proxy/pull/52))
- Open Map Local modal when edit icon is clicked ([#53](https://github.com/TiagoParente32/open-proxy/pull/53))

## 1.0.26 — 2026-08-10

- Unify About OpenProxy modal across platforms ([#51](https://github.com/TiagoParente32/open-proxy/pull/51))

## 1.0.25 — 2026-08-10

- Add comment ([#50](https://github.com/TiagoParente32/open-proxy/pull/50))

## 1.0.24 — 2026-08-10

- Harden the auto-update mechanism across all platforms ([#48](https://github.com/TiagoParente32/open-proxy/pull/48))
- Update icons and themes to match icons ([#49](https://github.com/TiagoParente32/open-proxy/pull/49))

## 1.0.23 — 2026-08-07

- Correct packaged-app version detection for update checks ([#46](https://github.com/TiagoParente32/open-proxy/pull/46))

## 1.0.22 — 2026-08-07

- Use certifi CA bundle for update check to avoid SSL cert verify failures ([#44](https://github.com/TiagoParente32/open-proxy/pull/44))
- Give a friendly, actionable error when update check/apply fails ([#45](https://github.com/TiagoParente32/open-proxy/pull/45))

## 1.0.21 — 2026-08-07

- Make auto-update checks periodic and surface check failures ([#42](https://github.com/TiagoParente32/open-proxy/pull/42))

## 1.0.20 — 2026-08-07

- Passwordless macOS proxy toggle via sudoers ([#40](https://github.com/TiagoParente32/open-proxy/pull/40))

## 1.0.19 — 2026-08-07

- Bypass Google domains to restore Meet screen sharing ([#39](https://github.com/TiagoParente32/open-proxy/pull/39))

## 1.0.18 — 2026-08-04

- Correct electron-builder output directory for release assets ([#38](https://github.com/TiagoParente32/open-proxy/pull/38))

## 1.0.17 — 2026-08-04

- Fix onboarding modal reappearing on every app update ([#36](https://github.com/TiagoParente32/open-proxy/pull/36))
