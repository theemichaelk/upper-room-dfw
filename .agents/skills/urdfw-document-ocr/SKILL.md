---
name: urdfw-document-ocr
description: Use when building, debugging, or extending Upper Room DFW's Smart Document Scanner (hybrid local PaddleOCR 3.0 PP-OCRv5/PP-StructureV3 worker + cloud Gemini/OpenRouter Vision failover) for church event flyers, Sunday bulletins/sermon PDFs, and church verification/directory intake.
---

# Upper Room DFW — Smart Document Scanner (Hybrid OCR & Vision)

## Architecture (Option A — Self-Contained Hybrid)
1. **Local Workstation Worker (`tools/ocr/urdfw_ocr.py`):**
   - Optional local Python 3.11 runner using PaddleOCR 3.0 (`PP-OCRv5` for bilingual English/Spanish flyers & posters; `PP-StructureV3` for multi-column bulletins, sermon PDFs, and directory tables).
   - Invoked via zero-shell `spawn(pythonBin, [script, '--input', tmpFile, '--mode', mode, '--lang', lang], { shell: false })` with bounded concurrency (max 2) and guaranteed temp-file deletion in `finally`.
2. **Cloud Production Failover (`server/services/ocr-engine.js`):**
   - Automatically bypasses local Python when running on cloud/EC2 (`DISABLE_LOCAL_OCR=1` or cloud env vars) or when local `paddleocr` is unavailable.
   - Routes seamlessly to connected **Gemini Vision** (`inlineData` multimodal image/PDF) with automatic **OpenRouter Vision** fallback — keeping the 1 GB RAM `tsbr-prod-ec2` server 100% OOM-free at $0 extra AWS cost.
3. **SHA-256 Deduplication Cache & DFW City Normalization:**
   - Every scan hashes `mode|language|bytes` into `ocr_scans.content_hash`; identical re-uploads return instantaneously (`cached: true`) unless `forceRescan: true`.
   - Extracted cities normalize automatically against all 27 canonical Dallas–Fort Worth cities (`Ft. Worth` → `Fort Worth`, `Grand Prarie` → `Grand Prairie`).

## Security & UI/UX Pro Max Iron Laws
- **Public Branding:** Never display third-party OCR vendor names on public-facing pages — brand strictly as **Upper Room DFW Smart Document Scanner**.
- **Magic-Byte Upload Verification:** Never trust MIME strings alone. Verify binary magic bytes (`FF D8 FF` JPEG, `89 50 4E 47 0D 0A 1A 0A` PNG, `RIFF....WEBP` WEBP, `%PDF-` PDF), enforce 8 MB decoded max, and reject SVG, HTML, executables, and path-traversal filenames (`400`) before touching disk or calling any engine.
- **Isolated Rate Limiting & Auth/Plan Gating:**
  - Dedicated `ocrLimiter` (`server/middleware/rate-limit.js`) on `POST /api/ocr/scan` so OCR bursts never trip `authLimiter` or `formLimiter`.
  - `GET /api/ocr/status` — Authenticated Admin, Member, or scoped `X-API-Key`.
  - `POST /api/ocr/scan` — Authenticated Admin, Standard ($29/mo), or Premium ($79/mo) partner church (Free accounts receive `403`).
  - `POST /api/ocr/stage-discovery` — **Admin only** (`403` for non-admin; keep CloudFront `s3:ListBucket` enabled without global `403 → 404` rewrite so `/api/*` preserves raw HTTP `403` JSON).
- **WCAG 2.2 AA Scanner UX (`js/platform/32-smart-scanner.js`):**
  - Drag-and-drop + keyboard `Enter`/`Space` + `Ctrl+V` clipboard paste with live image thumbnail / PDF badge preview.
  - Inline-editable extracted fields before Publish to Events or Stage to Discovery, one-click Reload from History (`GET /api/ocr/history/:id`), Copy/Download `.md`, skeleton shimmer loader, `role="status" aria-live="polite"`, `tabular-nums`, 16px mobile inputs, and ≥44px touch targets.
- **Non-Blocking Health & Deploy Safety:** `GET /api/health` exposes `envReady.ocr` via cached `<1ms` probe (`0` `spawnSync`), and `tools/` + `.venv-ocr/` stay excluded from git, S3, Amplify, and production Docker containers.

## CLI & Verification
- `urdfw ocr status --json`
- `urdfw ocr scan <file> [--mode event|bulletin|directory|raw] [--lang auto|en|es] [--stage] [--force] [--json]`
- `urdfw ocr batch <folder> [--mode event|bulletin|directory] [--json]`
- Verify with `npm run test:ocr` and `npm run verify:all`.
