---
name: urdfw-blog-seo-drip
description: Use when authoring, scheduling, auditing, or drip-publishing blog posts in data/blog-posts.json, blog/*.html, scripts/generate-blog.js, or scripts/publish-due-blog.js.
---

# Upper Room DFW — Blog SEO & Drip Publishing Skill

## Iron Laws
1. **Always re-inject platform headers after blog regeneration:** `scripts/publish-due-blog.js` MUST run `scripts/inject-platform.js` after `generate-blog.js` and `generate-sitemap.js` so `audit:injection` stays at **0 warnings**.
2. **Check semantic overlap before publishing new SEO batches:** Run `npm run pinecone:audit` (or Admin Content Studio → *Run Overlap Audit*) to prevent keyword cannibalization among existing `near me` posts.
3. **Sync Upper Room DFW Semantic Engine `blog` namespace on publish:** Whenever `data/blog-posts.json` changes, keep the `blog` namespace current via `node scripts/sync-pinecone.js --namespace=blog`.

## Workflow Checklist
1. Edit or add posts in `data/blog-posts.json` (or via Admin Content Studio `PUT /api/platform/blog`).
2. Run `npm run blog:drip` (which runs `generate-blog.js` → `generate-sitemap.js` → `inject-platform.js` → Upper Room DFW Semantic Engine `blog` sync when `PINECONE_API_KEY` is set).
3. Verify `feed.xml`, `blog.html`, `sitemap.xml`, and `sitemap.html` updated cleanly.

## Verification Gate
```powershell
node scripts/audit-injection.js
node scripts/sync-pinecone.js --audit
```
