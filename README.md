# Honeywell PD45 Web Printing Test Suite

A standalone, zero-dependency HTML/CSS/Vanilla JS diagnostic web app for testing **Honeywell PD45 / PD45S** industrial thermal label printers directly from a web browser.

**Live HTTPS URL:** https://eluthe.github.io/pd45-web-print-test/

## Why HTTPS Matters
Modern browsers gate **WebUSB** (`navigator.usb`) and **Web Serial** (`navigator.serial`) behind a Secure Context (`https://` or `localhost`). Hosting this static page on GitHub Pages gives instant HTTPS access on desktop and tablet/mobile plant devices with zero build step and zero external CDN requests.

## Included Tests & Capabilities

1. **Auto-Run Capability Diagnostics** — Inspects `window.isSecureContext`, `window.print()`, `navigator.usb`, `navigator.serial`, `navigator.bluetooth`, Clipboard, and File Download APIs.
2. **Label Presets & Scannable Code 128B Preview**
   - `Milk Sample Label` (`100 × 50 mm`, MilkFlow fields: `SMP-0042`, `MLK-0008`, `WX21 MLK`, `FA`, `R14`)
   - `Tanker Intake Ticket` (`100 × 75 mm`, haulier, gross/tare/net weights, first pickup)
   - `Printhead & Margin Calibration` (border frame, 10 mm ruler ticks, dot/darkness ladder bar, scannable check barcode)
   - `Small Sample Vial` (`50 × 25 mm`)
   - Dynamic **203 dpi (8 dots/mm)** vs **300 dpi (12 dots/mm)** printhead coordinate scaling
   - Genuine ISO/IEC 15417 **Code 128B SVG** barcode encoder (Start B `104`, mod 103 checksum, Stop `106`, 10X quiet zones)
3. **Transport 1 — OS Driver Print (`window.print()`)** — Dynamically updates `@page { size: Wmm Hmm; margin: 0; }` and hides all UI chrome in `@media print`, supporting 1–20 copies and instant Calibration Label printing.
4. **Transport 2 — Direct Raw WebUSB (`navigator.usb`)** — Filtered Honeywell/Intermec picker (`0x0536`, `0x067E`, `0x0C2E`) + unfiltered fallback, interface/endpoint inspection, Bulk OUT transmission, Bulk IN status polling (`~HS`, `PRINT VERSION$`, `<STX><ESC>S<ETX>`, `<STX>a`), and actionable OS driver claim troubleshooting.
5. **Transport 3 — Direct Raw Web Serial (`navigator.serial`)** — Configurable baud rate (`9600`–`115200`, 8N1) with continuous background RX reader loop.
6. **Transport 4 — Raw Command Generator, LAN 9100 & HTTP Bridge**
   - Full generator & editor for **ZSim2 (ZPL-II)**, **Direct Protocol (DP)**, **IPL**, and **DPL**
   - Copy raw, download `.zpl`/`.dp`/`.ipl`/`.dpl` (with real control bytes for IPL/DPL), and copy-ready `nc` (TCP 9100) / `lp -o raw` (CUPS) commands
   - Local HTTP Bridge `POST` tester with HTTPS Mixed-Content, CORS, and Private Network Access (PNA) diagnostics
7. **Test Scorecard & Markdown Export** — Track Pass/Fail/Untested per transport and export a complete `.md` field report including browser diagnostics, USB/Serial device metadata, hardware notes, and timestamped logs.

## Local Use
No build tools or dependencies required — open `index.html` via any local static server (e.g. `python3 -m http.server 8000` from this folder) or open the live GitHub Pages HTTPS link.
