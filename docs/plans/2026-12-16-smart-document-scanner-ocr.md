# Upper Room DFW Smart Document Scanner (Hybrid PaddleOCR + Cloud Vision) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the self-contained **Upper Room DFW Smart Document Scanner** (Option A: Local PaddleOCR 3.0 `PP-OCRv5`/`PP-StructureV3` runner + automatic Gemini/OpenRouter Cloud Vision failover) powering Event Flyer → Live Event, Bulletin/Sermon PDF → AI Studio, and Verification/Directory PDF → Staged Church Discovery across REST API, Admin & Member Portals, `urdfw` CLI, and domain skill.

**Architecture:** A non-blocking Node.js service (`server/services/ocr-engine.js`) coordinates an optional local Python worker (`tools/ocr/urdfw_ocr.py`) with automatic cloud multimodal failover via existing `ai-providers.js` keys. Scan history persists in SQLite (`ocr_scans`), UI lives in a dedicated modular frontend script (`js/platform/32-smart-scanner.js`), and heavy Python weights stay strictly outside the 1 GB production Docker container and S3 static site.

**Tech Stack:** Node.js 22 (Express, `better-sqlite3`), Python 3.11 (`paddleocr>=3.0.0` optional local venv), Gemini/OpenRouter Vision REST APIs, Vanilla JS + Tailwind CSS, `cli/urdfw.js`.

**Spec:** `docs/specs/2026-12-16-smart-document-scanner-ocr.md`

## Global Constraints
- Work exclusively inside `E:\OneDrive\Documents\Factory AI.02.20.26\ai-upper-room-dir`.
- Zero external git remotes, zero submodules, zero nested `.agents/.git` directories.
- Zero third-party vendor branding (`PaddlePaddle`, `PaddleOCR`, `obra`, `pinecone`, `wshobson`) on public-facing HTML/copy — brand publicly as **Upper Room DFW Smart Document Scanner**.
- Zero committed API keys or passwords; keep `tools/` and `.venv-ocr/` excluded from S3, Amplify, Docker, and git.
- `GET /api/health` must remain non-blocking (`<5ms`, zero `spawnSync` calls).
- Allowed OCR uploads strictly limited to `image/jpeg`, `image/png`, `image/webp`, `application/pdf`, max 8 MB decoded.

## Review Focus
- **Oversized or malicious uploads (`> 8 MB`, `image/svg+xml`, `text/html`, `../` filenames):** Must reject with HTTP `400` before touching disk or calling any vision/OCR engine (pinned in Task 3).
- **Local Python/PaddleOCR missing or crashing on Windows:** `scanDocument()` must seamlessly fall back to Gemini Vision without surfacing a 500 error or leaving orphan temp files in `os.tmpdir()` (pinned in Task 2).
- **Free-tier member attempting to call `POST /api/ocr/scan` or non-admin calling `POST /api/ocr/stage-discovery`:** Must return HTTP `403` with clear plan/RBAC message (pinned in Task 3).
- **Bilingual English/Spanish flyer with partial fields (e.g. missing year or address):** Normalizer must still return valid JSON with safe defaults instead of throwing `JSON.parse` errors (pinned in Task 2).
- **Cloud production `tsbr-prod-ec2` (1 GB RAM):** `DISABLE_LOCAL_OCR=1` or cloud env detection must skip local Python completely and serve scans cleanly via Gemini Vision with zero memory spike (pinned in Task 2 & Task 6).

---

### File Map
- Create: `.agents/skills/urdfw-document-ocr/SKILL.md` — Self-contained domain skill documenting PP-OCRv5/PP-StructureV3 + Hybrid Failover conventions.
- Create: `tools/ocr/urdfw_ocr.py` & `tools/ocr/requirements.txt` — Self-contained local Python PaddleOCR 3.0 CLI worker (`--input`, `--mode`, `--lang`, JSON stdout).
- Create: `server/services/ocr-engine.js` — Non-blocking status probe, hybrid local PaddleOCR / cloud Gemini+OpenRouter Vision router, structured parsers for `event`, `bulletin`, `directory`, `raw`, and SQLite `ocr_scans` CRUD.
- Modify: `server/db.js` — Add `ocr_scans` table creation.
- Modify: `server/routes/index.js` — Mount `GET /api/ocr/status`, `POST /api/ocr/scan`, `GET /api/ocr/history`, `DELETE /api/ocr/history/:id`, `POST /api/ocr/stage-discovery`, expose `envReady.ocr` in `/api/health`, register `urdfw ocr` in `/api/cli`.
- Modify: `server/services/openapi.js` — Add `/api/ocr/status` and `/api/ocr/scan` paths.
- Create: `js/platform/32-smart-scanner.js` — Admin & Member Smart Document Scanner UI (drag-and-drop upload, live preview, structured output cards, one-click Publish Event / Send to AI Studio / Stage to Discovery).
- Modify: `js/platform/29-ai-studio.js`, `admin.html`, `member-dashboard.html`, `scripts/inject-platform.js` — Wire `32-smart-scanner.js` and add the "Smart Scanner" tab inside AI Studio.
- Modify: `cli/urdfw.js` — Add `urdfw ocr status` and `urdfw ocr scan <file> [--mode ...] [--lang ...] [--json]`.
- Create: `scripts/test-ocr-scanner.js` — End-to-end automated OCR test suite (auth, validation, live scan, CLI, cleanup).
- Modify: `scripts/verify-all.js`, `package.json`, `.gitignore`, `.dockerignore`, `AGENTS.md`, `docs/AI-STUDIO-ARCHITECTURE.md` — Register `urdfw-document-ocr` skill, `test:ocr` npm script, git/Docker excludes, and docs.

---

### Task 1: Self-Contained Skill, Local PaddleOCR Worker & Excludes

**Files:**
- Create: `.agents/skills/urdfw-document-ocr/SKILL.md`
- Create: `tools/ocr/urdfw_ocr.py`
- Create: `tools/ocr/requirements.txt`
- Modify: `.gitignore`, `.dockerignore`

**Interfaces:**
- Produces: CLI contract `python tools/ocr/urdfw_ocr.py --input <path> --mode <raw|event|bulletin|directory> --lang <en|es>` → stdout JSON `{ "ok": true, "engine": "paddleocr", "pipeline": "PP-OCRv5|PP-StructureV3", "text": "...", "markdown": "...", "blocks": [...], "confidence": 0.96 }`.

- [ ] **Step 1: Add `.venv-ocr/` and `tools/ocr/__pycache__/` to `.gitignore` and `.dockerignore`**
  Verify `tools/` remains excluded from S3 sync and Docker context.
- [ ] **Step 2: Create `.agents/skills/urdfw-document-ocr/SKILL.md`**
  Include valid YAML frontmatter (`name: urdfw-document-ocr`, `description: ...`), hybrid local/cloud iron laws, MIME/size security limits, and verification commands.
- [ ] **Step 3: Create `tools/ocr/requirements.txt` and `tools/ocr/urdfw_ocr.py`**
  Support `--check` (fast JSON import/version probe) and `--input <file> --mode <mode> --lang <en|es>`:
  - Uses `PPStructureV3` when `mode` is `bulletin` or `directory` (or input is `.pdf`), falling back cleanly to `PaddleOCR(use_textline_orientation=True, lang=...)` (`PP-OCRv5`) for single flyers/images.
  - Emits pure JSON to `stdout` and suppresses verbose framework logs to `stderr`.
- [ ] **Step 4: Verify Python syntax & `--check` contract**
  Run: `python -m py_compile tools/ocr/urdfw_ocr.py && python tools/ocr/urdfw_ocr.py --check`
  Expected: Exit `0`, valid JSON `{ "ok": true, "installed": true|false, ... }`.

---

### Task 2: SQLite `ocr_scans` Table & Hybrid OCR Engine Service

**Files:**
- Modify: `server/db.js`
- Create: `server/services/ocr-engine.js`

**Interfaces:**
- Consumes: `server/services/ai-providers.js` (`resolveProviderConfig`, `generateTextSmart`)
- Produces:
  - `getOcrStatus(db)` → `{ ok, localPaddleOcr: { available, pythonPath, version, reason }, cloudVision: { gemini, openrouter }, preferredEngine, limits: { maxBytes: 8388608, allowedMimeTypes } }`
  - `validateUpload({ filename, mimeType, dataBase64 })` → `{ buffer, safeFilename, mimeType }` (throws `400` error on invalid MIME, SVG/HTML, or `> 8 MB`)
  - `scanDocument(db, { buffer, filename, mimeType, mode, language, preferEngine, clientId, ownerEmail })` → `{ id, engine, model, mode, rawText, markdown, structured, confidence, fallbackUsed, createdAt }`
  - `listScans(db, { ownerEmail, isAdmin, limit })` & `deleteScan(db, id, { ownerEmail, isAdmin })`

- [ ] **Step 1: Add `ocr_scans` table in `server/db.js`**
  Columns: `id TEXT PRIMARY KEY`, `owner_email TEXT NOT NULL`, `client_id TEXT`, `filename TEXT`, `mime_type TEXT`, `mode TEXT NOT NULL`, `engine TEXT NOT NULL`, `raw_text TEXT`, `structured_json TEXT`, `confidence REAL`, `created_at TEXT NOT NULL`.
- [ ] **Step 2: Implement `server/services/ocr-engine.js`**
  - Non-blocking `getOcrStatus()` (5-minute cache + background async `python tools/ocr/urdfw_ocr.py --check`; disabled automatically when `DISABLE_LOCAL_OCR=1` or cloud env detected).
  - Bounded local spawn semaphore (max 2 concurrent Python workers, `shell: false`, 60s timeout, guaranteed `fs.unlinkSync` cleanup in `finally`).
  - Cloud Vision runner calling Gemini `generateContent` with `inlineData: { mimeType, data: buffer.toString('base64') }` (and OpenRouter multimodal image fallback), using strict JSON prompts tailored per mode (`event`, `bulletin`, `directory`, `raw`) plus safe fallback parser for partial bilingual flyers.
- [ ] **Step 3: Syntax & unit verification**
  Run: `fnm exec --using=22 -- node --check server/services/ocr-engine.js server/db.js`
  Expected: Exit `0`.

---

### Task 3: REST Routes, OpenAPI 3.1 & Discovery Staging Endpoint

**Files:**
- Modify: `server/routes/index.js`
- Modify: `server/services/openapi.js`
- Modify: `server/services/maps-discovery.js` (export or reuse candidate staging helper if needed)

**Interfaces:**
- Consumes: `server/services/ocr-engine.js`, `server/services/entitlements.js`, `server/services/maps-discovery.js`
- Produces:
  - `GET /api/ocr/status` (authRequired)
  - `POST /api/ocr/scan` (authRequired + Standard/Premium/Admin plan check + `express.json({ limit: '12mb' })`)
  - `GET /api/ocr/history` (authRequired, RBAC-scoped)
  - `DELETE /api/ocr/history/:id` (authRequired, RBAC-scoped)
  - `POST /api/ocr/stage-discovery` (adminRequired — stages extracted church entries into `discovery_jobs` + `discovery_candidates` with automatic SQLite duplicate detection)
  - `GET /api/health` includes `envReady.ocr`
  - `GET /api/cli` includes `urdfw ocr status|scan`

- [ ] **Step 1: Wire OCR endpoints and health/CLI metadata in `server/routes/index.js`**
  Enforce plan entitlement (`admin` OR `Standard`/`Premium` plan; Free users get `403` with upgrade guidance).
- [ ] **Step 2: Add `/api/ocr/status` and `/api/ocr/scan` to `server/services/openapi.js` and regenerate `.well-known/openapi.json`**
- [ ] **Step 3: Syntax check**
  Run: `fnm exec --using=22 -- node --check server/routes/index.js server/services/openapi.js`
  Expected: Exit `0`.

---

### Task 4: Admin & Member Portal Smart Document Scanner UI

**Files:**
- Create: `js/platform/32-smart-scanner.js`
- Modify: `js/platform/29-ai-studio.js`
- Modify: `admin.html`, `member-dashboard.html`, `scripts/inject-platform.js`

**Interfaces:**
- Consumes: `GET /api/ocr/status`, `POST /api/ocr/scan`, `GET /api/ocr/history`, `DELETE /api/ocr/history/:id`, `POST /api/events`, `POST /api/ocr/stage-discovery`
- Produces: `window.URDFWPlatform.renderSmartScannerPanel(container, { isAdmin, client })` mounted as a 5th sub-tab ("Smart Scanner") inside AI Studio on both `admin.html` and `member-dashboard.html`.

- [ ] **Step 1: Create `js/platform/32-smart-scanner.js`**
  - Clean Upper Room DFW branding ("Smart Document Scanner" — zero external vendor names).
  - Accessible drag-and-drop file picker (`accept="image/jpeg,image/png,image/webp,application/pdf"`), mode selector (`Event Flyer → Live Event`, `Bulletin / Sermon PDF → AI Studio`, plus Admin-only `Directory / Verification PDF → Discovery`), language toggle (`English / Bilingual ES-EN`).
  - Live engine badge (`Local OCR` or `Cloud Vision`), structured field preview (all user/OCR text escaped via `P.esc`), and one-click action buttons:
    - **Publish Event** (calls `POST /api/events`)
    - **Send to AI Studio** (switches to Infographic / Audio / Content sub-tab and pre-populates `sourceText` & `topic`)
    - **Stage to Church Discovery** (Admin only; calls `POST /api/ocr/stage-discovery`)
  - Recent Scans history list with delete button.
- [ ] **Step 2: Register tab in `js/platform/29-ai-studio.js` and load `js/platform/32-smart-scanner.js` in `admin.html`, `member-dashboard.html`, and `scripts/inject-platform.js`**
- [ ] **Step 3: Syntax check**
  Run: `fnm exec --using=22 -- node --check js/platform/32-smart-scanner.js js/platform/29-ai-studio.js`
  Expected: Exit `0`.

---

### Task 5: Official CLI (`urdfw ocr`), Docs & Automated Test Suite

**Files:**
- Modify: `cli/urdfw.js`
- Create: `scripts/test-ocr-scanner.js`
- Modify: `scripts/verify-all.js`, `package.json`, `AGENTS.md`, `docs/AI-STUDIO-ARCHITECTURE.md`

**Interfaces:**
- Produces:
  - `urdfw ocr status [--json]`
  - `urdfw ocr scan <filePath> [--mode event|bulletin|directory|raw] [--lang en|es] [--json]`
  - `npm run test:ocr`

- [ ] **Step 1: Add `ocr` subcommands to `cli/urdfw.js`**
  Reads `<filePath>` from disk, detects MIME type from extension (`.jpg`, `.jpeg`, `.png`, `.webp`, `.pdf`), base64-encodes, calls `POST /api/ocr/scan`, prints clean summary or `--json`.
- [ ] **Step 2: Create `scripts/test-ocr-scanner.js`**
  Tests:
  1. `GET /api/health` exposes `envReady.ocr` boolean.
  2. `GET /api/ocr/status` rejects unauthenticated (`401`) and returns status when authenticated.
  3. `POST /api/ocr/scan` rejects invalid MIME (`image/svg+xml` → `400`) and oversized payload (`> 8 MB` → `400`).
  4. `POST /api/ocr/scan` rejects Free-tier member (`403`) and `POST /api/ocr/stage-discovery` rejects non-admin (`403`).
  5. Live scan of a synthetic church event flyer PNG (`mode: 'event'`) succeeds (`200`), returns structured event JSON, persists in `GET /api/ocr/history`, and deletes cleanly on teardown.
  6. CLI smoke checks: `urdfw ocr status --json` and `urdfw ocr scan <sample.png> --mode event --json`.
- [ ] **Step 3: Register `urdfw-document-ocr` skill and `test-ocr-scanner.js` in `scripts/verify-all.js`, add `"test:ocr"` in `package.json`, and update `AGENTS.md` + `docs/AI-STUDIO-ARCHITECTURE.md`**

---

### Task 6: Local Verification, Semantic Sync & Production Deploy (`https://upperroomdfw.com`)

**Files:**
- Live AWS deploy (`s3://upperroomdfw-web-072320589330`, CloudFront `E2L265MIECK0RZ`, ECR `upper-room-dfw:latest`, EC2 `i-00e100431d0c38fce`)

- [ ] **Step 1: Restart local server & run `scripts/test-ocr-scanner.js`**
  Run: `fnm exec --using=22 -- node scripts/test-ocr-scanner.js`
  Expected: All checks PASS (`0 failed`).
- [ ] **Step 2: Sync docs to semantic search (`scripts/sync-pinecone.js --only docs`) and run full verification gate**
  Run: `fnm exec --using=22 -- node scripts/verify-all.js`
  Expected: `VERIFY GATE: ALL PASSED` (22/22 checks).
- [ ] **Step 3: Deploy updated static assets + API Docker image (`DISABLE_LOCAL_OCR=1` in cloud `.env`) to `https://upperroomdfw.com`**
  Verify `GET https://upperroomdfw.com/api/health` (`envReady.ocr: true`), `GET https://upperroomdfw.com/api/ocr/status` (authenticated), and live Chrome DevTools check on `/admin.html` (`0` console errors, `0` HTTP 404s).
