# Upper Room DFW — Church Discovery & Enrichment Engine

Upper Room DFW v2.0 includes a self-contained **DFW Church Discovery & Verification Pipeline** that lets Admins discover new Dallas–Fort Worth congregations, extract verified contact info (address, phone, website, service hours, ratings, coordinates, and optional website office emails), automatically deduplicate against existing listings, export outreach CSVs, and publish approved churches with one click.

---

## 1. Architecture Overview

1. **Zero Google Maps API Key Required:** Runs a locally compiled native Go scraper binary (`tools/bin/urdfw-maps-scraper.exe`, gitignored) with automatic Docker fallback and an always-available **Direct CSV/JSONL Importer** (`POST /api/discovery/import`).
2. **Staged Verification Queue (SQLite):**
   - `discovery_jobs` — tracks crawl queries, city, mode (`native`, `docker`, `import`), status (`queued`, `running`, `completed`, `failed`), result counts, and timestamps.
   - `discovery_candidates` — stores every discovered church with extracted fields + automatic `duplicate_of` detection against live SQLite `listings`.
3. **Deduplication Rules:** Matches incoming candidates against live churches on:
   - Exact URL slug (`slug`)
   - Normalized 10-digit phone number
   - Normalized website hostname (stripping `www.`)
   - Normalized `name + area` key
4. **One-Click Verified Publish:** Clicking **Approve & Publish** (`POST /api/discovery/candidates/:id/approve`):
   - Inserts the church into SQLite `listings` (`status = 'live'`)
   - Triggers non-blocking semantic search indexing (`pineconeService.upsertChurch`)
   - Emits the signed `church.approved` automation webhook (`X-URDFW-Signature`)

---

## 2. REST API Endpoints (`adminRequired` / Scoped `X-API-Key`)

| Method & Path | Purpose |
|---|---|
| `GET /api/discovery/status` | Runtime availability (`nativeBinary`, `docker`) and staged counts |
| `GET /api/discovery/jobs` | List discovery jobs and candidate totals |
| `POST /api/discovery/jobs` | Launch a background DFW church discovery crawl (`{ query, city, depth, maxResults, extractEmails, fastMode }`) |
| `GET /api/discovery/jobs/:id` | Inspect job status and all staged candidates with duplicate flags |
| `POST /api/discovery/import` | Stage & deduplicate pasted JSONL, CSV, or JSON array church data |
| `POST /api/discovery/candidates/:id/approve` | Approve and publish a staged candidate into the live DFW directory |
| `DELETE /api/discovery/candidates/:id` | Dismiss a candidate |
| `DELETE /api/discovery/jobs/:id` | Delete a discovery job and its staged candidates |
| `GET /api/discovery/jobs/:id/export.csv` | Export formula-safe outreach CSV |

---

## 3. MCP Tools & CLI

- **MCP Tools (17 total):**
  - `urdfw_discover_churches` — Check discovery status, list jobs, or start a new DFW church discovery crawl
  - `urdfw_import_discovered_church` — Approve and publish a staged candidate ID into live listings
- **CLI Commands (`cli/urdfw.js`):**
  ```bash
  node cli/urdfw.js discover status --json
  node cli/urdfw.js discover start "bilingual churches in Irving, TX" --depth 1 --emails
  node cli/urdfw.js discover jobs --json
  node cli/urdfw.js discover approve <candidateId>
  ```

---

## 4. Security & Deploy Isolation

- `tools/bin/` and `server/data/discovery/` are gitignored and excluded from `deploy:s3` and `scripts/build-amplify-bundle.js`.
- All process invocations use `child_process.spawn(binary, args)` with argument arrays (zero shell interpolation).
- Verified automatically via `npm run test:discovery` and `npm run verify:all`.
