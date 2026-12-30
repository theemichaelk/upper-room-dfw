# Upper Room DFW Engineering Workflows Blueprint

> **Status:** Implemented & Verified (Phases 1–4 live — 15 core skills + 6 custom URDFW skills + CI verify gate)
> **Scope:** Strictly inside `ai-upper-room-dir` (100% self-contained, zero external repo connections).
> **Goal:** Maintain Upper Room DFW Engineering Workflows as a workspace-scoped engineering methodology, skill library, and verification harness across every folder, script, `.md` doc, CI workflow, and live SaaS surface (Web + API + Semantic Engine + Mobile).

---

## 1. Where Upper Room DFW Engineering Workflows Lives Inside This Folder

Antigravity automatically discovers workspace customizations under `.agents/` inside the project root (`ai-upper-room-dir`):

```text
ai-upper-room-dir/
├── AGENTS.md                           # Root workspace rules & Iron Laws
├── .agents/
│   ├── plugins/
│   │   └── superpowers/                # Self-contained Upper Room DFW Engineering Workflows
│   │       ├── .antigravity-plugin/plugin.json
│   │       └── skills/                 # Core methodology skills (15)
│   │           ├── brainstorming/SKILL.md
│   │           ├── writing-plans/SKILL.md
│   │           ├── executing-plans/SKILL.md
│   │           ├── test-driven-development/SKILL.md
│   │           ├── systematic-debugging/SKILL.md
│   │           ├── verification-before-completion/SKILL.md
│   │           ├── requesting-code-review/SKILL.md
│   │           ├── dispatching-parallel-agents/SKILL.md
│   │           ├── subagent-driven-development/SKILL.md
│   │           ├── using-git-worktrees/SKILL.md
│   │           ├── finishing-a-development-branch/SKILL.md
│   │           └── writing-skills/SKILL.md
│   └── skills/                         # Custom Upper Room DFW domain skills (built with `writing-skills`)
│       ├── urdfw-backend-security/SKILL.md
│       ├── urdfw-church-catalog/SKILL.md
│       ├── urdfw-blog-seo-drip/SKILL.md
│       ├── urdfw-frontend-portal/SKILL.md
│       ├── urdfw-mobile-sync/SKILL.md
│       └── urdfw-release-gate/SKILL.md
├── docs/
│   ├── PINECONE-PLAN.md                # Semantic search spec
│   ├── SUPERPOWERS-PLAN.md             # This blueprint
│   ├── FLOCI-AND-QP-ENV.md             # Local AWS emulation guide
│   ├── plans/                          # `writing-plans` output (YYYY-MM-DD-<feature>.md)
│   └── specs/                          # Approved design specs from `brainstorming`
```

> **Deploy safety rule:** Exclude `.agents/**` and `docs/plans/**` in `package.json` (`deploy:s3`), `scripts/audit-injection.js`, `scripts/sanitize-audit.js`, and `scripts/build-amplify-bundle.js` so internal engineering skills and plans are never uploaded to public S3 (`s3://upperroomdfw.com`).

---

## 2. Folder-by-Folder Action Map (How Superpowers Governs Every Part of the SaaS)

| SaaS Folder / Surface | Upstream Superpowers Skills Applied | Custom URDFW Skill & Iron Laws | Automated Gate / Verification |
|---|---|---|---|
| `server/` (Express, SQLite, Stripe, Auth, Upper Room DFW Semantic Engine) | `test-driven-development`, `systematic-debugging`, `requesting-code-review` | **`urdfw-backend-security`**: Write failing regression test first; enforce `authRequired`/`adminRequired` RBAC; never allow passwordless login or self-escalation; isolate rate limiters; wrap async routes; idempotent Stripe webhooks. | `npm run test:api` + `npm run test:pinecone` |
| `js/`, `js/platform/`, root `*.html`, `css/` | `brainstorming`, `writing-plans`, `verification-before-completion` | **`urdfw-frontend-portal`**: Escape all dynamic DOM strings (`textContent`/`escHtml`); never fall back to fake local auth on HTTP 4xx/5xx; keep `admin-loader.js` slim; validate `http(s)://` on redirects (`go.html`). | `npm run test:features` + `npm run audit:injection` |
| `churches/`, `data/churches.json`, `scripts/generate-church.js` | `executing-plans`, `verification-before-completion` | **`urdfw-church-catalog`**: Zero duplicate `name+area` entries; 1-to-1 match between `data/churches.json` and `churches/*.html`; escape apostrophes in `onclick`; no placeholder text; auto-run sitemap + Upper Room DFW Semantic Engine `churches` sync. | `npm run pinecone:audit` + 200-status check on all church HTML |
| `blog/`, `data/blog-posts.json`, `scripts/publish-due-blog.js`, `.github/workflows/blog-drip.yml` | `writing-plans`, `verification-before-completion` | **`urdfw-blog-seo-drip`**: Check Upper Room DFW Semantic Engine blog overlap before scheduling new articles; always run `inject-platform.js` after `generate-blog.js`/`generate-sitemap.js` (0 injection warnings); sync `blog` namespace to Upper Room DFW Semantic Engine. | `npm run audit:injection` (0 warnings) + `npm run pinecone:sync -- --namespace=blog` |
| `deploy/`, `amplify.yml`, `scripts/push-env-to-amplify.js`, `PRODUCTION_CHECKLIST.md` | `finishing-a-development-branch`, `verification-before-completion` | **`urdfw-release-gate`**: Block deploy if any secret (`pcsk_`, `sk_live_`, hardcoded passwords, `JWT_SECRET`) exists in tracked files; verify S3 excludes `.agents/`, `.env`, `server/`, `scripts/`; verify CloudFront invalidation. | `npm run test:all` + `npm run test:pinecone` + secret scan |
| `upperroom-dfw-mobile/` (Expo / React Native) | `dispatching-parallel-agents`, `verification-before-completion` | **`urdfw-mobile-sync`**: Keep `src/api.ts` contracts in sync with `server/routes/index.js` (`/listings`, `/listings/semantic-search`, `/listings/:id/similar`, `/stats/public`); preserve offline cache fallback. | `npm --prefix upperroom-dfw-mobile run audit:offline` + `typecheck` |

---

## 3. `.md` Ecosystem + Upper Room DFW Semantic Engine Synergies

Combining Upper Room DFW Engineering Workflows with your live **Upper Room DFW Semantic Engine `docs` namespace** turns static `.md` files into an active, searchable engineering brain:

1. **Structured `.md` Lifecycle (`docs/specs/` → `docs/plans/` → `AGENTS.md`)**
   - **`brainstorming`** saves approved feature specs to `docs/specs/YYYY-MM-DD-<topic>.md`.
   - **`writing-plans`** breaks specs into atomic, verifiable tasks in `docs/plans/YYYY-MM-DD-<feature>.md`.
   - **`writing-skills`** captures recurring fixes/runbooks into `.agents/skills/urdfw-*/SKILL.md` so mistakes (like blank-line bloat or un-injected blog pages) never recur.
2. **Index Skills & Plans into Upper Room DFW Semantic Engine `docs` Namespace**
   - Extend `loadMarkdownDocChunks()` in `server/services/pinecone.js` to also index `docs/plans/*.md`, `docs/specs/*.md`, and `.agents/skills/urdfw-*/SKILL.md`.
   - Result: both **this chat** and the **Admin Content Studio `.md Docs Search`** (`admin.html`) can semantically query every architecture decision, checklist, deployment step, and skill!
3. **In-App Admin Operations Runbook (Optional Product Feature)**
   - Reuse the `POST /api/platform/pinecone/search-docs` endpoint inside `admin.html` as an **"Ops Runbook Assistant"** so church admins/staff can instantly look up workflows (*"How do I approve a church claim?"*, *"How do I run a blog drip?"*, *"How do I check Stripe status?"*).

---

## 4. Parallel & Multi-Agent Workflows Inside This Repo

Using `dispatching-parallel-agents` + `subagent-driven-development` + `using-git-worktrees`:

- **Full-Stack Feature Fan-Out:**
  - *Worker 1 (Backend):* `server/routes/`, `server/services/`, `scripts/test-*.js`
  - *Worker 2 (Frontend):* `js/`, `js/platform/`, `*.html`, `css/`
  - *Worker 3 (Mobile):* `upperroom-dfw-mobile/src/`
  - *Reviewer (`requesting-code-review` + `verification-before-completion`):* Reviews diff against `AGENTS.md` Iron Laws and runs the full verification suite before any merge or deploy.
- **Automated PR / CI Verification (`.github/workflows/`):**
  - Add a GitHub Actions workflow (`ci-verify.yml`) running `audit:injection`, `audit:duplicates`, `audit:sanitize`, secret leak checks, and Node 22 API/feature/Upper Room DFW Semantic Engine tests on every push to `main` — turning `verification-before-completion` into an enforced CI gate.

---

## 5. Phased Rollout Plan

1. **Phase 1 — Install & Scope Upper Room DFW Engineering Workflows Inside This Folder**
   - Clone Upper Room DFW Engineering Workflows into `.agents/plugins/superpowers` (removing nested `.git` or registering as a clean vendored/submoduled plugin + adding `plugin.json` for native Antigravity discovery).
   - Update `.gitignore`, `package.json` (`deploy:s3`), `scripts/audit-injection.js`, and `scripts/sanitize-audit.js` so `.agents/` is excluded from public web builds & S3 deploys.
2. **Phase 2 — Author 6 Custom Upper Room DFW Domain Skills (`.agents/skills/urdfw-*/SKILL.md`)**
   - `urdfw-backend-security`, `urdfw-frontend-portal`, `urdfw-church-catalog`, `urdfw-blog-seo-drip`, `urdfw-mobile-sync`, and `urdfw-release-gate` — each written in Superpowers `SKILL.md` format (YAML frontmatter, Iron Laws, step-by-step checklists, verification commands).
   - Create `docs/specs/` and `docs/plans/` directories + update `AGENTS.md` to reference all skills and enforce the Superpowers workflow (`brainstorming → writing-plans → executing-plans/TDD → verification-before-completion`).
3. **Phase 3 — Connect `.md` Skills & Plans to Upper Room DFW Semantic Engine + CI Gate**
   - Extend `server/services/pinecone.js` (`loadMarkdownDocChunks`) to index `docs/plans/*.md`, `docs/specs/*.md`, and `.agents/skills/urdfw-*/SKILL.md`, then run `npm run pinecone:sync -- --namespace=docs`.
   - Add `.github/workflows/ci-verify.yml` + `npm run verify:all` single-command verification gate (`test:api` + `test:features` + `test:pinecone` + `audit:injection` + secret scan).
4. **Phase 4 — Verify & Audit Everything**
   - Confirm Antigravity discovers the plugin & skills cleanly, verify `deploy:s3` excludes `.agents/`, verify `npm run verify:all` passes 100%, and verify live Upper Room DFW Semantic Engine `docs` search returns the new skills and plans!
