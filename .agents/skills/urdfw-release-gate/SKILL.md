---
name: urdfw-release-gate
description: Use before deploying to S3, pushing to AWS Amplify, pushing to git, or declaring a major feature/fix complete.
---

# Upper Room DFW — Release & Verification Gate Skill

## Iron Laws (Verification Before Completion)
1. **No claim without fresh command output:** Never declare a feature, fix, or deploy complete without running `npm run verify:all` and inspecting 0 failures.
2. **Zero committed secrets:** Confirm zero matches for `pcsk_*`, `sk_live_*`, `whsec_*`, `AKIA*`, or literal `ADMIN_PASSWORD` / `JWT_SECRET` in tracked files (`deploy/amplify-env.json` must remain placeholders only).
3. **Public S3/Amplify safety:** Confirm `.agents/`, `.github/`, `docs/`, `.env*`, `server/`, `scripts/`, `deploy/`, `upperroom-dfw-mobile/`, and `*.db*` are excluded from `deploy:s3` and `scripts/build-amplify-bundle.js`.
4. **Upper Room DFW Semantic Engine index parity:** Confirm `churches`, `blog`, and `docs` namespaces match local catalog counts when `PINECONE_API_KEY` is configured.

## Release Checklist
1. Run `npm run verify:all` against the local Node 22 server (`http://localhost:8000`).
2. Run `npm run pinecone:sync` if churches, blog posts, skills, or `.md` docs changed.
3. Push env vars to Amplify (if changed) via `npm run push:env` (reads secrets from local `.env`, never hardcoded).
4. Deploy static assets (`npm run deploy:s3`) and invalidate CloudFront if needed.

## Verification Gate
```powershell
npm run verify:all
npm run pinecone:status
```
