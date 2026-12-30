# Upper Room DFW — AI Content Studio & Multi-Provider Architecture

Upper Room DFW v2.0 integrates a unified, self-contained **Multi-Provider AI Studio** connecting **Antigravity CLI (`agy` Headless Mode)**, **Google Gemini**, **OpenRouter**, and **Fal AI** across the Admin Command Center, Member Church Portal, REST API, and Official `urdfw` CLI.

---

## 1. Connected AI Providers & Automatic Failover

Keys are resolved in strict priority order (never exposed raw in API responses — always masked as `xxxx••••xxxx`):
1. **Member BYOK Key** (`clients.data_json.integrations.{gemini|openrouter|fal}` — when enabled by Admin policy)
2. **Admin DB Override** (`platform_settings.ai_provider_{gemini|openrouter|fal}`)
3. **Server `.env` Default** (`GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `FAL_API_KEY`)

| Provider | Role & Capabilities | Verified Models |
|---|---|---|
| **Antigravity CLI Headless (Option A Primary Local Engine)** | Official local Antigravity CLI (`agy -p "<prompt>" --model gemini-4-carbon-low --output-format json --disable-slash-commands`, zero-shell spawn, bounded concurrency) — tried FIRST for all text/JSON tasks locally, automatically bypassed for image/audio or cloud/Amplify environments | `gemini-4-carbon-low`, `gemini-4-carbon-medium`, `gemini-4-hydrogen-low`, `gemini-4-hydrogen-medium`, `gemini-4-neon-low`, `gemini-4-neon-medium`, `claude-sonnet-5-5-low`, `claude-opus-5-5-low` |
| **Google Gemini Arsenal (REST API)** | Instant cloud failover & media engine: Ask US grounded search, Notebook Infographic specs, multi-speaker TTS, Nano Banana visuals | `gemini-3.5-flash-lite`, `gemini-4-hydrogen`, `gemini-4-neon`, `gemini-4-carbon`, `gemini-3.8-flash`, `gemini-nano-banana-3`, `gemini-nano-banana-2.1`, `gemini-3.8-flash-lite-tts`, `gemini-3.8-flash-tts`, `lyria-3-pro-preview` |
| **OpenRouter Multi-Model Gateway** | 430+ models & automatic cross-provider failover whenever direct Gemini hits quota or rate limits | `google/gemini-4-hydrogen`, `google/gemini-4-neon`, `google/gemini-4-carbon`, `deepseek/deepseek-v4.1-flash`, `anthropic/claude-sonnet-5.5`, `anthropic/claude-haiku-5.5` |
| **Fal AI Visual & Voice Engine** | Sub-second flyers, sermon slides, hero banners, and natural American English WAV audio overviews | `fal-ai/flux/schnell`, `fal-ai/flux/dev`, `fal-ai/ideogram/v2`, `fal-ai/kokoro/american-english` |

---

## 2. Upper Room DFW AI Studio Capabilities

### A. Notebook Infographic Maker (`POST /api/ai-studio/infographic`)
- Grounds facts in any verified SQLite church profile (`churchSlug`) + optional sermon/ministry source notes.
- Generates a structured JSON specification (headline, subtitle, 4 key metrics, 4 insight panels, 3 takeaways, CTA) via Gemini API (automatic OpenRouter failover).
- Renders a publication-ready **1200×1000 SVG Infographic** (`Royal Sky`, `Warm Cathedral Gold`, or `Clean Editorial` print-light themes) with one-click **Download SVG** and **Download PNG** exports.
- Optional **AI Hero Poster Artwork** rendered via **Nano Banana 3** or **Fal AI FLUX**.

### B. Notebook Audio Overview (`POST /api/ai-studio/notebook-audio`)
- Turns any church listing, sermon outline, or DFW Faith Guide into a warm **2-Host Audio Overview** (e.g., Sarah & David) with episode summary, chapter timestamps, and natural conversational turns.
- Synthesizes real playable **WAV audio** via **Fal AI Kokoro** or **Gemini 3.8 Flash Lite TTS** (PCM-to-WAV wrapped natively for `<audio controls>` playback and download).

### C. Nano Banana / Fal AI Visual Studio (`POST /api/ai-studio/visual`)
- Presets: `event-flyer`, `sermon-slide`, `social-card`, `church-banner`, and `flow-storyboard` (Google Flow / Veo welcome reel frames).
- Automatic cross-provider routing between Fal AI FLUX Schnell and Gemini Nano Banana 3.

### D. Multi-Model Content, Google Flow Script & Gemini Tasks Studio (`POST /api/ai-studio/generate`)
- `notebook-briefing` — Study Guide, Visitor Briefing & 5 FAQs
- `sermon-to-blog` — Publish-ready Dallas–Fort Worth local SEO blog draft
- `outreach-campaign` — Welcome Email + 2 SMS reminders + 3 social captions
- `flow-video-script` — 30-second Google Flow / Veo church reel scene prompts + voiceover
- `tasks-plan` — Gemini Tasks-style 30-day weekly church growth sprint plan

### E. Smart Document Scanner (`POST /api/ocr/scan` + `POST /api/ocr/stage-discovery`)
- **Option A Hybrid Engine:** Uses optional local Python worker (`tools/ocr/urdfw_ocr.py`, PaddleOCR 3.0 `PP-OCRv5` / `PP-StructureV3`) on your workstation and fails over automatically to connected **Gemini Vision** / **OpenRouter Vision** in cloud production (`DISABLE_LOCAL_OCR=1`) with zero extra memory load on `tsbr-prod-ec2`.
- **Three Integrated Workflows:** Church Flyer → Live Event (`POST /api/events`), Sunday Bulletin / Sermon PDF → AI Studio Source, and Admin Verification / Directory PDF → Staged Church Discovery (`discovery_candidates`).
- **CLI Support:** `urdfw ocr status --json` and `urdfw ocr scan <file> --mode event|bulletin|directory --json`.

---

## 3. Subscription Entitlements & Admin Controls

- **Admin Portal (`admin.html` → AI Studio & Keys):** Full access to all 4 tools, live **Test Connection** probes (including Antigravity CLI `agy`), model selectors, key add/rotate/clear, and Client Access Policy toggles (`preferAntigravityCli`, `allowStandardStudio`, `allowPremiumStudio`, `allowMemberByok`).
- **Standard Churches ($29/mo):** Infographic Maker, Visual Studio, Content Studio, and optional BYOK keys.
- **Premium Churches ($79/mo):** Everything in Standard **plus** 2-Host Notebook Audio Overviews with playable WAV synthesis.
- **Free Accounts ($0):** Clean upgrade CTA to unlock partner church AI Studio tools.

---

## 4. Security & Verification

- **Never commit real API keys** (`GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `FAL_API_KEY`) into tracked files; store strictly in local `.env` (gitignored), Admin DB overrides, or AWS Amplify environment variables.
- All creations persist in SQLite `ai_studio_creations` scoped by `owner_email` with RBAC deletion checks.
- Verified automatically via `npm run test:ai-studio` and `npm run verify:all`.
