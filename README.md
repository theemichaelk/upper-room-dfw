# Upper Room DFW — Church Directory Platform

A full-stack church directory SaaS for the Dallas–Fort Worth metroplex: interactive 3D Downtown DFW diorama hero, public church directory & Leaflet map, **Ask US** semantic concierge, live DFW events calendar, church registration with 30-day free trials, member portal, admin dashboard, and real subscription billing via Stripe.

## Mobile App (Android & iOS)

The companion Expo / React Native app lives inside this repository:

```text
upperroom-dfw-mobile/
```

See [upperroom-dfw-mobile/README.md](upperroom-dfw-mobile/README.md) and [upperroom-dfw-mobile/DEPLOY.md](upperroom-dfw-mobile/DEPLOY.md).

## Run Locally

> **Node 22 note:** `better-sqlite3` targets Node 22 (`NODE_MODULE_VERSION 127`). Use `fnm exec --using=22 -- node server/index.js` when system Node is newer.

```powershell
cd ai-upper-room-dir
npm install
npm run restart    # kills port 8000 if busy, then starts server
# or: npm start
```

Open **http://localhost:8000** — static site (with Brotli/Gzip compression, `ETag`, and `Cache-Control`) and Express API run together on port `8000`.

Without Stripe keys, billing uses **dev mode** (records subscriptions in SQLite). Add Stripe keys to `.env` for live Checkout and Customer Portal sessions.

## Verification & Testing

```powershell
npm run verify:all      # Full 19-check verification gate (schemas, audits, isolation, API, features, semantic search, E2E, subscriptions, MCP/CLI automation, AI Studio, mobile offline)
npm run test:ai-studio  # Live Gemini + OpenRouter + Fal AI Studio & provider key suite
npm run test:automation # Live MCP (HTTP + stdio), OpenAPI 3.1, CLI & HMAC webhook suite
npm run test:all        # API + feature suites
```

## Subscription Tiers

| Tier | Price | Highlights |
|------|-------|------------|
| **Free for Families** | **$0 Forever** | Full directory & interactive map, Ask US search, save favorites & alerts, direct church contact, live event calendar |
| **Standard for Churches** | **$29/mo** (30-Day Free Trial) | Full verified profile + photos, search placement, visitor inquiries CRM, basic analytics dashboard, event promotion |
| **Premium for Churches** | **$79/mo** (30-Day Free Trial) | Everything in Standard + featured placement & homepage rotation, advanced analytics & visitor insights, priority support + 1-on-1 training calls, custom landing page + SEO boost, multi-location support |

## Key Pages

| Page | Purpose |
|------|---------|
| `index.html` | Marketing home with interactive 3D Downtown DFW diorama, scroll-driven videos, Global Faith Network globe, 3D Featured Churches carousel, and interactive halftone footer |
| `directory.html` | Searchable directory, Leaflet map, and **Ask US** semantic church search (`/api/listings`, `/api/listings/semantic-search`, `/api/platform/ask`) |
| `events.html` | Live DFW church events calendar & community feed (`/api/events`) |
| `features.html` | Family & church platform capabilities and tier comparison |
| `pricing.html` | Transparent Free ($0) / Standard ($29/mo) / Premium ($79/mo) plans with 30-day free trial |
| `register.html` | Church signup → instant dashboard access + 30-day free trial |
| `member-dashboard.html` | Partner portal: profile, leads CRM, events, multi-locations, landing/SEO boost, **AI Studio** (Infographic Maker, Notebook Audio, Visuals, BYOK keys), analytics, training, Stripe billing |
| `admin.html` | App Dashboard Shell: approve churches, manage listings/orders/leads, **AI Studio & Keys** (Gemini, OpenRouter, Fal AI), SEO Copilot, MCP/API Keys & Webhooks, site settings |
| `blog.html` | 93+ local DFW church & pastor SEO guides with automated weekly drip publishing |
| `about.html` / `training.html` / `contact.html` | Mission, onboarding academy, and direct contact / listing intake |

## Demo Accounts

- **Member:** `hello@thegrovearlington.org` / `demo1234`
- **Admin:** `michaelk@tsbrenterprises.com` or `theesaintmichael@gmail.com` with password from `ADMIN_PASSWORD` in `.env`

## Production Deploy

See **PRODUCTION_CHECKLIST.md** and **deploy/README-DEPLOY.md** for Stripe, SMTP, S3/CloudFront, and AWS Amplify steps.

Minimum production `.env`:

```env
JWT_SECRET=<random-32-chars>
ADMIN_PASSWORD=<strong-password>
STRIPE_SECRET_KEY=sk_live_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_PRICE_STANDARD=price_...
STRIPE_PRICE_PREMIUM=price_...
APP_URL=https://upperroomdfw.com
```

## Architecture

- **Frontend:** Responsive HTML + Tailwind CSS + Three.js 3D Hero (`js/hero-dfw-3d.js`) + Motion/Halftone/Link-Preview FX (`js/urdfw-fx.js`) + platform modules (`js/platform/`)
- **API:** Express + SQLite (`server/`) with Brotli/Gzip compression (`server/middleware/compress.js`), tier entitlements (`server/services/entitlements.js`), semantic search (`server/services/pinecone.js`), Gemini synthesis (`server/services/gemini.js`), and safe local link previews (`/api/platform/link-preview`)
- **Payments:** Stripe Checkout + Billing Portal + idempotent webhooks (`server/webhooks.js`)
- **Auth:** JWT bearer tokens (`urdfw_api_token` in browser) with strict RBAC

## Adding Churches

```powershell
node scripts/generate-church.js --file scripts/new-church-example.json
node scripts/generate-sitemap.js
node scripts/inject-platform.js
```
