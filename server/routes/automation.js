/**
 * Upper Room DFW — OpenAPI 3.1, Official CLI Manifest & Outbound Automation Routes
 */

const CLI_COMMANDS = [
  { command: 'urdfw health [--json]', scope: 'public', description: 'Check API, database, and AI search health' },
  { command: 'urdfw stats [--json]', scope: 'public', description: 'Show live verified DFW church, city, and event metrics' },
  { command: 'urdfw search "<query>" [--area City] [--category Cat] [--json]', scope: 'public', description: 'Search verified DFW churches semantically and by city' },
  { command: 'urdfw ask "<question>" [--area City] [--json]', scope: 'public', description: 'Ask US grounded DFW faith concierge' },
  { command: 'urdfw church <slug> [--json]', scope: 'public', description: 'Retrieve a verified DFW church profile' },
  { command: 'urdfw preview <url> [--json]', scope: 'public', description: 'Resolve rich link preview metadata for a local Upper Room DFW URL' },
  { command: 'urdfw subscribe <email> [--name Name] [--json]', scope: 'public', description: 'Subscribe an email address to DFW church & event alerts' },
  { command: 'urdfw events [--area City] [--q Keyword] [--json]', scope: 'public', description: 'List upcoming DFW worship nights and outreach gatherings' },
  { command: 'urdfw events create "<title>" --church "<name>" [--area Dallas] [--json]', scope: 'admin', description: 'Publish a DFW church event directly to the public calendar' },
  { command: 'urdfw login --email <email> --password <pass>', scope: 'auth', description: 'Authenticate and save local .urdfw-session' },
  { command: 'urdfw admin stats|orders|leads|clients [--json]', scope: 'admin', description: 'Inspect live admin revenue, orders, family leads, and partner churches' },
  { command: 'urdfw admin approve <idOrSlug> [--json]', scope: 'admin', description: 'Approve and publish a pending church listing' },
  { command: 'urdfw admin seo "<topic>" [--city DFW] [--json]', scope: 'admin', description: 'Run the Upper Room DFW SEO & Content Copilot' },
  { command: 'urdfw keys list|create <name>|revoke <id> [--json]', scope: 'admin', description: 'Manage scoped urdfw_... automation API keys' },
  { command: 'urdfw automation catalog|list|add|test|fire|runs [--json]', scope: 'admin', description: 'Manage and dispatch HMAC-SHA256 signed outbound webhooks' },
  { command: 'urdfw studio status|infographic|audio|visual|generate [--json]', scope: 'admin', description: 'Generate Notebook Infographics, 2-Host Audio Overviews, Visuals & Content Packs' },
  { command: 'urdfw agy "<prompt>" [--model gemini-4-carbon-low] [--json]', scope: 'local', description: 'Invoke Antigravity CLI (agy) headless engine directly' },
  { command: 'urdfw ocr status|scan <file> [--mode event|bulletin|directory] [--json]', scope: 'admin', description: 'Scan church flyers, bulletins, and directory PDFs via Smart Document Scanner' },
  { command: 'urdfw discover status|jobs|start|approve [--json]', scope: 'admin', description: 'Run DFW Church Discovery crawls and publish staged church candidates' },
];

function registerAutomationRoutes(router, { db, adminRequired, requestOrigin, buildOpenApiSpec, automation }) {
  router.get('/openapi.json', (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.json(buildOpenApiSpec(requestOrigin(req)));
  });

  router.get('/cli', (req, res) => {
    const origin = requestOrigin(req);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.json({
      ok: true,
      cli: {
        name: 'Upper Room DFW — Antigravity CLI (agy) & urdfw CLI',
        primaryAgentCli: 'agy',
        primaryAgentCommand: 'agy -p "<prompt>" --model gemini-4-carbon-low --output-format json --disable-slash-commands',
        binary: 'urdfw',
        entry: 'cli/urdfw.js',
        version: '2.0.0',
        jsonFlag: '--json',
      },
      endpoint: `${origin}/api/cli`,
      authentication: {
        publicCommands: 'No authentication required',
        adminCommands: 'Run `urdfw login` or set URDFW_API_KEY=urdfw_... (sent via X-API-Key header)',
        envVars: ['URDFW_URL', 'URDFW_API_KEY', 'URDFW_TOKEN'],
      },
      counts: {
        commands: CLI_COMMANDS.length,
        webhookEvents: automation.AUTOMATION_EVENTS.length,
      },
      commands: CLI_COMMANDS,
      examples: [
        `URDFW_URL=${origin} node cli/urdfw.js health --json`,
        `URDFW_URL=${origin} node cli/urdfw.js search "youth worship" --area Dallas --json`,
        `URDFW_URL=${origin} node cli/urdfw.js ask "Which Arlington churches have Spanish services?" --json`,
        `URDFW_URL=${origin} URDFW_API_KEY=urdfw_... node cli/urdfw.js admin stats --json`,
      ],
      discovery: {
        openapi: `${origin}/api/openapi.json`,
        automationCatalog: `${origin}/api/automation/catalog`,
        llmsTxt: `${origin}/llms.txt`,
        llmsFullTxt: `${origin}/llms-full.txt`,
        aiPlugin: `${origin}/.well-known/ai-plugin.json`,
      },
    });
  });

  router.get('/automation/catalog', (req, res) => {
    const origin = requestOrigin(req);
    res.json({
      ok: true,
      brand: 'Upper Room DFW',
      endpoints: {
        cli: `${origin}/api/cli`,
        openapi: `${origin}/api/openapi.json`,
        llmsTxt: `${origin}/llms.txt`,
        llmsFullTxt: `${origin}/llms-full.txt`,
        aiPlugin: `${origin}/.well-known/ai-plugin.json`,
      },
      signing: {
        algorithm: 'HMAC-SHA256',
        headers: {
          signature: 'X-URDFW-Signature (sha256=<hex>)',
          event: 'X-URDFW-Event',
          delivery: 'X-URDFW-Delivery',
        },
      },
      events: automation.AUTOMATION_EVENTS,
      cliCommands: CLI_COMMANDS.map((c) => c.command),
    });
  });

  router.get('/automation/webhooks', adminRequired, (req, res) => {
    res.json({ ok: true, webhooks: automation.listWebhooks(db) });
  });

  router.post('/automation/webhooks', adminRequired, (req, res) => {
    const { name, url, events: hookEvents } = req.body || {};
    if (!url) return res.status(400).json({ ok: false, error: 'Webhook URL is required' });
    try {
      const webhook = automation.createWebhook(db, { name, url, events: hookEvents });
      res.status(201).json({ ok: true, webhook });
    } catch (err) {
      res.status(400).json({ ok: false, error: err.message });
    }
  });

  router.delete('/automation/webhooks/:id', adminRequired, (req, res) => {
    const deleted = automation.deleteWebhook(db, req.params.id);
    if (!deleted) return res.status(404).json({ ok: false, error: 'Webhook not found' });
    res.json({ ok: true, id: req.params.id });
  });

  router.post('/automation/webhooks/:id/test', adminRequired, async (req, res) => {
    const delivery = await automation.testWebhookById(db, req.params.id);
    if (!delivery) return res.status(404).json({ ok: false, error: 'Webhook not found' });
    res.json({ ok: true, delivery });
  });

  router.get('/automation/runs', adminRequired, (req, res) => {
    res.json({ ok: true, runs: automation.listRuns(db, req.query.limit || 30) });
  });

  router.post('/automation/trigger', adminRequired, async (req, res) => {
    const { event, payload } = req.body || {};
    const eventName = String(event || '').trim();
    if (!eventName) return res.status(400).json({ ok: false, error: 'event name is required' });
    const result = await automation.emitAutomationEvent(db, eventName, payload || {});
    res.json({ ok: true, ...result });
  });

  router.get('/automation/keys', adminRequired, (req, res) => {
    res.json({ ok: true, keys: automation.listApiKeys(db) });
  });

  router.post('/automation/keys', adminRequired, (req, res) => {
    const { name, scopes } = req.body || {};
    const apiKey = automation.createApiKey(db, {
      name: name || 'Automation Key',
      scopes: scopes || 'read,cli,automation,admin',
    });
    res.status(201).json({ ok: true, apiKey });
  });

  router.delete('/automation/keys/:id', adminRequired, (req, res) => {
    const revoked = automation.revokeApiKey(db, req.params.id);
    if (!revoked) return res.status(404).json({ ok: false, error: 'API key not found' });
    res.json({ ok: true, id: req.params.id });
  });
}

module.exports = { registerAutomationRoutes, CLI_COMMANDS };
