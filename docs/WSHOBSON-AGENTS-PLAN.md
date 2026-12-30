# Upper Room DFW Specialist Playbooks Blueprint

> **Status:** Implemented & Verified (Phases 1–4 live — 10 curated plugins, 39 skills, 34 agents)
> **Scope:** Strictly inside `ai-upper-room-dir` (100% self-contained, zero external repo connections).
> **Core Principle:** **Curate, don't dump.** We selectively maintain **only the 10 high-signal domain plugins** that map directly to Upper Room DFW's stack, pair them with our Engineering Workflows process discipline, index their playbooks into Upper Room DFW Semantic Engine (`playbooks` namespace), and power live AI features with Gemini (`gemini-3.5-flash-lite`).

---

## 1. How Upper Room DFW Engineering Workflows + Upper Room DFW Specialist Playbooks + Upper Room DFW Semantic Engine + Gemini Work Together

| Layer | Source | Role in Upper Room DFW |
|---|---|---|
| **Process & Discipline** | `.agents/plugins/superpowers/` (Upper Room DFW Engineering Workflows) | *How* we work: `brainstorming` → `writing-plans` → `test-driven-development` → `systematic-debugging` → `verification-before-completion` |
| **Domain Specialists & Knowledge** | Curated `.agents/plugins/urdfw-playbooks/` (Upper Room DFW Specialist Playbooks) | *Who* advises & *what* best practices apply: Security/SAST, Stripe Billing, Technical & Content SEO, RAG/LLM, Express/SQLite, Frontend/Mobile, AWS Cloud |
| **Live Vector Memory** | Upper Room DFW Semantic Engine `upper-room-dfw` (`docs` / `playbooks` namespace) | Instant semantic retrieval across all specialist `.md` skills, runbooks, and plans without bloating agent context windows |
| **Live In-SaaS AI** | Gemini (`gemini-3.5-flash-lite`) + `server/services/gemini.js` | Turns distilled SEO, copywriting, and RAG playbooks into real customer-facing & admin SaaS features |

---

## 2. Curated Plugin Selection (10 of 94+ — Zero Stack Bloat)

Curated self-contained playbooks stored inside `.agents/plugins/urdfw-playbooks/` cover **only** these 10 stack-matched domains:

| Upper Room DFW Specialist Playbooks Plugin | Exact Upper Room DFW Target | Concrete Knowledge & Workflows Unlocked |
|---|---|---|
| `llm-application-dev` | `server/services/pinecone.js`, `server/services/gemini.js`, `POST /api/platform/ask` | RAG chunking, hybrid search tuning, rerank threshold evaluation, prompt hardening, hallucination guards |
| `payment-processing` | `server/services/stripe.js`, `server/webhooks.js`, `pricing.html`, `billing-hub.html` | Stripe subscription lifecycle, dunning/retry handling, webhook idempotency, invoice reconciliation, PCI-DSS checklists |
| `seo-content-creation` | `data/blog-posts.json`, `scripts/generate-blog.js`, `js/platform/26-blog-admin.js` | Local DFW church keyword clustering, E-E-A-T editorial briefs, avoiding near-me cannibalization, internal link silos |
| `seo-technical-optimization` | `sitemap.xml`, `feed.xml`, `data/redirects.json`, `churches/*.html`, `scripts/inject-platform.js` | Structured `Church` JSON-LD validation, canonical normalization, Core Web Vitals, crawl-budget & 404 rescue optimization |
| `security-scanning` | `server/routes/index.js`, `server/middleware/*`, `scripts/verify-all.js` | OWASP Top 10 audits, SAST checklists, SSRF/XSS/RBAC verification, dependency CVE checks (`npm audit`) |
| `backend-development` | `server/index.js`, `server/routes/index.js`, `server/services/*` | Express API contracts, error handling, structured logging, clean service boundaries |
| `database-design` | `server/db.js`, `server/db-persist.js`, `server/seed.js` | SQLite indexing strategy, WAL checkpointing, migration safety, query profiling |
| `javascript-typescript` | `js/`, `js/platform/`, `upperroom-dfw-mobile/src/` | Strict TypeScript types, async concurrency hygiene, zero-dependency browser JS patterns |
| `frontend-mobile-development` | `directory.html`, `member-dashboard.html`, `admin.html`, `upperroom-dfw-mobile/` | Accessible Tailwind UI patterns, responsive mobile drawers, Expo offline-first caching & navigation |
| `cloud-infrastructure` | `deploy/`, `amplify.yml`, `docker-compose.floci.yml`, `.github/workflows/` | AWS Amplify WEB_COMPUTE, S3 bucket hygiene, CloudFront cache invalidation, Route53 DNS, CI/CD release gates |

---

## 3. Turning Upper Room DFW Specialist Playbooks Knowledge Into Live SaaS Product Features

Rather than only helping developers in chat, we can distill the specialist prompts & checklists from Upper Room DFW Specialist Playbooks into **3 live features inside Upper Room DFW** powered by Upper Room DFW Semantic Engine + Gemini (`gemini-3.5-flash-lite`):

### Feature A — Admin SEO & Content Copilot (`admin.html` Content Studio)
- **Endpoint:** `POST /api/platform/seo-copilot` (`adminRequired`)
- **Knowledge source:** Distilled `seo-technical-optimization` + `seo-content-creation` checklists + live Upper Room DFW Semantic Engine `blog` overlap scores.
- **What it does:** Admin enters a DFW city/topic (or clicks an existing blog post) → checks Upper Room DFW Semantic Engine for cannibalization against existing 96 posts → Gemini generates an E-E-A-T meta title, meta description, FAQ schema ideas, and internal links to matching verified DFW churches!

### Feature B — Member AI Church Listing Optimizer (`member-dashboard.html`)
- **Endpoint:** `POST /api/listings/optimize` (`authRequired`, rate-limited)
- **Knowledge source:** Distilled local SEO + copywriting rubric + Upper Room DFW Semantic Engine `churches` neighborhood context.
- **What it does:** Church partner clicks **"Optimize My Listing with AI"** → Gemini rewrites a sparse description into a welcoming, accurate DFW local-SEO profile, suggests missing program tags (`Youth`, `Bilingual`, `Small Groups`, `Outreach`), and scores profile completeness without inventing false facts.

### Feature C — Admin Security & Billing Health Scanner (`scripts/verify-all.js` + `admin.html`)
- **Knowledge source:** Distilled `security-scanning` + `payment-processing` + `database-design` playbooks.
- **What it does:** Extends `scripts/verify-all.js` with `npm audit --omit=dev` (high/critical CVE check), Stripe webhook/price-ID config verification, SQLite index & WAL health checks, and JSON-LD schema validation on `churches/*.html`.

---

## 4. Knowledge Storage & Context Efficiency Strategy

```text
ai-upper-room-dir/
├── .agents/
│   ├── plugins/
│   │   ├── superpowers/              # Already installed (process discipline)
│   │   └── urdfw-playbooks/         # Curated subset of ~10 relevant plugins ONLY
│   │       ├── plugin.json           # Native Antigravity plugin manifest
│   │       ├── agents/               # Selected specialist subagents (.md)
│   │       └── skills/               # Selected domain skills (SKILL.md)
│   └── skills/
│       └── urdfw-*/SKILL.md          # Project-specific skills (already live)
└── docs/
    ├── PINECONE-PLAN.md
    ├── SUPERPOWERS-PLAN.md
    └── WSHOBSON-AGENTS-PLAN.md       # This blueprint
```

### Indexing Into Upper Room DFW Semantic Engine (`playbooks` Namespace)
- Keep `docs` focused on Upper Room DFW's own docs & `urdfw-*` skills (~70 chunks).
- Add an optional `playbooks` namespace (`PINECONE_NAMESPACE_PLAYBOOKS=playbooks`) specifically for curated `urdfw-playbooks` specialist `.md` files so:
  - Engineering agents and Admin Copilot can query specialist patterns semantically on demand.
  - Zero bloat is injected into every chat turn (progressive disclosure!).
  - `.agents/**` stays 100% excluded from public S3 (`deploy:s3`) and Amplify static hosting (`scripts/build-amplify-bundle.js`).

---

## 5. Phased Execution Roadmap

1. **Phase 1 — Sparse Import & Curation (No Bloat)**
   - Shallow-clone Upper Room DFW Specialist Playbooks into a temporary staging path, copy **only** the 10 stack-matched plugins' agents & skills into `.agents/plugins/urdfw-playbooks/`, create a native Antigravity `plugin.json`, and clean up the staging clone.
2. **Phase 2 — Upper Room DFW Semantic Engine `playbooks` Namespace + `AGENTS.md` Routing**
   - Add `playbooks` namespace support in `server/services/pinecone.js` (`scripts/sync-pinecone.js --namespace=playbooks`) and update `AGENTS.md` with clear routing rules (when to invoke Superpowers vs curated specialists).
3. **Phase 3 — Ship Live SaaS AI Features (Powered by Gemini + Upper Room DFW Semantic Engine)**
   - Build `POST /api/platform/seo-copilot` + wire into Admin Content Studio (`js/platform/26-blog-admin.js`).
   - Build `POST /api/listings/optimize` + wire into Member Dashboard (`js/member-dashboard.js`).
   - Add automated security/SEO/schema checks to `scripts/verify-all.js`.
4. **Phase 4 — Full Audit & Verification Gate**
   - Run `npm run verify:all`, verify `.agents/plugins/urdfw-playbooks` is excluded from `deploy:s3` & `build-amplify-bundle.js`, verify live Upper Room DFW Semantic Engine `playbooks` queries & Gemini endpoints, and fix any issues caught.
