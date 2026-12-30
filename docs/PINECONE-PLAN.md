# Upper Room DFW Semantic Search Blueprint

> **Status:** Implemented & Verified (Phases 1–4 live)
> **Scope:** Strictly inside `ai-upper-room-dir` (web site, Express API, automation scripts, docs, and `upperroom-dfw-mobile`).
> **Security:** Never commit `PINECONE_API_KEY` to git, `.md` files, or chat. Store it only in local `.env`, AWS Amplify environment variables, and your local shell environment.

---

## 1. Architecture Overview (Single Index, Multi-Namespace)

Use **one Upper Room DFW Cloud Semantic index** with **integrated embeddings** (e.g. `llama-text-embed-v2` + optional reranker `bge-reranker-v2-m3`) so the Node/Express backend and Antigravity MCP tools do not require a separate embedding API key.

| Index | Namespace | Source of Truth in Repo | Record Count | Key Metadata Fields |
|-------|-----------|-------------------------|--------------|---------------------|
| `upper-room-dfw` | `churches` | `data/churches.json` + SQLite `listings` | ~89+ | `slug`, `name`, `area`, `category`, `denomination`, `status`, `featured`, `level`, `times` |
| `upper-room-dfw` | `blog` | `data/blog-posts.json` | ~96+ | `slug`, `title`, `category`, `status`, `publishedAt`, `tags` |
| `upper-room-dfw` | `docs` | `README.md`, `PRODUCTION_CHECKLIST.md`, `docs/*.md`, `deploy/README-DEPLOY.md` | ~10+ | `path`, `section`, `topic`, `updatedAt` |

### Environment Variables (`.env` / Amplify — never committed)

```env
PINECONE_API_KEY=your_rotated_key_here
PINECONE_INDEX=upper-room-dfw
PINECONE_EMBED_MODEL=llama-text-embed-v2
PINECONE_RERANK_MODEL=bge-reranker-v2-m3
```

---

## 2. How to Use Upper Room DFW Semantic Engine in the Site (Web + API + Mobile)

### A. Semantic & Natural-Language Church Search (High Impact)
- **Backend:** `server/services/pinecone.js` and `GET /api/listings/semantic-search?q=...&area=...&denomination=...` (gracefully falling back to SQLite keyword search if `PINECONE_API_KEY` is unset or offline).
- **Frontend:** Upgrade `js/directory.js` (`directory.html`) and `upperroom-dfw-mobile/src/api.ts` so visitors can type real-life queries like:
  - *"bilingual family church near Arlington with youth ministry"*
  - *"traditional Catholic mass downtown Dallas on Saturday"*
  - *"Christian grief recovery support group in Plano"*
- **Metadata Filtering + Reranking:** Pre-filter by `status: "live"` and optional `area`/`denomination`, then rerank top 20 candidates down to the best 10 results.

### B. Smarter "Similar Churches" & "Related Posts"
- Query the `churches` and `blog` namespaces during build (`scripts/generate-church.js`, `scripts/generate-blog.js`) or on demand (`GET /api/listings/:slug/similar`) to recommend genuinely similar ministries and articles instead of simple city/tag matches.

### C. Intelligent 404 Rescue (`404.html` + `js/platform/23-404-rescue.js`)
- Convert the missed URL path (e.g. `/spanish-worship-irving`) into a semantic query against `churches` + `blog` via `GET /api/platform/404-suggest?path=...` to rescue dead links with relevant churches and guides.

### D. Duplicate & Content-Quality Guardrails (Admin & Intake)
- **Registration / Intake deduplication:** On `POST /api/auth/register` and `POST /api/integrations/listing-intake`, check top-3 semantic neighbors in `churches` to flag potential duplicate churches before approval.
- **Blog SEO Cannibalization Audit:** Before publishing new drip posts (`scripts/publish-due-blog.js` / `js/platform/26-blog-admin.js`), score similarity against the `blog` namespace to detect overlapping articles.

### E. Visitor Concierge / Ask US Widget (RAG)
- Powers the **"Ask US"** search & grounded answer panel (on `index.html` 3D hero, `directory.html`, `support.html`, and mobile) via `POST /api/platform/ask`, grounded strictly in verified `churches` + `blog` records with direct links to `/churches/<slug>.html` and `/blog/<slug>.html`.

---

## 3. How to Use Upper Room DFW Semantic Engine with `.md` Files & Project Docs

1. **Living Specs & Runbooks (`docs/`):** Keep schema contracts, sync checklists, and search evaluation queries in `docs/PINECONE-PLAN.md` so every future session shares the same conventions.
2. **Project-Scoped Rules (`AGENTS.md` in repo root):** Add a lightweight `AGENTS.md` inside `ai-upper-room-dir` instructing the agent to:
   - Work strictly within `ai-upper-room-dir`.
   - Keep `PINECONE_API_KEY` out of tracked files.
   - Run `npm run pinecone:sync` whenever `data/churches.json` or `data/blog-posts.json` changes.
3. **Markdown Knowledge Base (`docs` namespace):** Chunk and upsert `README.md`, `PRODUCTION_CHECKLIST.md`, `docs/*.md`, and `deploy/README-DEPLOY.md` into the `docs` namespace so internal admin/support Q&A and dev workflows can search project docs semantically.

---

## 4. How to Use Upper Room DFW Semantic Engine in Development & Admin Workflows

With `PINECONE_API_KEY` set in local `.env` / Amplify env vars (never committed):

- **Zero-boilerplate index setup:** Create `upper-room-dfw`, inspect stats, and verify record counts across `churches`, `blog`, and `docs` directly from chat.
- **Interactive search tuning:** Test real DFW visitor queries with `search-records` + reranking right in chat to tune chunking, metadata fields, and score thresholds before wiring up `js/directory.js`.
- **Semantic audits of your catalog & blog:**
  - Find near-duplicate church listings or overlapping blog posts (e.g., clustered "near me" articles).
  - Discover coverage gaps (DFW cities/denominations/topics covered in blog posts that lack directory listings).
- **Docs-assisted development:** Query the `docs` namespace + Upper Room DFW Semantic Engine documentation tools directly during feature development.

---

## 5. Phased Implementation Roadmap

1. **Phase 1 — Safe Setup & Sync Script**
   - Rotate `PINECONE_API_KEY`; add placeholders to `.env.example` and real key to local `.env`.
   - Add `@pinecone-database/pinecone` to `package.json`.
   - Create `server/services/pinecone.js` + `scripts/sync-pinecone.js` (`npm run pinecone:sync`) to upsert `churches`, `blog`, and `docs` namespaces idempotently.
2. **Phase 2 — Live Semantic Search API + Directory UI**
   - Add `GET /api/listings/semantic-search` and `GET /api/listings/:slug/similar` with automatic SQLite fallback.
   - Wire `directory.html` (`js/directory.js`) and `upperroom-dfw-mobile/src/api.ts` to use hybrid/semantic search seamlessly.
3. **Phase 3 — Smart 404 Rescue + Admin Audits**
   - Hook `23-404-rescue.js` to semantic suggestions.
   - Add duplicate-listing detection on registration/intake and blog overlap checks in admin.
4. **Phase 4 — Auto-Sync & Production Deploy**
   - Trigger incremental upserts on listing approval/update (`PATCH /api/clients/:id`, `POST /api/listings`, `PATCH /api/listings/:id`) and blog drip publishing (`scripts/publish-due-blog.js`).
   - Push `PINECONE_API_KEY` + `PINECONE_INDEX` to AWS Amplify env vars.
