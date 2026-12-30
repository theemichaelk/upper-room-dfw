/**
 * Upper Room DFW — OpenAPI 3.1.0 Specification Builder
 *
 * Served live at GET /api/openapi.json (and mirrored at .well-known/openapi.json)
 * so ChatGPT Actions, Gemini Function Calling, Claude, n8n, Make, Zapier, and Postman
 * can import the entire Upper Room DFW SaaS API automatically.
 */
function buildOpenApiSpec(baseUrl) {
  const origin = (baseUrl || process.env.APP_URL || 'https://upperroomdfw.com').replace(/\/$/, '');
  return {
    openapi: '3.1.0',
    info: {
      title: 'Upper Room DFW — Church Directory & Automation API',
      version: '2.0.0',
      description:
        'Official REST, Semantic Search, Ask US Concierge, CLI (`urdfw`), and Outbound Automation API for Upper Room DFW — the verified Dallas–Fort Worth church directory platform.',
      contact: {
        name: 'Upper Room DFW Support',
        email: 'michaelk@tsbrenterprises.com',
        url: origin,
      },
    },
    servers: [
      { url: origin, description: 'Primary Upper Room DFW server' },
      { url: 'http://localhost:8000', description: 'Local development server' },
    ],
    components: {
      securitySchemes: {
        BearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'JWT issued by POST /api/auth/admin or POST /api/auth/member',
        },
        ApiKeyAuth: {
          type: 'apiKey',
          in: 'header',
          name: 'X-API-Key',
          description: 'Scoped automation API key (urdfw_...) generated in Admin → API & Webhooks',
        },
      },
    },
    paths: {
      '/api/health': {
        get: {
          operationId: 'getHealth',
          summary: 'Platform health and environment readiness',
          responses: { '200': { description: 'Healthy service status JSON' } },
        },
      },
      '/api/stats/public': {
        get: {
          operationId: 'getPublicStats',
          summary: 'Live public DFW church directory statistics',
          responses: { '200': { description: 'Verified church counts, cities, ratings, and events' } },
        },
      },
      '/api/listings': {
        get: {
          operationId: 'listChurches',
          summary: 'List all verified DFW churches and ministries',
          responses: { '200': { description: 'Array of verified DFW church listings' } },
        },
      },
      '/api/listings/featured': {
        get: {
          operationId: 'listFeaturedChurches',
          summary: 'List featured Premium DFW churches',
          parameters: [{ name: 'limit', in: 'query', schema: { type: 'integer', default: 9 } }],
          responses: { '200': { description: 'Featured churches list' } },
        },
      },
      '/api/listings/semantic-search': {
        get: {
          operationId: 'semanticSearchChurches',
          summary: 'Natural-language semantic church search across Dallas–Fort Worth',
          parameters: [
            { name: 'q', in: 'query', required: true, schema: { type: 'string' }, description: 'Natural-language search query (e.g. bilingual family church in Arlington)' },
            { name: 'area', in: 'query', schema: { type: 'string' }, description: 'Optional DFW city filter (Dallas, Fort Worth, Arlington, Plano, Frisco, Irving)' },
            { name: 'topK', in: 'query', schema: { type: 'integer', default: 8 } },
          ],
          responses: { '200': { description: 'Ranked matching DFW churches' } },
        },
      },
      '/api/listings/{slug}/similar': {
        get: {
          operationId: 'getSimilarChurches',
          summary: 'Find semantically similar DFW churches',
          parameters: [
            { name: 'slug', in: 'path', required: true, schema: { type: 'string' } },
            { name: 'topK', in: 'query', schema: { type: 'integer', default: 4 } },
          ],
          responses: { '200': { description: 'Similar verified churches' }, '404': { description: 'Listing not found' } },
        },
      },
      '/api/platform/ask': {
        post: {
          operationId: 'askUpperRoomDfw',
          summary: 'Ask US — Grounded natural-language church & DFW guide concierge',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['question'],
                  properties: {
                    question: { type: 'string', example: 'Bilingual family church with youth ministry in Arlington' },
                    area: { type: 'string', example: 'Arlington' },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Grounded summary with verified church and guide citations' } },
        },
      },
      '/api/platform/link-preview': {
        get: {
          operationId: 'getLinkPreview',
          summary: 'Safe local metadata preview for Upper Room DFW churches, blog guides, and pages',
          parameters: [{ name: 'href', in: 'query', required: true, schema: { type: 'string', example: 'churches/the-grove-community-church.html' } }],
          responses: { '200': { description: 'Structured preview metadata' }, '400': { description: 'Invalid or external URL rejected' } },
        },
      },
      '/api/events': {
        get: {
          operationId: 'listDfwEvents',
          summary: 'List upcoming verified DFW church events and gatherings',
          parameters: [
            { name: 'area', in: 'query', schema: { type: 'string' } },
            { name: 'q', in: 'query', schema: { type: 'string' } },
          ],
          responses: { '200': { description: 'Live DFW church events list' } },
        },
        post: {
          operationId: 'createChurchEvent',
          summary: 'Publish a promoted church event (Standard/Premium church partner or Admin)',
          security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['title'],
                  properties: {
                    title: { type: 'string' },
                    churchName: { type: 'string' },
                    area: { type: 'string' },
                    eventDate: { type: 'string' },
                    times: { type: 'string' },
                    description: { type: 'string' },
                    location: { type: 'string' },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Published event' }, '401': { description: 'Authentication required' } },
        },
      },
      '/api/integrations/subscribe': {
        post: {
          operationId: 'subscribeAlerts',
          summary: 'Subscribe an email address to DFW church and event alerts',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { type: 'object', required: ['email'], properties: { email: { type: 'string', format: 'email' } } },
              },
            },
          },
          responses: { '200': { description: 'Subscription recorded' } },
        },
      },
      '/api/cli': {
        get: {
          operationId: 'getCliManifest',
          summary: 'Official Upper Room DFW CLI (`urdfw`) command catalog, flags, and authentication guide',
          responses: { '200': { description: 'CLI version, 19 commands, examples, and discovery links' } },
        },
      },
      '/api/ocr/status': {
        get: {
          operationId: 'getOcrStatus',
          summary: 'Smart Document Scanner runtime status, allowed MIME types, and plan eligibility',
          security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
          responses: { '200': { description: 'Hybrid OCR & Cloud Vision status' } },
        },
      },
      '/api/ocr/scan': {
        post: {
          operationId: 'scanDocument',
          summary: 'Scan a church event flyer, Sunday bulletin PDF, or directory sheet into structured JSON/Markdown',
          security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['dataBase64'],
                  properties: {
                    filename: { type: 'string', example: 'sunday-flyer.png' },
                    mimeType: { type: 'string', enum: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] },
                    dataBase64: { type: 'string' },
                    mode: { type: 'string', enum: ['event', 'bulletin', 'directory', 'raw'] },
                    language: { type: 'string', example: 'en' },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Structured scan output & persisted record ID' } },
        },
      },
      '/api/automation/catalog': {
        get: {
          operationId: 'getAutomationCatalog',
          summary: 'List supported automation events, CLI commands, and webhook signature format',
          responses: { '200': { description: 'Automation catalog metadata' } },
        },
      },
      '/api/automation/webhooks': {
        get: {
          operationId: 'listAutomationWebhooks',
          summary: 'List configured outbound automation webhooks',
          security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
          responses: { '200': { description: 'Configured webhooks' } },
        },
        post: {
          operationId: 'createAutomationWebhook',
          summary: 'Register a new HMAC-SHA256 signed outbound webhook (n8n, Make, Zapier, custom)',
          security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['url'],
                  properties: {
                    name: { type: 'string' },
                    url: { type: 'string', format: 'uri' },
                    events: { type: 'array', items: { type: 'string' } },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Created webhook with signing secret' } },
        },
      },
      '/api/automation/trigger': {
        post: {
          operationId: 'triggerAutomationEvent',
          summary: 'Dispatch a named automation event to all subscribed webhooks',
          security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['event'],
                  properties: {
                    event: { type: 'string', example: 'automation.test' },
                    payload: { type: 'object' },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Delivery results' } },
        },
      },
      '/api/ai-studio/status': {
        get: {
          operationId: 'getAiStudioStatus',
          summary: 'Check connected Gemini, OpenRouter, and Fal AI provider readiness, model catalog, and user entitlements',
          security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
          responses: { '200': { description: 'Provider status, policy, and model catalog' } },
        },
      },
      '/api/ai-studio/providers/{provider}': {
        put: {
          operationId: 'updateAiProviderConfig',
          summary: 'Admin: save or update Gemini, OpenRouter, or Fal AI key and default models',
          security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
          parameters: [{ name: 'provider', in: 'path', required: true, schema: { type: 'string', enum: ['gemini', 'openrouter', 'fal'] } }],
          responses: { '200': { description: 'Updated masked provider configuration' } },
        },
      },
      '/api/ai-studio/infographic': {
        post: {
          operationId: 'createStudioInfographic',
          summary: 'Notebook Infographic Maker — generates structured spec, downloadable SVG infographic, and optional Nano Banana/Fal poster artwork',
          security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['topic'],
                  properties: {
                    topic: { type: 'string' },
                    churchSlug: { type: 'string' },
                    sourceText: { type: 'string' },
                    theme: { type: 'string', enum: ['royal-sky', 'warm-gold', 'clean-editorial'] },
                    includeVisualArtwork: { type: 'boolean' },
                  },
                },
              },
            },
          },
          responses: { '200': { description: 'Infographic spec, SVG markup, and optional artwork URL' } },
        },
      },
      '/api/ai-studio/notebook-audio': {
        post: {
          operationId: 'createNotebookAudioOverview',
          summary: 'Notebook Audio Overview — generates a 2-host conversational podcast script and playable WAV audio via Gemini TTS / Fal AI Kokoro',
          security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
          responses: { '200': { description: 'Episode transcript, chapters, and playable audio URL' } },
        },
      },
      '/api/ai-studio/visual': {
        post: {
          operationId: 'createStudioVisual',
          summary: 'Visual Studio — generates church flyers, sermon slides, banners, and Google Flow storyboard frames via Fal AI FLUX / Gemini Nano Banana 3',
          security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
          responses: { '200': { description: 'Generated high-resolution image URL' } },
        },
      },
      '/api/ai-studio/generate': {
        post: {
          operationId: 'generateStudioContentPack',
          summary: 'Multi-Model Content Studio — generates Notebook Study Guides, DFW SEO blog drafts, outreach packs, Google Flow scripts, and Gemini Tasks plans',
          security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
          responses: { '200': { description: 'Generated markdown content pack' } },
        },
      },
      '/api/discovery/status': {
        get: {
          operationId: 'getDiscoveryStatus',
          summary: 'Check DFW Church Discovery Engine runtime readiness and staged candidate counts',
          security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
          responses: { '200': { description: 'Discovery runtime and staged queue telemetry' } },
        },
      },
      '/api/discovery/jobs': {
        get: {
          operationId: 'listDiscoveryJobs',
          summary: 'List DFW church discovery jobs',
          security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
          responses: { '200': { description: 'Discovery jobs list' } },
        },
        post: {
          operationId: 'startDiscoveryJob',
          summary: 'Launch a background DFW church discovery crawl job',
          security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
          responses: { '202': { description: 'Discovery job started' } },
        },
      },
      '/api/discovery/import': {
        post: {
          operationId: 'importDiscoveryCandidates',
          summary: 'Stage and deduplicate CSV/JSONL/JSON church discovery results for Admin review',
          security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
          responses: { '201': { description: 'Staged job with duplicate detection counts' } },
        },
      },
      '/api/platform/social': {
        get: {
          operationId: 'getPlatformSocial',
          summary: 'Get all 16 supported Upper Room DFW social platforms and connected profiles',
          responses: { '200': { description: '16-platform social catalog and connected profiles' } },
        },
        patch: {
          operationId: 'updatePlatformSocial',
          summary: 'Admin: validate, normalize, and update any of the 16 social profiles',
          security: [{ BearerAuth: [] }, { ApiKeyAuth: [] }],
          responses: { '200': { description: 'Updated social connections' } },
        },
      },
    },
  };
}

module.exports = { buildOpenApiSpec };
