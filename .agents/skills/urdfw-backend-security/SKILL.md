---
name: urdfw-backend-security
description: Use when adding, modifying, or debugging Express routes, auth, RBAC, SQLite queries, Stripe webhooks, rate limits, or Upper Room DFW Semantic Engine services under server/.
---

# Upper Room DFW — Backend Security & TDD Skill

## Iron Laws
1. **No passwordless authentication:** `POST /api/auth/member` and `POST /api/auth/admin` MUST require a non-empty password and verify `bcrypt.compareSync` unconditionally.
2. **Admin-only privilege fields:** Non-admin users MUST NEVER mutate `is_paid`, `status`, `package` (`PATCH /api/clients/:id`), `featured`, `sticky`, `level`, `status` (`PATCH /api/listings/:id`), or `paid`/`email` (`POST /api/claims`).
3. **Isolated rate limiters:** Every `createRateLimiter()` call in `server/middleware/rate-limit.js` MUST maintain its own `Map` so normal API calls never trip `authLimiter` or `formLimiter`.
4. **No unhandled async rejections:** All Express router handlers must propagate errors to the global JSON error handler in `server/index.js`.
5. **Idempotent billing webhooks:** `server/webhooks.js` must validate `STRIPE_WEBHOOK_SECRET`, skip duplicate `checkout.session.completed` deliveries by `orders.ref`, and fall back to `stripe_subscription_id` / `stripe_customer_id` when metadata is missing.
6. **Zero committed secrets & masked AI keys:** Never hardcode `ADMIN_PASSWORD`, `JWT_SECRET`, `PINECONE_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `FAL_API_KEY`, or Stripe keys in `server/`. Always mask provider keys in `GET /api/ai-studio/providers` and `GET /api/member/integrations`.
7. **AI Studio RBAC & SSRF safety:** Enforce subscription entitlements + Admin policy on `/api/ai-studio/*`, scope `ai_studio_creations` deletions by `owner_email`, and keep SSRF guards active on all outbound webhook URLs.

## Workflow Checklist
1. Follow `test-driven-development`: add or update a failing check in `scripts/test-api.js` or `scripts/test-pinecone.js` before modifying `server/routes/index.js`.
2. Register specific routes (e.g., `/listings/semantic-search`, `/platform/blog/drip-status`) BEFORE parameterized routes (`/listings/:id`, `/platform/blog/:slug`).
3. Wrap `JSON.parse` on DB columns (`data_json`, `tags_json`) in `try/catch`.
4. After updating a live listing or blog catalog, trigger non-blocking incremental Upper Room DFW Semantic Engine sync (`pineconeService.upsertChurch` / `upsertBlogPosts`).

## Verification Gate
```powershell
node scripts/test-api.js
node scripts/test-pinecone.js
node scripts/test-automation.js
node scripts/test-ai-studio.js
```
