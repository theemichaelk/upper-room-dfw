---
name: urdfw-maps-discovery
description: Use when discovering new Dallas–Fort Worth churches, extracting verified church addresses/phones/websites/hours/emails from local Google Maps crawls, deduplicating candidates against SQLite listings, or importing approved churches into Upper Room DFW.
---

# Upper Room DFW — Church Discovery & Enrichment Skill

Turn a Dallas–Fort Worth church discovery goal (e.g., `"bilingual churches in Irving, TX"`, `"youth churches in Plano, TX"`, or metroplex-wide grid coverage) into a staged, deduplicated, human-verified church catalog pipeline inside Upper Room DFW.

## Iron Laws
1. **Staged Human Review Only:** Discovery crawls MUST stage results in SQLite (`discovery_jobs` / `discovery_candidates`) — NEVER auto-publish unverified churches directly into live `listings`. Upper Room DFW's "Verified Listings Only" promise requires explicit Admin approval (`POST /api/discovery/candidates/:id/approve`).
2. **Automatic Deduplication First:** Every discovered row MUST be matched against live SQLite `listings` by slug, normalized phone digits, normalized website domain, and normalized `name + area` before approval.
3. **Safe Process & Credential Execution:** Never invoke shell strings with user-supplied queries — always spawn the native binary (`tools/bin/urdfw-maps-scraper.exe`) or Docker with argument arrays (`spawn(bin, args)`). Never log, print, or commit proxy credentials.
4. **Conservative Crawl Limits:** Start with shallow depth (`depth: 1`, `maxResults: 20`) and English language (`-lang en`), enabling website email extraction (`-email`) only when church outreach contacts are explicitly requested.
5. **Safe CSV Export:** Escape formula-injection prefixes (`=`, `+`, `-`, `@`) on every outreach CSV export.
6. **Self-Contained Deployment:** Keep `tools/bin/` and `server/data/discovery/` gitignored and excluded from S3 (`deploy:s3`) and Amplify static hosting (`scripts/build-amplify-bundle.js`).

## Runtime Architecture
- **Native Binary (Primary):** `tools/bin/urdfw-maps-scraper.exe` (built locally from Go source, zero Google Maps API key required; supports `-input`, `-results`, `-json`, `-depth`, `-email`, `-fast-mode`, `-exit-on-inactivity`, and `-mcp`).
- **Docker Fallback:** Automatically supported when the native binary is absent and Docker is running.
- **Direct CSV / JSONL Import:** `POST /api/discovery/import` accepts any CSV/JSONL/JSON export for instant deduplication and Admin approval even offline.

## Query Planning for Dallas–Fort Worth
- Target specific North Texas cities for highest precision: `Dallas`, `Fort Worth`, `Arlington`, `Plano`, `Frisco`, `Irving`, `Garland`, `Grand Prairie`, `McKinney`, `Richardson`, `Carrollton`, `Denton`, `Lewisville`, `Allen`, `Flower Mound`, `Mansfield`, `Euless`, `Bedford`, `Grapevine`, `Cedar Hill`.
- Example targeted queries:
  - `non-denominational churches in Plano, TX`
  - `bilingual Spanish churches in Arlington, TX`
  - `youth ministry churches in Frisco, TX`
  - `family churches in Fort Worth, TX`
- Use `-fast-mode` for quick location/name/rating discovery, or detailed mode with `-email` when gathering pastor/office contact emails (checks the church website + up to 3 same-site contact/about pages with SSRF public-IP guards).

## Operational Entry Points
- **Admin Portal:** `admin.html` → **Church Discovery** tab (`js/platform/31-admin-church-discovery.js`)
- **REST API (`adminRequired`):**
  - `GET /api/discovery/status` — runtime & staged count telemetry
  - `POST /api/discovery/jobs` — start background DFW discovery job
  - `POST /api/discovery/import` — stage & deduplicate JSONL/CSV/JSON church rows
  - `POST /api/discovery/candidates/:id/approve` — publish verified church to SQLite + semantic search + `church.approved` webhook
  - `GET /api/discovery/jobs/:id/export.csv` — download safe church outreach CSV
- **MCP Tools:** `urdfw_discover_churches`, `urdfw_import_discovered_church`
- **CLI:** `urdfw discover status|start|jobs|import|approve`

## Verification Gate
```powershell
node scripts/test-maps-discovery.js
npm run verify:all
```
