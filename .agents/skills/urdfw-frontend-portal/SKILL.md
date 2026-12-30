---
name: urdfw-frontend-portal
description: Use when editing root HTML pages, js/, js/platform/, css/, member-dashboard.html, admin.html, directory.html, or go.html.
---

# Upper Room DFW — Frontend & Portal Skill

## Iron Laws
1. **Escape all dynamic DOM content:** Never interpolate untrusted API data (leads, reviews, error messages, search queries) raw into `innerHTML`. Use `textContent`, DOM elements, or `escHtml()`.
2. **Never fall back to fake local auth on HTTP errors:** `js/platform/17-api-bridge.js` may only fall back to `localStorage` on genuine network failures—NEVER on HTTP 4xx/5xx responses (`401`, `403`, `400`, `429`).
3. **Validate all redirect URLs:** `go.html` and any client redirect MUST enforce `/^https?:\/\//i` before assigning `window.location.href`.
4. **Keep admin slim:** `admin.html` loads `js/admin-loader.js` exclusively—never double-load the full public `platform/loader.js` stack on admin.
5. **No blank-line bloat:** When modifying `scripts/inject-platform.js`, verify running it twice produces zero diff on the second run.
6. **UI/UX Pro Max compliance:** Apply `.agents/skills/ui-ux-pro-max/SKILL.md` Priority 1–9 checks on every UI change: WCAG 2.2 AA contrast (≥4.5:1), skip links + `scroll-padding-top` (`focus-not-obscured`), visible `focus-visible` rings, `aria-label` on icon-only buttons, `aria-hidden="true"` on decorative icons, `prefers-reduced-motion`, ≥44px mobile touch targets & 16px input font size (no iOS zoom), `text-wrap: balance` on headings, `tabular-nums` on KPIs/prices, and `role="status"` + `aria-live="polite"` on toasts.

## Workflow Checklist
1. Preserve progressive enhancement on `directory.html` (`js/directory.js`): instant local filtering + debounced `/api/listings/semantic-search` enhancement with graceful fallback.
2. Ensure `member-dashboard.html` requires `#client-pass` and demo-fill populates both email and password.
3. Verify `404.html` (`js/platform/23-404-rescue.js`) keeps static rescue fast while enhancing with `/api/platform/404-suggest`.
4. For major UI/UX design or accessibility changes, query `.agents/skills/ui-ux-pro-max/scripts/search.py "<query>" --domain ux` or `--stack html-tailwind` and review `.agents/skills/ui-ux-pro-max/references/quick-reference.md`.

## Verification Gate
```powershell
node scripts/test-features.js
node scripts/audit-injection.js
```
