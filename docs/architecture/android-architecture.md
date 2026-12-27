# Android Architecture

## Strategy: Hybrid Kotlin + WebView Shell (Phase 2)

To avoid duplicating complex Three.js rendering, KaTeX math display, and physics UI across two codebases, Android starts as a **thin native Kotlin application hosting the shared web interface inside an Android WebView**.

This lets a small team ship a high-quality Android app rapidly while preserving a clear path to introduce native Kotlin screens or features incrementally.

---

## Component Overview

```mermaid
flowchart TB
    subgraph AndroidApp["Android Application (Kotlin)"]
        Activity["MainActivity / Single-Activity Shell"]
        WV["Configured WebView\n(HTTPS, Safe Browsing, HW Accel)"]
        Bridge["PhysiquteJsBridge\n(Origin-allowlisted message router)"]
        Auth["Auth Manager\n(Chrome Custom Tabs + Keystore)"]
        Storage["Local Cache / Draft Store\n(Room / EncryptedSharedPreferences)"]
        Native["Native Adapters\n(Share Sheet, File Picker, Haptics)"]
    end

    subgraph SharedWeb["Shared Web App (apps/web)"]
        UI["Next.js / React / Three.js UI"]
        Adapter["platformBridge.ts\n(Web fallback + Native detection)"]
    end

    subgraph Backend["Backend (apps/api)"]
        API["REST + SSE API"]
    end

    Activity --> WV
    WV --> UI
    UI --> Adapter
    Adapter <-->|postMessage / @JavascriptInterface| Bridge
    Bridge --> Auth
    Bridge --> Storage
    Bridge --> Native
    UI -->|HTTPS + Bearer JWT| API
    Auth -->|OAuth / PKCE| API
```

---

## Core Design Principles

1. **Zero Duplication of Core Lab UI**: The canvas, toolbox, properties panel, equations, and graphs come directly from `apps/web`.
2. **Strict Origin Security**: The WebView only loads HTTPS origins from an explicit allowlist (`app.physiqute.org`, staging, or dev localhost in debug builds only). `@JavascriptInterface` ignores calls from any unexpected origin.
3. **Graceful Feature Detection**: `apps/web` calls native capabilities via a small `platformBridge.ts` abstraction. If running in a normal mobile browser, it falls back to standard Web APIs.
4. **Progressive Native Migration**: High-value screens (e.g., offline experiment library, push notifications, QR classroom join, sensor-based labs using accelerometer/gyroscope) can be implemented natively in Jetpack Compose without rebuilding the simulation engine or canvas.

---

## Typed JS ↔ Kotlin Bridge Protocol

All messages pass through a single versioned JSON envelope rather than exposing dozens of loose global methods:

| Capability | Direction | Payload Summary | Fallback on Web |
| :--- | :--- | :--- | :--- |
| `auth.getToken` | Web → Native | Returns fresh short-lived access token or triggers sign-in | HttpOnly cookie session |
| `auth.signOut` | Web → Native | Clears encrypted tokens & resets WebView cookies | Standard sign-out POST |
| `share.experiment` | Web → Native | Opens Android native share sheet (title, URL, text) | `navigator.share` / clipboard |
| `file.export` | Web → Native | Writes CSV/JSON/image via Storage Access Framework | Blob anchor download |
| `haptics.impact` | Web → Native | Light tactile feedback on snap/collision/control press | No-op / `navigator.vibrate` |
| `network.status` | Native → Web | Emits connectivity changes immediately | `navigator.onLine` events |
| `sensors.subscribe` *(future)* | Web → Native | Streams phone accelerometer/gyroscope data for real-world labs | DeviceMotion API |

---

## Authentication Flow on Android

Using OAuth inside a raw WebView is insecure and blocked by providers like Google. Instead:

1. User taps **Sign In** in the WebView.
2. Kotlin opens **Chrome Custom Tabs** (or Android Credential Manager) to start the OAuth 2.0 + **PKCE** flow against `apps/api`.
3. Backend verifies the provider callback and issues:
   - A short-lived **access JWT** (15 min, RS256/Ed25519), and
   - A rotating **refresh token** stored in **Android Keystore / EncryptedSharedPreferences**.
4. Deep link (`physiqute://auth/callback`) returns control to `MainActivity`.
5. `platformBridge.ts` attaches `Authorization: Bearer <token>` on API requests (or exchanges for a scoped WebView session).

See [ADR-002](../decisions/architecture-decisions.md#adr-002-android-starts-with-kotlin--webview) and [ADR-010](../decisions/architecture-decisions.md#adr-010-authentication-recommendation-authjs-v5) for details.

---

## WebView Performance & Configuration

- Enable hardware acceleration (`LAYER_TYPE_HARDWARE`) for smooth WebGL Three.js rendering.
- Disable unused dangerous settings (`allowFileAccess = false`, `allowUniversalAccessFromFileURLs = false`, mixed content blocked).
- Enable DOM Storage and IndexedDB for PWA draft resilience.
- Configure `WebViewClient` to open external links outside the allowlist in the system browser.
- Implement pull-to-refresh carefully (disabled on the Simulation Canvas so drag gestures never trigger accidental page reloads).

---

## Future Native Evolution Path

| Stage | Scope |
| :--- | :--- |
| **Phase 2 (Initial Android)** | Thin Kotlin WebView shell, Custom Tabs OAuth, native share/export, offline status |
| **Phase 3** | Native offline project browser, home screen shortcuts, QR code scanner for lab sharing, sensor data bridge |
| **Phase 4** | Optional Jetpack Compose institutional dashboards, background download sync, push notifications for assignments |
