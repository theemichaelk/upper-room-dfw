# Upper Room DFW — Official CLI (`urdfw`), LLM Discovery & Outbound Automation Guide

Upper Room DFW v2.0 ships first-class, self-contained CLI and REST connectivity for every major LLM client, AI coding assistant, terminal pipeline, and no-code automation tool — with zero external repository dependencies and zero MCP overhead.

---

## 1. Universal LLM & CLI Discovery Endpoints

All discovery endpoints are live at the root of your Upper Room DFW deployment (`https://upperroomdfw.com` or `http://localhost:8000`):

| Endpoint | Purpose | Consumers |
|---|---|---|
| `GET /api/cli` | Live CLI command manifest (17 `urdfw` commands, flags, `--json` contract) | AI coding agents, terminals, CI/CD |
| `GET /llms.txt` | Concise markdown index of Upper Room DFW pages, plans, CLI, and APIs | AI crawlers, Perplexity, ChatGPT Search, Claude, Gemini |
| `GET /llms-full.txt` | Full machine-readable specification of plans, CLI commands, and webhooks | LLM ingestion & deep RAG context |
| `GET /.well-known/ai-plugin.json` | Standard agent plugin manifest | Agent frameworks & plugin directories |
| `GET /api/openapi.json` | Dynamic OpenAPI 3.1.0 specification (`/.well-known/openapi.json` static mirror) | ChatGPT Custom GPT Actions, Gemini Function Calling, n8n, Make, Postman |
| `GET /api/automation/catalog` | Supported webhook events, signing headers, and CLI commands | Automation builders |

---

## 2. Official Upper Room DFW CLI (`urdfw`)

Zero-dependency Node CLI located at [`cli/urdfw.js`](../cli/urdfw.js) and registered as `"bin": { "urdfw": "./cli/urdfw.js" }`. Every command supports `--json` (or `-j`) for clean structured output in AI agents and shell scripts.

```bash
# Target live production or local server
export URDFW_URL="https://upperroomdfw.com"

# Public discovery (no auth required)
node cli/urdfw.js health --json
node cli/urdfw.js stats --json
node cli/urdfw.js manifest --json
node cli/urdfw.js search "youth worship" --area Dallas --json
node cli/urdfw.js ask "Which Arlington churches have Spanish services?" --json
node cli/urdfw.js church the-grove-community-church --json
node cli/urdfw.js preview /directory.html --json
node cli/urdfw.js subscribe family@example.com --name "Jane Doe" --json
node cli/urdfw.js events --area Plano --json

# Admin, AI Studio, Discovery & Automation workflows (login once or set URDFW_API_KEY)
node cli/urdfw.js login --email your-admin@example.com --password "your-password"
node cli/urdfw.js admin stats --json
node cli/urdfw.js admin orders --json
node cli/urdfw.js admin approve <idOrSlug> --json
node cli/urdfw.js admin seo "Youth Churches in Plano" --city Plano --json
node cli/urdfw.js events create "DFW Worship Night" --church "Grace Church" --area Dallas --date 2026-12-20 --json
node cli/urdfw.js keys create "n8n Production" --scopes read,cli,automation,admin
node cli/urdfw.js automation add "Zapier Church Signup" https://hooks.zapier.com/... --events church.registered,lead.created
node cli/urdfw.js automation test <webhookId>
node cli/urdfw.js automation runs --json
node cli/urdfw.js studio status --json
node cli/urdfw.js studio infographic "Family Churches in Arlington" --slug the-grove-community-church --json
node cli/urdfw.js studio audio "Welcome to Upper Room DFW" --json
node cli/urdfw.js studio visual "Sunday morning worship welcome banner" --preset event-flyer --json
node cli/urdfw.js studio generate notebook-briefing "First-Time Visitor Guide" --json
node cli/urdfw.js discover status --json
node cli/urdfw.js discover start "baptist churches" --city Plano --json
node cli/urdfw.js discover approve <candidateId> --json
```

---

## 3. Scoped API Keys & Signed Outbound Webhooks (n8n, Make, Zapier)

Manage everything visually inside **Admin Portal → API & Webhooks (`admin.html`)** or via REST/CLI:

- **API Keys (`urdfw_...`):** Stored exclusively as SHA-256 hashes in SQLite (`api_keys`). Pass as `X-API-Key: urdfw_...` or `URDFW_API_KEY=urdfw_...`.
- **HMAC-SHA256 Signed Webhooks:** Stored in SQLite (`automation_webhooks`) with SSRF protection (blocks cloud metadata IPs everywhere, plus loopback/RFC1918 in production). Every delivery is logged in `automation_runs` and includes:
  - `X-URDFW-Event`: e.g. `church.registered`, `church.approved`, `lead.created`, `event.created`, `subscriber.joined`, `order.completed`, `social.publish`, `automation.test`
  - `X-URDFW-Delivery`: Unique delivery UUID
  - `X-URDFW-Signature`: `sha256=<hex_hmac_sha256_of_raw_json_body>`

### Verifying Webhook Signatures (Node.js Example)

```js
const crypto = require('crypto');

function verifyUrdfwWebhook(rawBody, signatureHeader, webhookSecret) {
  const expected = 'sha256=' + crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  return crypto.timingSafeEqual(Buffer.from(signatureHeader || ''), Buffer.from(expected));
}
```
