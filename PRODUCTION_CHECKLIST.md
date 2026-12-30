# Upper Room DFW — Production Readiness Checklist

## Platform (built & verified in this repo)

- [x] Express API server (`server/index.js`) — static site + API on one port (`8000`)
- [x] Native Brotli/Gzip HTTP compression (`server/middleware/compress.js`) with zero-buffer binary bypass, `ETag`, `Cache-Control`, and `X-Robots-Tag: noindex, nofollow` on `/api/*` & admin portals
- [x] SQLite database (`server/data/urdfw.db`) with users, clients, listings, orders, leads, support, `church_events`, and `church_locations`
- [x] 1-to-1 church catalog parity (`89` churches in `data/churches.json` + `churches/*.html` with valid `Church` JSON-LD schemas)
- [x] JWT authentication (register, login, forgot/reset password) + admin RBAC
- [x] 3-tier subscription system & server-side entitlements (`server/services/entitlements.js`): Free for Families ($0 Forever), Standard ($29/mo · 30-Day Trial), Premium ($79/mo · 30-Day Trial)
- [x] Member registration → 30-day free trial → dashboard flow (profile, leads CRM, events, multi-location campuses, custom landing & SEO boost, analytics, training)
- [x] Stripe Checkout + Billing Portal + idempotent webhooks (`server/webhooks.js`) + local dev billing mode
- [x] Semantic church search (`/api/listings/semantic-search`), similar churches (`/api/listings/:slug/similar`), Ask US concierge (`POST /api/platform/ask`), 404 semantic rescue (`/api/platform/404-suggest`), and SSRF-safe link previews (`/api/platform/link-preview`)
- [x] Interactive 3D Downtown DFW Diorama hero, scroll-driven videos, Global Faith Network globe, animated 3D Featured Churches carousel, and interactive halftone dot-matrix footer
- [x] Production Terms of Service & Privacy Policy + `.env.example` with placeholders only
- [x] Full 17-check verification gate (`npm run verify:all`: `test:api`, `test:features`, `test:pinecone`, `test:e2e`, `test:subscriptions`, `audit:injection`, `audit:duplicates`, secret scan, self-contained repo isolation, mobile `audit:offline`)

## Launch Steps (configure once in production)

- [x] `.env` created for local dev (gitignored)
- [x] Strong `ADMIN_PASSWORD` set in Amplify environment variables (never committed)
- [x] Admin emails: `michaelk@tsbrenterprises.com`, `theesaintmichael@gmail.com`
- [x] `APP_URL=https://upperroomdfw.com`
- [x] Deploy server with HTTPS (Amplify WEB_COMPUTE + CloudFront `/api/*`)
- [x] Point domain DNS to CloudFront
- [x] Contact, support, newsletter/alerts, listing intake → live API
- [ ] Switch Stripe from test keys to live keys in Amplify:
  - [ ] `STRIPE_SECRET_KEY` (`sk_live_...`)
  - [ ] `STRIPE_WEBHOOK_SECRET` (endpoint: `https://upperroomdfw.com/api/billing/webhook`)
  - [ ] `STRIPE_PRICE_STANDARD` — recurring $29/mo price ID
  - [ ] `STRIPE_PRICE_PREMIUM` — recurring $79/mo price ID
- [ ] Configure SMTP for transactional email
- [ ] Verify persistent database backup (`DB_BACKUP_BUCKET` S3 sync) on Amplify cold starts
- [ ] Test full live paid flow: register → login → Stripe subscribe → listing live → lead received
- [ ] Have accountant review sales tax for Texas SaaS

## Quick Start (Local)

```powershell
cd ai-upper-room-dir
copy .env.example .env
npm install
fnm exec --using=22 -- node server/index.js
# Open http://localhost:8000
fnm exec --using=22 -- node scripts/verify-all.js
```

Demo member: `hello@thegrovearlington.org` / `demo1234`  
Admin: `michaelk@tsbrenterprises.com` or `theesaintmichael@gmail.com` (password from `ADMIN_PASSWORD` in `.env` / Amplify)
