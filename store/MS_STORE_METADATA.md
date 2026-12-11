# RepLog — Microsoft Store Metadata (EN)

> All user-visible store copy is English. Product name: **RepLog**. Publisher: **LxStudio**.

## Identity

| Field | Value |
|---|---|
| Product name | RepLog — Local-first strength training log with AI weekly plans |
| Publisher | LxStudio |
| Category | Health and Fitness |
| Age rating | Everyone (E) — no adult content, no data collection beyond local processing |
| Primary language | English (United States) |
| Price tier | Free with optional one-time Pro upgrade ($29.99 one-time) via Paddle (out-of-band) |

## PWABuilder inputs

| Field | Value |
|---|---|
| App URL | https://lm203688.github.io/replog-lx/ |
| Web manifest URL | https://lm203688.github.io/replog-lx/manifest.webmanifest |
| Package name | com.lxstudio.replog |
| Publisher display name | LxStudio |
| Support URL | https://lm203688.github.io/replog-lx/ |

## Short description (54 chars, limit 100)

> Local-first strength training log with AI weekly plans

## Long description

Log a strength workout in seconds, watch the per-exercise trend curve, and get an AI weekly plan built from your own recent history. Bring your own Gemini key: requests go directly from your browser to the provider. All data stays on your device. No servers, no accounts, no telemetry.

**Everything is stored on your device.** No servers, no accounts, no telemetry. AI features use your own key (Google Gemini); requests go directly from your app to that provider — we are not in the middle.

**Free** — no account, no sign-up:
- Log up to 25 sets per week, plus 3 AI weekly plans per month
- up to 3 AI weekly plans per month

**Pro (one-time, via Paddle)**: Everything in Free, no weekly or monthly limits, plus CSV import/export and a custom exercise library ($29.99 once).

**FAQ**

- **Where is my training data stored?** On your device in IndexedDB. Nothing is uploaded, and the app works offline.
- **How does the AI weekly plan work?** Yes - it uses a bring-your-own-key model. Your recent history is sent straight from your browser to the provider you configure (Gemini); we are not in the middle and we do not store the request.
- **Is this medical advice?** No. RepLog is a training log and a planning aid. The recovery hint is a simple volume threshold, not a medical diagnosis. Training reference only.
- **Is there a free version?** Yes - up to 25 sets per week and 3 AI weekly plans per month are free. Pro removes the limits and adds CSV import/export and a custom exercise library.
- **How much is Pro?** $29.99 one-time, no subscription.

## Keywords (8)

strength training, workout log, gym log, reps, sets, RPE, progressive overload, weekly plan

## Screenshots (1920×1080, English captions — CAPTURE ON A REAL DEVICE BEFORE SUBMITTING)

| File | Caption |
|---|---|
| `screenshots/01-shot1.png` | Log a set in seconds: exercise, sets, reps, weight and RPE |
| `screenshots/02-shot2.png` | Training history with per-exercise trend curves |
| `screenshots/03-shot3.png` | AI weekly plan built from your own recent history (bring your own Gemini key) |
| `screenshots/04-shot4.png` | Recovery hint based on recent training volume (training reference only, not medical advice) |
| `screenshots/05-shot5.png` | Custom exercise library |

## Icons

- 44×44 (store), 50×50, 120×120, 192×192, 512×512 (repo `icons/`, all generated at assembly).
- Design: product icon glyph, no text.

## Legal / privacy URLs (live)

- Privacy policy: https://lm203688.github.io/replog-lx/pages/privacy.html
- Terms of service: https://lm203688.github.io/replog-lx/pages/terms.html
- Refund policy: https://lm203688.github.io/replog-lx/pages/refund.html

## Release notes

v1.0.0 initial release.

## Open item — out-of-band Paddle (O3)

The Pro upgrade is purchased through **Paddle** (out-of-band checkout), not Microsoft IAP. This path is validated live on PicPress Pro and TextLoom (both MSIX + out-of-band Paddle). If certification flags in-app payments, submit the free-tier store build and keep the PWA (with Paddle Pro) as the full version.
