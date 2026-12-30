# Upper Room DFW — Workspace Agent Rules

## Strict Scope
- Work **exclusively** inside this repository folder (`ai-upper-room-dir`). Do not create or modify project files outside this folder.
- Keep `.agents/`, `.github/`, `docs/`, and `upperroom-dfw-mobile/` excluded from public S3 (`deploy:s3`) and Amplify static hosting (`scripts/build-amplify-bundle.js`).
- Keep the repository 100% self-contained with zero external upstream remotes, zero git submodules, and zero nested `.agents/.git` repositories.

## Engineering Workflow (Upper Room DFW Engineering Workflows + Specialist Playbooks)
This workspace pairs two complementary customization layers inside `.agents/`:
- **Process discipline:** `.agents/plugins/superpowers/` (Upper Room DFW Engineering Workflows — 15 core skills: `brainstorming`, `writing-plans`, `test-driven-development`, `systematic-debugging`, `verification-before-completion`, etc.).
- **Domain specialists:** `.agents/plugins/urdfw-playbooks/` (curated 10-plugin subset of Upper Room DFW Specialist Playbooks — 39 skills & 34 specialist agents covering RAG/LLM, Stripe billing, technical & content SEO, OWASP/SAST security, Express/SQLite, mobile, and AWS cloud; see `.agents/plugins/urdfw-playbooks/CATALOG.md`).
- **Project-specific Iron Laws:** `.agents/skills/urdfw-*/SKILL.md` (7 Upper Room DFW skills) + `.agents/skills/ui-ux-pro-max/SKILL.md` (UI/UX Pro Max design intelligence: 80 styles, 194 palettes, 74 font pairings, 141 UX guidelines, 23 stacks, and searchable `scripts/search.py`).

1. **Design before coding:** Use `brainstorming` → save approved specs to `docs/specs/YYYY-MM-DD-<topic>.md`.
2. **Plan before editing:** Use `writing-plans` → save atomic implementation plans to `docs/plans/YYYY-MM-DD-<feature>.md`.
3. **Debug & build with discipline:** Use `test-driven-development` and `systematic-debugging` (reproduce → isolate root cause → failing check → targeted fix).
4. **Verify before completion:** Never claim completion without fresh passing output from `npm run verify:all`.

### Domain Skills (`.agents/skills/`)
- `urdfw-backend-security` — Express API, auth/RBAC, rate limits, SQLite, Stripe webhooks, entitlements, semantic engine (`server/`)
- `urdfw-frontend-portal` — HTML pages, `js/`, `js/platform/`, 3D hero & FX (`js/hero-dfw-3d.js`, `js/urdfw-fx.js`), XSS escaping, API bridge, `go.html`
- `ui-ux-pro-max` — Full UI/UX Pro Max design intelligence (`SKILL.md`, `references/quick-reference.md`, `references/pro-rules.md`, 141 UX guidelines, WCAG 2.2 AA accessibility, touch/interaction, typography, and `html-tailwind` / `threejs` / `react-native` stack rules)
- `urdfw-church-catalog` — `data/churches.json`, `churches/*.html`, `scripts/generate-church.js`, sitemap parity
- `urdfw-blog-seo-drip` — `data/blog-posts.json`, `blog/*.html`, `scripts/publish-due-blog.js`, overlap audits
- `urdfw-mobile-sync` — Expo / React Native companion app (`upperroom-dfw-mobile/`)
- `urdfw-release-gate` — Secret scans, S3/Amplify excludes, repo isolation, CI verification before release
- `urdfw-maps-discovery` — Self-contained DFW Church Discovery & Enrichment Engine (native Go binary / Docker / CSV-JSONL staging, deduplication, safe outreach export, Admin approval workflow)
- `urdfw-document-ocr` — Upper Room DFW Smart Document Scanner (Option A hybrid local PaddleOCR 3.0 `PP-OCRv5`/`PP-StructureV3` worker + automatic Gemini/OpenRouter Cloud Vision failover for church flyers, bulletins/sermon PDFs, and directory/verification intake)

## Security & Secrets
- **Never** commit real credentials, API keys, or passwords (`ADMIN_PASSWORD`, `JWT_SECRET`, `PINECONE_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `FAL_API_KEY`, `STRIPE_SECRET_KEY`, SMTP keys) into tracked code, `.md` docs, or `deploy/*.json`.
- Store secrets strictly in local `.env` (gitignored) or AWS Amplify environment variables.
- Always enforce authentication, admin RBAC, and subscription entitlements (`server/services/entitlements.js`) on state-changing routes in `server/routes/index.js`.
- Escape user-supplied strings before injecting into DOM `innerHTML` and validate `http://`/`https://` on any redirect URL.

## Upper Room DFW Semantic Engine Conventions
- Single serverless vector index (`PINECONE_INDEX`, default `upper-room-dfw`) with integrated embeddings (`llama-text-embed-v2`, `field_map.text = "chunk_text"`) and reranker (`bge-reranker-v2-m3`).
- Four canonical namespaces:
  - `churches` — live church listings from SQLite / `data/churches.json`
  - `blog` — published blog posts from `data/blog-posts.json`
  - `docs` — `README.md`, `AGENTS.md`, `PRODUCTION_CHECKLIST.md`, `deploy/README-DEPLOY.md`, `docs/**/*.md`, and `.agents/skills/*/SKILL.md`
  - `playbooks` — curated specialist playbooks from `.agents/plugins/urdfw-playbooks/`
- Every semantic-engine-backed feature must gracefully fall back to local TF-IDF / SQLite search when `PINECONE_API_KEY` is unset or unreachable.
- Run `npm run pinecone:sync` after bulk edits to churches, blog posts, specs, plans, or domain skills.

## Multi-Provider AI Studio, Official CLI & Automation
- **AI Providers (`server/services/ai-providers.js` + `server/services/antigravity-cli.js`):** Option A primary local routing via official **Antigravity CLI (`agy`) Headless Mode** (`agy -p "<prompt>" --model gemini-4-carbon-low --output-format json --disable-slash-commands` with zero-shell spawn & bounded concurrency), failing over automatically to **Google Gemini REST API** (`gemini-3.5-flash-lite`, `gemini-4-hydrogen/neon/carbon`, `gemini-nano-banana-3`, `gemini-3.8-flash-lite-tts`), **OpenRouter**, and **Fal AI** (`fal-ai/flux/schnell`, `fal-ai/kokoro/american-english`).
- **AI Studio (`server/services/ai-studio.js` + `js/platform/29-ai-studio.js`):** Notebook Infographic Maker (SVG + PNG + optional Nano Banana/Fal poster), 2-Host Notebook Audio Overview + playable WAV, Visual Studio, and Multi-Model Content / Google Flow / Gemini Tasks packs — live in both `admin.html` (`AI Studio & Keys`) and `member-dashboard.html` (`AI Studio`). See `docs/AI-STUDIO-ARCHITECTURE.md`.
- **Official CLI & Automation (`cli/urdfw.js`, `GET /api/cli`, `GET /api/openapi.json`):** Zero-dependency `urdfw` CLI (17 commands, `--json` output on every command, scoped `URDFW_API_KEY`), OpenAPI 3.1, and signed HMAC-SHA256 outbound webhooks. See `docs/LLM-MCP-CLI-AUTOMATION.md`.
- **Church Discovery Engine (`server/services/maps-discovery.js` + `js/platform/31-admin-church-discovery.js`):** Staged DFW church discovery via native binary (`tools/bin/urdfw-maps-scraper.exe`), Docker fallback, or direct CSV/JSONL import with automatic deduplication against SQLite `listings` and one-click Admin verified publish. See `docs/CHURCH-DISCOVERY-ENGINE.md`.

- **Smart Document Scanner (`server/services/ocr-engine.js` + `tools/ocr/urdfw_ocr.py` + `js/platform/32-smart-scanner.js`):** Option A hybrid local PaddleOCR 3.0 worker + automatic Gemini/OpenRouter Cloud Vision failover powering Flyer → Event, Bulletin/Sermon PDF → AI Studio, and Verification/Directory PDF → Staged Church Discovery (`urdfw ocr status|scan`).
- **Verification Before Finishing:** Run `npm run verify:all` (covers all 9 domain skills, self-contained repo isolation, 89 church JSON-LD schemas, deploy excludes, zero committed secrets, `audit:injection`, `audit:duplicates`, mobile `audit:offline`, and all live suites including `test:ocr`).
- Use Node 22 (`fnm exec --using=22`) for local server runs when `better-sqlite3` targets `NODE_MODULE_VERSION 127`.
