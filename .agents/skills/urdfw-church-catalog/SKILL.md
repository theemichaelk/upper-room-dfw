---
name: urdfw-church-catalog
description: Use when adding, editing, deduplicating, or generating church listings in data/churches.json, churches/*.html, or scripts/generate-church.js.
---

# Upper Room DFW — Church Catalog & Detail Pages Skill

## Iron Laws
1. **Strict 1-to-1 catalog parity:** Every church in `data/churches.json` MUST have a matching `churches/<slug>.html` page returning HTTP 200, with zero duplicate `name + area` entries.
2. **No placeholder actions:** Never ship `"Google Maps would open in production"` or `"This would open your email client in a live site"` in church pages. Always use live Google Maps (`{ maps: true }`) and `mailto:`/contact actions.
3. **Escape apostrophes in inline JS:** Church names with apostrophes (e.g., `St. Mary's`, `Women's`) MUST use `{{NAME_JS}}` / `{{ADDRESS_JS}}` escaping in `scripts/generate-church.js` so `onclick` attributes never throw `SyntaxError`.
4. **Keep SQLite, sitemap, and Upper Room DFW Semantic Engine synchronized:** Any catalog edit must sync sitemap, injection headers, and the Upper Room DFW Semantic Engine `churches` namespace.

## Workflow Checklist
1. Edit or generate churches via `node scripts/generate-church.js --file <json>` or `data/churches.json`.
2. Run `node scripts/generate-missing-pages.js` if any slugs lack static pages.
3. Run `node scripts/generate-sitemap.js && node scripts/inject-platform.js`.
4. Sync Upper Room DFW Semantic Engine `churches` namespace: `node scripts/sync-pinecone.js --namespace=churches`.

## Verification Gate
```powershell
node scripts/audit-injection.js
node scripts/sync-pinecone.js --audit
```
