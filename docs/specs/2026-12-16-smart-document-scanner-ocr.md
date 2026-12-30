# Upper Room DFW — Smart Document Scanner (Hybrid Local PaddleOCR + Cloud Vision) Spec

**Date:** 2026-12-16  
**Status:** Proposed (Awaiting Approval)  
**Scope:** Exclusively inside `ai-upper-room-dir` (zero external git remotes, zero submodules, zero third-party vendor branding on public pages).

---

## 1. Intent & Why

Pastors, church admins, and Upper Room DFW editors constantly receive church information trapped inside **images and PDFs**: Sunday event flyers, bilingual English/Spanish worship posters, sermon handouts, printed bulletins, 501(c)(3) verification letters, and printed multi-church directories. Today, all of that must be re-typed manually into the Events form, AI Studio, or Church Discovery staging table.

This feature adds a self-contained **Upper Room DFW Smart Document Scanner** that turns uploaded images and PDFs directly into structured, ready-to-publish data across three high-value workflows — while staying **100% safe on the 1 GB RAM `tsbr-prod-ec2` production server**.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. **Church Flyer → Instant Live Event:** Upload a flyer image/PDF (English or Spanish) → extract structured JSON (`title`, `churchName`, `area`, `eventDate`, `times`, `address`, `description`, `confidence`) → one-click pre-fill or publish to `/api/events`.
2. **Bulletin / Sermon PDF → AI Studio Source:** Upload a Sunday bulletin or sermon outline image/PDF → parse clean hierarchical Markdown/text → one-click handoff directly into **AI Studio** (Infographic Maker, 2-Host Notebook Audio Overview, Visual Studio, or SEO Blog Draft).
3. **Verification / Directory PDF → Staged Church Discovery:** Upload a 501(c)(3) letter, church claim proof, or printed church directory sheet → extract structured church rows (`name`, `area`, `address`, `phone`, `website`, `times`, `category`) → stage directly into `discovery_candidates` (reusing the Church Discovery Engine deduplication & Admin one-click publish flow).
4. **Hybrid Execution Engine (Option A):**
   - **Local Workstation (`paddleocr`):** Uses a self-contained Python runner (`tools/ocr/urdfw_ocr.py`, invoking PaddleOCR 3.0 `PP-OCRv5` / `PP-StructureV3`) when available locally (`!isCloudEnv()` and local Python venv/runtime ready) for free, offline, high-accuracy OCR and table/layout parsing.
   - **Cloud Production Failover (`gemini-vision` → `openrouter-vision`):** Automatically switches to connected **Gemini Vision** (`gemini-3.5-flash-lite` / `gemini-4-hydrogen` inline multimodal bytes) or OpenRouter vision when running on `tsbr-prod-ec2` (1 GB RAM) or when local PaddleOCR is not installed — ensuring 24/7 zero-OOM availability on `https://upperroomdfw.com`.
5. **CLI & Skill First-Class Support:**
   - Add `urdfw ocr status|scan <file> [--mode event|bulletin|directory] [--json]` to `cli/urdfw.js` and `GET /api/cli`.
   - Create self-contained domain skill `.agents/skills/urdfw-document-ocr/SKILL.md` (included in `REQUIRED_SKILLS` in `scripts/verify-all.js` and indexed in semantic `docs` namespace).

### Non-Goals
- Running PaddlePaddle/PaddleOCR Python weights inside the 1 GB `t3.micro` production Docker container (would OOM-crash the API).
- Maintaining a live git clone or submodule of `PaddlePaddle/PaddleOCR` inside the repo (violates self-contained isolation gate).
- Allowing unauthenticated anonymous public visitors to upload arbitrary files to OCR endpoints (all scan routes require authenticated Member or Admin session / scoped `X-API-Key`).

### Anti-Goals (Failure Modes Even If Technically Working)
- Leaking raw third-party vendor branding (`PaddlePaddle`, `PaddleOCR`) onto public-facing pages or public API marketing copy (use **Upper Room DFW Smart Document Scanner**).
- Accepting oversized uploads (> 8 MB), SVG/HTML/executable payloads, or writing uncleaned temp files that fill up disk.
- Breaking `GET /api/health` latency (< 5ms non-blocking probe, never `spawnSync` Python on health checks).

---

## 3. Architecture Approaches Considered

| Approach | Summary | Trade-offs | Decision |
|---|---|---|---|
| **Option A — Hybrid Local PaddleOCR + Cloud Vision Failover** | Local Python `tools/ocr/urdfw_ocr.py` (`PP-OCRv5` + `PP-StructureV3`) + automatic cloud failover to connected Gemini/OpenRouter Vision APIs. | Best of both worlds: free offline batch OCR locally + 24/7 zero-RAM-spike cloud uploads on `https://upperroomdfw.com` at **$0 extra AWS cost**. | **Selected by User** |
| Option B — Local CLI Only | Local Python/Docker CLI batch script only; no web portal upload UI. | Leaves pastors & admins on `upperroomdfw.com` without live flyer/bulletin scanning. | Rejected |
| Option C — Dedicated AWS OCR Server | Provision a separate 4 GB+ AWS container exclusively for PaddleOCR HTTP inference. | Adds ~$25–35/mo recurring AWS cost and extra ops surface. | Rejected |

---

## 4. Technical Design & Data Flow

### 4.1 Security & Input Validation
- **Auth & Tier Gating:**
  - `GET /api/ocr/status` — Authenticated Admin or Member (or scoped `X-API-Key`).
  - `POST /api/ocr/scan` — Authenticated Admin, **Standard ($29/mo)**, or **Premium ($79/mo)** Church Partners (Free accounts receive clean `403` upgrade prompt).
  - `POST /api/ocr/stage-discovery` — **Admin only** (stages parsed church rows into `discovery_candidates` via `maps-discovery.js`).
- **Upload Format:** Base64 data URL or raw base64 payload in JSON (`{ filename, mimeType, dataBase64, mode, language }`) — zero `multer` dependency needed, works seamlessly through Express `express.json({ limit: '12mb' })` on the OCR route only (keeping default JSON limit tight everywhere else).
- **Allowed MIME Types:** Strictly `image/jpeg`, `image/png`, `image/webp`, `application/pdf`. Max decoded size: **8 MB**. Reject `image/svg+xml`, `text/html`, executables, and path-traversal filenames (`400`).
- **Persistence:** SQLite table `ocr_scans` (`id`, `owner_email`, `client_id`, `filename`, `mime_type`, `mode`, `engine`, `raw_text`, `structured_json`, `confidence`, `created_at`) with RBAC scoping (`owner_email` or `admin`).

### 4.2 Engine Selection & Failover (`server/services/ocr-engine.js`)
1. `getOcrStatus()` — Non-blocking (`<1ms`): checks cached local `tools/ocr/urdfw_ocr.py` + optional `.venv-ocr` / `python` readiness (background async version check, never `spawnSync` on `/api/health`) and `aiProviders` cloud vision readiness (`gemini` / `openrouter`).
2. `scanDocument(db, { buffer, filename, mimeType, mode, language, preferEngine, clientId })`:
   - If `preferEngine !== 'cloud'` AND local PaddleOCR runner is available AND not on cloud/EC2 (`!isCloudEnv()`):
     - Write temp file in `os.tmpdir()`, spawn Python `tools/ocr/urdfw_ocr.py --input <tmp> --mode <mode> --lang <lang>` with `shell: false`, bounded concurrency (max 2), hard 60s timeout, always `fs.unlink` temp file in `finally`.
     - If `mode` is `event`, `bulletin`, or `directory`, pass the extracted Markdown/text into structured JSON normalization (via `aiProviders.generateTextSmart` or deterministic regex parser fallback).
   - Otherwise (or automatically if local PaddleOCR errors/times out):
     - Call **Gemini Vision** (`generateContent` with `inlineData: { mimeType, data: base64 }`) requesting strict structured JSON + clean Markdown transcription for `mode` (`event`, `bulletin`, `directory`, or `raw`).
     - If Gemini fails, fail over to **OpenRouter Vision** (for images) or return a clear error.

### 4.3 UI & CLI Integration
- **Admin Portal (`admin.html`):** New **Smart Scanner** panel inside AI Studio (`js/platform/32-smart-scanner.js`) supporting drag-and-drop image/PDF upload for all 3 modes (`Event Flyer`, `Bulletin / Sermon PDF`, `Church Directory / Verification Doc`), with one-click buttons:
  - **Publish to Events** (`POST /api/events`)
  - **Send to AI Studio** (pre-fills Infographic Maker / Audio Overview / Content Pack `sourceText`)
  - **Stage into Church Discovery** (`POST /api/ocr/stage-discovery`)
- **Member Portal (`member-dashboard.html`):** Plan-gated Smart Scanner inside the church's **AI Studio** tab (Event Flyer → Publish Event & Bulletin/Sermon PDF → AI Studio).
- **CLI (`cli/urdfw.js`):**
  - `urdfw ocr status [--json]`
  - `urdfw ocr scan <filePath> [--mode event|bulletin|directory|raw] [--lang en|es] [--json]`
- **Deploy Exclusions:** `tools/ocr/` and `.venv-ocr/` stay excluded from S3 static sync (`deploy:s3`), Amplify bundle, and production Docker image (`.dockerignore`), keeping `tsbr-prod-ec2` lightweight.

---

## 5. Verification Plan
- New live automated test suite `scripts/test-ocr-scanner.js` integrated into `scripts/verify-all.js` (bringing the gate to 22 checks):
  - Auth & RBAC checks (401 unauthenticated, 403 Free member, 400 invalid MIME/oversized payload).
  - `GET /api/ocr/status` non-blocking response + `GET /api/health` exposes `envReady.ocr`.
  - End-to-end live scan of a generated church flyer PNG (`mode: 'event'`) verifying structured JSON extraction + persistence in `ocr_scans` + history + RBAC deletion cleanup.
  - CLI test: `urdfw ocr status --json` and `urdfw ocr scan <sample.png> --mode event --json`.
  - Deploy exclusion & self-contained repo isolation check (`npm run verify:all`).
