#!/usr/bin/env node
/**
 * Upper Room DFW — Official CLI (`urdfw`)
 *
 * Connect terminals, CI/CD pipelines, cron jobs, and AI coding agents directly
 * to Upper Room DFW's live SaaS API, Ask US concierge, AI Studio, Discovery & Automation Engine.
 *
 * Usage:
 *   urdfw health [--json]
 *   urdfw stats [--json]
 *   urdfw search <query> [--area City] [--category Cat] [--limit 8] [--json]
 *   urdfw ask "<question>" [--area City] [--json]
 *   urdfw church <slug> [--json]
 *   urdfw preview <url> [--json]
 *   urdfw subscribe <email> [--name Name] [--json]
 *   urdfw events [--area City] [--q Keyword] [--json]
 *   urdfw events create "<title>" --church "<name>" [--area Dallas] [--date YYYY-MM-DD] [--json]
 *   urdfw login --email <email> --password <pass> # Save admin/member session
 *   urdfw admin stats|orders|leads|clients [--json]
 *   urdfw admin approve <idOrSlug> [--json]
 *   urdfw admin seo "<topic>" [--city DFW] [--json]
 *   urdfw keys list|create <name>|revoke <id> [--json]
 *   urdfw automation catalog|list|runs [--json]
 *   urdfw automation add <name> <url> [--events e1,e2] [--json]
 *   urdfw automation test <id> [--json]
 *   urdfw automation fire <event> [--data '{"key":"val"}'] [--json]
 *   urdfw studio status|infographic|audio|visual|generate [--json]
 *   urdfw ocr status|scan <file> [--mode event|bulletin|directory] [--json]
 *   urdfw discover status|jobs|start|approve [--json]
 *   urdfw sync                                    # Sync directory & guides to semantic index
 *   urdfw verify                                  # Run full platform verification
 *
 * Environment variables:
 *   URDFW_URL      Base URL (default: http://127.0.0.1:8000; prod: https://upperroomdfw.com)
 *   URDFW_API_KEY  Scoped automation API key (urdfw_...)
 *   URDFW_TOKEN    Bearer JWT token (overrides .urdfw-session)
 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..');
const SESSION_FILE = path.join(ROOT, '.urdfw-session');

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i += 1;
      }
    } else if (a === '-h') {
      flags.help = true;
    } else if (a === '-j') {
      flags.json = true;
    } else {
      positional.push(a);
    }
  }
  return { positional, flags };
}

function loadSession() {
  try {
    if (fs.existsSync(SESSION_FILE)) {
      return JSON.parse(fs.readFileSync(SESSION_FILE, 'utf8'));
    }
  } catch { /* ignore */ }
  return {};
}

function saveSession(data) {
  fs.writeFileSync(SESSION_FILE, JSON.stringify(data, null, 2), { mode: 0o600 });
}

function resolveConfig(flags) {
  const session = loadSession();
  const baseUrl = String(flags.url || process.env.URDFW_URL || session.url || 'http://127.0.0.1:8000').replace(/\/$/, '');
  const apiKey = String(flags['api-key'] || process.env.URDFW_API_KEY || '').trim();
  const token = String(flags.token || process.env.URDFW_TOKEN || session.token || '').trim();
  return { baseUrl, apiKey, token };
}

async function apiRequest(cfg, method, routePath, body) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cfg.apiKey) headers['X-API-Key'] = cfg.apiKey;
  else if (cfg.token) headers.Authorization = `Bearer ${cfg.token}`;

  const res = await fetch(`${cfg.baseUrl}${routePath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const errMsg = data?.error || `HTTP ${res.status}`;
    const err = new Error(errMsg);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function printOutput(data, flags, formatter) {
  if (flags.json) {
    process.stdout.write(JSON.stringify(data, null, 2) + '\n');
    return;
  }
  if (typeof formatter === 'function') {
    formatter(data);
  } else {
    process.stdout.write(JSON.stringify(data, null, 2) + '\n');
  }
}

function printHelp() {
  process.stdout.write(`Upper Room DFW CLI (urdfw) v2.0.0
Dallas–Fort Worth Church Directory & Automation Platform

USAGE:
  urdfw <command> [subcommand] [options]

PUBLIC COMMANDS:
  health                                Check API, database, and AI search health
  stats                                 Show live DFW directory metrics
  search <query> [--area City]          Search verified DFW churches
  ask "<question>" [--area City]        Ask US grounded DFW concierge
  church <slug>                         Inspect a verified church profile
  preview <url>                         Resolve rich link preview metadata for a local URL
  subscribe <email> [--name Name]       Subscribe an email to DFW church & event alerts
  events [--area City] [--q Keyword]    List upcoming DFW worship & community events
  events create "<title>" --church ...  Publish a DFW church event (admin/API key)
  manifest                              Fetch the machine-readable /api/cli command catalog
  agy "<prompt>" [--model <id>]         Invoke Antigravity CLI (agy) headless text engine directly

AUTHENTICATED & ADMIN COMMANDS (use \`urdfw login\` or URDFW_API_KEY):
  login --email <e> --password <p>      Authenticate and save local .urdfw-session
  admin stats                           Live admin revenue, clients, listings, and leads
  admin orders                          List subscription orders
  admin leads                           List family church inquiries
  admin clients                         List registered partner churches
  admin approve <idOrSlug>              Approve and publish a pending church listing
  admin seo "<topic>" [--city DFW]      Run the Upper Room DFW SEO & Content Copilot

API KEYS & AUTOMATION ENGINE:
  keys list                             List active scoped automation API keys
  keys create <name> [--scopes ...]     Generate a new urdfw_... scoped API key
  keys revoke <id>                      Revoke an automation API key
  automation catalog                    List supported webhook events & CLI endpoints
  automation list                       List configured outbound webhooks
  automation add <name> <url>           Register HMAC-SHA256 webhook (--events a,b)
  automation test <id>                  Send a signed automation.test event
  automation fire <event>               Dispatch a custom event (--data '{"k":"v"}')
  automation runs [--limit 20]          Show recent webhook delivery history
  studio status                         Show connected Antigravity / Gemini / OpenRouter / Fal AI status
  studio infographic "<topic>"          Generate Notebook Infographic SVG
  studio audio "<topic>"                Generate 2-host Notebook Audio Overview + WAV audio
  studio visual "<prompt>"              Generate Flyer/Banner via Fal FLUX / Nano Banana 3
  studio generate <mode> "<topic>"      Generate Study Guide, SEO Blog, Outreach, Flow or Tasks pack
  ocr status                            Check Smart Document Scanner runtime & limits
  ocr scan <file> [--mode event]        Scan flyer, bulletin PDF, or directory (--stage, --force)
  ocr batch <dir> [--mode event]        Batch-scan all JPG/PNG/WEBP/PDF files in a folder
  discover status                       Check DFW Church Discovery Engine readiness
  discover jobs                         List staged DFW church discovery jobs
  discover start "<query>" [--city DFW] Start a background DFW church discovery crawl
  discover approve <candidateId>        Approve & publish a staged church candidate

LOCAL OPERATIONS:
  sync                                  Sync churches & guides to semantic search index
  verify                                Run the full Upper Room DFW verification suite

GLOBAL OPTIONS:
  --url <http://...>    Override API base URL (default: $URDFW_URL or http://127.0.0.1:8000)
  --api-key <urdfw_...> Pass a scoped API key for this command
  --json, -j            Output machine-readable JSON for scripts & LLM tools
  --help, -h            Show this help message
`);
}

function runLocalScript(scriptRelPath) {
  return new Promise((resolve, reject) => {
    const full = path.join(ROOT, scriptRelPath);
    const child = spawn(process.execPath, [full], { stdio: 'inherit', cwd: ROOT });
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${scriptRelPath} exited with code ${code}`));
    });
    child.on('error', reject);
  });
}

async function main() {
  const { positional, flags } = parseArgs(process.argv.slice(2));
  const cmd = positional[0];
  if (!cmd || flags.help || cmd === 'help') {
    printHelp();
    return;
  }

  if (cmd === 'agy') {
    const prompt = positional.slice(1).join(' ').trim();
    if (!prompt) throw new Error('Usage: urdfw agy "<prompt>" [--model gemini-4-carbon-low] [--json]');
    const agyRunner = require(path.join(ROOT, 'server', 'services', 'antigravity-cli'));
    const out = await agyRunner.runAntigravityCliText(prompt, {
      model: flags.model || 'gemini-4-carbon-low',
      timeoutMs: Number(flags.timeout) || 60000,
    });
    printOutput({ ok: true, engine: 'antigravity-cli', ...out }, flags, (d) => {
      console.log(d.text);
    });
    return;
  }

  if (cmd === 'sync') {
    await runLocalScript(path.join('scripts', 'sync-pinecone.js'));
    return;
  }

  if (cmd === 'verify') {
    await runLocalScript(path.join('scripts', 'verify-all.js'));
    return;
  }

  const cfg = resolveConfig(flags);

  if (cmd === 'manifest' || cmd === 'cli') {
    const data = await apiRequest(cfg, 'GET', '/api/cli');
    printOutput(data, flags, (d) => {
      console.log(`Upper Room DFW CLI (${d.cli?.binary || 'urdfw'}) v${d.cli?.version || '2.0.0'}`);
      console.log(`  Endpoint : ${d.endpoint}`);
      console.log(`  Commands : ${(d.commands || []).length} available`);
    });
    return;
  }

  if (cmd === 'health') {
    const data = await apiRequest(cfg, 'GET', '/api/health');
    printOutput(data, flags, (d) => {
      console.log(`Upper Room DFW API: ${d.ok ? 'HEALTHY' : 'DEGRADED'} (${cfg.baseUrl})`);
      console.log(`Mode: ${d.mode} | Stripe: ${d.stripeMode || 'off'} | Semantic Search: ${d.envReady?.semanticSearch ?? d.envReady?.pinecone ?? 'ready'}`);
    });
    return;
  }

  if (cmd === 'stats') {
    const data = await apiRequest(cfg, 'GET', '/api/stats/public');
    printOutput(data, flags, (d) => {
      const s = d.stats || d;
      console.log(`Upper Room DFW Live Directory Stats`);
      console.log(`  Verified Churches : ${s.verifiedChurches ?? s.churches ?? s.liveListings ?? '—'}`);
      console.log(`  DFW Cities        : ${s.cities ?? s.areas ?? '—'}`);
      console.log(`  Upcoming Events   : ${s.events ?? s.liveEvents ?? '—'}`);
      console.log(`  Families Served   : ${s.familiesServed ?? '—'}`);
    });
    return;
  }

  if (cmd === 'search') {
    const query = positional.slice(1).join(' ').trim();
    const qs = new URLSearchParams();
    if (query) qs.set('q', query);
    if (flags.area) qs.set('area', flags.area);
    if (flags.category) qs.set('category', flags.category);
    if (flags.limit) qs.set('topK', flags.limit);
    const data = await apiRequest(cfg, 'GET', `/api/listings/semantic-search?${qs.toString()}`);
    printOutput(data, flags, (d) => {
      const results = d.results || d.hits || [];
      console.log(`Found ${results.length} verified DFW church(es) (${d.source || d.engine || 'search'}):`);
      results.forEach((r, idx) => {
        console.log(`  ${idx + 1}. ${r.name} — ${r.area || 'DFW'} [${r.category || 'Church'}] (${r.slug})`);
      });
    });
    return;
  }

  if (cmd === 'ask') {
    const question = positional.slice(1).join(' ').trim();
    if (!question) throw new Error('Usage: urdfw ask "<question>" [--area City]');
    const data = await apiRequest(cfg, 'POST', '/api/platform/ask', { question, area: flags.area || undefined });
    printOutput(data, flags, (d) => {
      console.log(`\nAsk US Concierge (${d.mode || 'grounded'}):\n`);
      console.log(d.answer || d.summary || 'No response returned.');
      const citations = d.churches || d.sources || [];
      if (Array.isArray(citations) && citations.length) {
        console.log('\nVerified Matches:');
        citations.slice(0, 5).forEach((s) => console.log(`  - ${s.name || s.title} (${s.url || s.slug || ''})`));
      }
    });
    return;
  }

  if (cmd === 'church') {
    const slug = positional[1];
    if (!slug) throw new Error('Usage: urdfw church <slug>');
    const listings = await apiRequest(cfg, 'GET', '/api/listings');
    const items = Array.isArray(listings) ? listings : listings.listings || [];
    const found = items.find((c) => c.slug === slug || c.id === slug);
    if (!found) throw new Error(`Church not found: ${slug}`);
    printOutput(found, flags, (c) => {
      console.log(`${c.name} (${c.area || 'DFW'})`);
      console.log(`  Category : ${c.category || 'Church'} | Status: ${c.status || 'live'}`);
      if (c.address) console.log(`  Address  : ${c.address}`);
      if (c.phone) console.log(`  Phone    : ${c.phone}`);
      if (c.website) console.log(`  Website  : ${c.website}`);
      console.log(`  Profile  : ${cfg.baseUrl}/churches/${c.slug}.html`);
    });
    return;
  }

  if (cmd === 'preview') {
    const targetUrl = positional[1];
    if (!targetUrl) throw new Error('Usage: urdfw preview <path>');
    const data = await apiRequest(cfg, 'GET', `/api/platform/link-preview?href=${encodeURIComponent(targetUrl)}`);
    printOutput(data, flags, (d) => {
      console.log(`${d.title || targetUrl}`);
      if (d.description) console.log(`  ${d.description}`);
      console.log(`  URL : ${d.url || targetUrl}`);
    });
    return;
  }

  if (cmd === 'subscribe') {
    const email = flags.email || positional[1];
    if (!email) throw new Error('Usage: urdfw subscribe <email> [--name Name]');
    const data = await apiRequest(cfg, 'POST', '/api/integrations/subscribe', {
      email,
      name: flags.name || '',
    });
    printOutput(data, flags, () => console.log(`Subscribed ${email} to Upper Room DFW alerts.`));
    return;
  }

  if (cmd === 'events') {
    if (positional[1] === 'create') {
      const title = positional.slice(2).join(' ').trim();
      if (!title) throw new Error('Usage: urdfw events create "<title>" --church "<name>" [--area Dallas] [--date YYYY-MM-DD]');
      const data = await apiRequest(cfg, 'POST', '/api/events', {
        title,
        churchName: flags.church || 'Upper Room DFW Community',
        area: flags.area || 'Dallas',
        eventDate: flags.date || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
        times: flags.times || '7:00 PM',
        description: flags.description || '',
      });
      printOutput(data, flags, (d) => console.log(`Published event: ${d.event?.title || title} (${d.event?.id || 'ok'})`));
      return;
    }
    const qs = new URLSearchParams();
    if (flags.area) qs.set('area', flags.area);
    if (flags.q) qs.set('q', flags.q);
    const data = await apiRequest(cfg, 'GET', `/api/events${qs.toString() ? '?' + qs.toString() : ''}`);
    printOutput(data, flags, (d) => {
      const list = d.events || [];
      console.log(`Upcoming DFW Events (${list.length}):`);
      list.forEach((e, idx) => {
        console.log(`  ${idx + 1}. ${e.title} — ${e.churchName} (${e.area}) | ${e.eventDate || 'TBD'} ${e.times || ''}`);
      });
    });
    return;
  }

  if (cmd === 'login') {
    const email = flags.email || positional[1];
    const password = flags.password || positional[2];
    if (!email || !password) throw new Error('Usage: urdfw login --email <email> --password <password>');
    const roleEndpoint = flags.member ? '/api/auth/member' : '/api/auth/admin';
    const data = await apiRequest(cfg, 'POST', roleEndpoint, { email, password });
    saveSession({ url: cfg.baseUrl, token: data.token, email: data.user?.email || email, role: data.user?.role || 'admin', savedAt: new Date().toISOString() });
    printOutput({ ok: true, email: data.user?.email || email, role: data.user?.role || 'admin', sessionFile: '.urdfw-session' }, flags, (d) => {
      console.log(`Signed in as ${d.email} (${d.role}). Session saved to .urdfw-session`);
    });
    return;
  }

  if (cmd === 'admin') {
    const sub = positional[1];
    if (sub === 'stats') {
      const data = await apiRequest(cfg, 'GET', '/api/admin/stats');
      printOutput(data, flags, (d) => {
        console.log(`Upper Room DFW Admin Overview`);
        console.log(`  Listings : ${d.listings ?? '—'} | Clients: ${d.clients ?? '—'} | Leads: ${d.leads ?? '—'}`);
        console.log(`  Revenue  : $${d.revenue ?? 0} | Pending Claims: ${d.pendingClaims ?? 0}`);
      });
      return;
    }
    if (sub === 'orders') {
      const data = await apiRequest(cfg, 'GET', '/api/admin/orders');
      printOutput(data, flags, (rows) => {
        console.log(`Orders (${rows.length}):`);
        rows.slice(0, 20).forEach((o) => console.log(`  ${o.id} | ${o.email || o.clientEmail || ''} | ${o.plan || ''} | $${o.amount || 0} | ${o.status || 'paid'}`));
      });
      return;
    }
    if (sub === 'leads') {
      const data = await apiRequest(cfg, 'GET', '/api/admin/leads');
      printOutput(data, flags, (rows) => {
        console.log(`Family Inquiries / Leads (${rows.length}):`);
        rows.slice(0, 20).forEach((l) => console.log(`  ${l.id} | ${l.name} <${l.email}> -> ${l.churchName || l.churchEmail || ''} [${l.status || 'new'}]`));
      });
      return;
    }
    if (sub === 'clients') {
      const data = await apiRequest(cfg, 'GET', '/api/clients');
      printOutput(data, flags, (rows) => {
        console.log(`Partner Churches (${rows.length}):`);
        rows.slice(0, 20).forEach((c) => console.log(`  ${c.id} | ${c.name} (${c.area || 'DFW'}) | ${c.package || 'Free'} | ${c.status || 'live'}`));
      });
      return;
    }
    if (sub === 'approve') {
      const idOrSlug = positional[2];
      if (!idOrSlug) throw new Error('Usage: urdfw admin approve <idOrSlug>');
      const listings = await apiRequest(cfg, 'GET', '/api/listings');
      const found = (Array.isArray(listings) ? listings : []).find((l) => l.id === idOrSlug || l.slug === idOrSlug);
      if (!found) throw new Error(`Listing not found: ${idOrSlug}`);
      const data = await apiRequest(cfg, 'PATCH', `/api/listings/${found.id}`, { status: 'live' });
      printOutput(data, flags, () => console.log(`Approved and published: ${found.name} (${found.slug})`));
      return;
    }
    if (sub === 'seo') {
      const topic = positional.slice(2).join(' ').trim();
      if (!topic) throw new Error('Usage: urdfw admin seo "<topic>" [--city "Dallas-Fort Worth"]');
      const data = await apiRequest(cfg, 'POST', '/api/platform/seo-copilot', {
        topic,
        city: flags.city || 'Dallas-Fort Worth',
      });
      printOutput(data, flags, (d) => {
        console.log(`SEO Brief: ${d.metaTitle || topic}`);
        if (d.metaDescription) console.log(`  Meta : ${d.metaDescription}`);
        if (d.suggestedSlug) console.log(`  Slug : ${d.suggestedSlug}`);
      });
      return;
    }
    throw new Error('Usage: urdfw admin <stats|orders|leads|clients|approve|seo>');
  }

  if (cmd === 'keys') {
    const sub = positional[1];
    if (sub === 'list') {
      const data = await apiRequest(cfg, 'GET', '/api/automation/keys');
      printOutput(data, flags, (d) => {
        const list = d.keys || [];
        console.log(`Automation API Keys (${list.length}):`);
        list.forEach((k) => console.log(`  ${k.id} | ${k.name} | ${k.prefix} | scopes=${k.scopes}`));
      });
      return;
    }
    if (sub === 'create') {
      const name = positional.slice(2).join(' ').trim() || 'CLI Automation Key';
      const data = await apiRequest(cfg, 'POST', '/api/automation/keys', {
        name,
        scopes: flags.scopes || 'read,cli,automation,admin',
      });
      printOutput(data, flags, (d) => {
        console.log(`Created API Key "${d.apiKey.name}" (copy now — shown once):`);
        console.log(`  Key    : ${d.apiKey.key}`);
        console.log(`  ID     : ${d.apiKey.id}`);
        console.log(`  Scopes : ${d.apiKey.scopes}`);
      });
      return;
    }
    if (sub === 'revoke') {
      const id = positional[2];
      if (!id) throw new Error('Usage: urdfw keys revoke <id>');
      const data = await apiRequest(cfg, 'DELETE', `/api/automation/keys/${id}`);
      printOutput(data, flags, () => console.log(`Revoked API key ${id}`));
      return;
    }
    throw new Error('Usage: urdfw keys <list|create|revoke>');
  }

  if (cmd === 'automation') {
    const sub = positional[1];
    if (sub === 'catalog') {
      const data = await apiRequest(cfg, 'GET', '/api/automation/catalog');
      printOutput(data, flags, (d) => {
        console.log(`Upper Room DFW Automation Catalog`);
        console.log(`  CLI Manifest : ${d.endpoints?.cli}`);
        console.log(`  OpenAPI Spec : ${d.endpoints?.openapi}`);
        console.log(`  Events       : ${(d.events || []).map((e) => e.event).join(', ')}`);
      });
      return;
    }
    if (sub === 'list') {
      const data = await apiRequest(cfg, 'GET', '/api/automation/webhooks');
      printOutput(data, flags, (d) => {
        const list = d.webhooks || [];
        console.log(`Outbound Automation Webhooks (${list.length}):`);
        list.forEach((w) => console.log(`  ${w.id} | ${w.name} -> ${w.url} [${(w.events || []).join(',')}] last=${w.lastStatus || 'never'}`));
      });
      return;
    }
    if (sub === 'add') {
      const name = positional[2];
      const url = positional[3];
      if (!name || !url) throw new Error('Usage: urdfw automation add <name> <url> [--events church.registered,lead.created]');
      const events = flags.events ? String(flags.events).split(',').map((s) => s.trim()).filter(Boolean) : ['*'];
      const data = await apiRequest(cfg, 'POST', '/api/automation/webhooks', { name, url, events });
      printOutput(data, flags, (d) => {
        console.log(`Registered webhook "${d.webhook.name}" (${d.webhook.id})`);
        console.log(`  URL    : ${d.webhook.url}`);
        console.log(`  Events : ${d.webhook.events.join(', ')}`);
        console.log(`  Secret : ${d.webhook.secret} (save for HMAC-SHA256 verification)`);
      });
      return;
    }
    if (sub === 'test') {
      const id = positional[2];
      if (!id) throw new Error('Usage: urdfw automation test <webhookId>');
      const data = await apiRequest(cfg, 'POST', `/api/automation/webhooks/${id}/test`, {});
      printOutput(data, flags, (d) => {
        const r = d.delivery || d;
        console.log(`Test delivery ${r.ok ? 'SUCCEEDED' : 'FAILED'} — HTTP ${r.statusCode} (${r.durationMs}ms)${r.error ? ' · ' + r.error : ''}`);
      });
      return;
    }
    if (sub === 'fire') {
      const event = positional[2];
      if (!event) throw new Error('Usage: urdfw automation fire <event> [--data \'{"key":"val"}\']');
      let payload = {};
      if (flags.data) payload = JSON.parse(flags.data);
      const data = await apiRequest(cfg, 'POST', '/api/automation/trigger', { event, payload });
      printOutput(data, flags, (d) => {
        console.log(`Dispatched "${d.event}" to ${d.matched} webhook(s).`);
      });
      return;
    }
    if (sub === 'runs') {
      const limit = flags.limit || 20;
      const data = await apiRequest(cfg, 'GET', `/api/automation/runs?limit=${limit}`);
      printOutput(data, flags, (d) => {
        const list = d.runs || [];
        console.log(`Recent Webhook Deliveries (${list.length}):`);
        list.forEach((r) => console.log(`  ${r.createdAt} | ${r.event} | HTTP ${r.statusCode} | ${r.ok ? 'OK' : 'FAIL'} (${r.durationMs}ms)`));
      });
      return;
    }
    throw new Error('Usage: urdfw automation <catalog|list|add|test|fire|runs>');
  }

  if (cmd === 'studio') {
    const sub = positional[1];
    if (sub === 'status') {
      const data = await apiRequest(cfg, 'GET', '/api/ai-studio/status');
      printOutput(data, flags, (d) => {
        console.log('Upper Room DFW AI Studio Providers:');
        Object.values(d.providers || {}).forEach((p) => {
          console.log(`  ${p.provider.padEnd(11)} : ${p.enabled ? 'CONNECTED' : 'OFF'} (${p.source}) model=${p.model || p.imageModel || '—'}`);
        });
      });
      return;
    }
    if (sub === 'infographic') {
      const topic = positional.slice(2).join(' ').trim();
      if (!topic) throw new Error('Usage: urdfw studio infographic "<topic>" [--slug church-slug] [--theme royal-sky]');
      const data = await apiRequest(cfg, 'POST', '/api/ai-studio/infographic', {
        topic,
        churchSlug: flags.slug || undefined,
        theme: flags.theme || 'royal-sky',
        includeVisualArtwork: !!flags.artwork,
      });
      printOutput(data, flags, (d) => {
        console.log(`Infographic "${d.spec?.title}" generated via ${d.provider}/${d.model} (SVG: ${d.svgMarkup?.length || 0} bytes)`);
      });
      return;
    }
    if (sub === 'audio') {
      const topic = positional.slice(2).join(' ').trim();
      if (!topic) throw new Error('Usage: urdfw studio audio "<topic>" [--slug church-slug]');
      const data = await apiRequest(cfg, 'POST', '/api/ai-studio/notebook-audio', {
        topic,
        churchSlug: flags.slug || undefined,
        synthesizeAudio: flags['no-audio'] ? false : true,
      });
      printOutput(data, flags, (d) => {
        console.log(`Notebook Audio "${d.episode?.title}" (${d.provider}/${d.model})`);
        if (d.audio?.audioUrl) console.log(`  Audio URL: ${d.audio.audioUrl}`);
      });
      return;
    }
    if (sub === 'visual') {
      const prompt = positional.slice(2).join(' ').trim();
      if (!prompt) throw new Error('Usage: urdfw studio visual "<prompt>" [--preset event-flyer] [--provider auto]');
      const data = await apiRequest(cfg, 'POST', '/api/ai-studio/visual', {
        prompt,
        preset: flags.preset || 'event-flyer',
        provider: flags.provider || 'auto',
        aspectRatio: flags.ratio || '16:9',
      });
      printOutput(data, flags, (d) => {
        console.log(`Visual generated (${d.provider}/${d.model}): ${d.imageUrl}`);
      });
      return;
    }
    if (sub === 'generate') {
      const mode = positional[2];
      const topic = positional.slice(3).join(' ').trim();
      if (!mode || !topic) throw new Error('Usage: urdfw studio generate <notebook-briefing|sermon-to-blog|outreach-campaign|flow-video-script|tasks-plan> "<topic>"');
      const data = await apiRequest(cfg, 'POST', '/api/ai-studio/generate', {
        mode,
        topic,
        provider: flags.provider || 'auto',
        churchSlug: flags.slug || undefined,
      });
      printOutput(data, flags, (d) => {
        console.log(`Generated ${d.mode} via ${d.provider}/${d.model}:\n`);
        console.log(d.content || '');
      });
      return;
    }
    throw new Error('Usage: urdfw studio <status|infographic|audio|visual|generate>');
  }

  if (cmd === 'ocr') {
    const sub = positional[1];
    if (sub === 'status') {
      const data = await apiRequest(cfg, 'GET', '/api/ocr/status');
      printOutput(data, flags, (d) => {
        console.log(`Upper Room DFW Smart Document Scanner`);
        console.log(`  Ready            : ${d.ready ? 'YES' : 'NO'} (preferred=${d.preferredEngine})`);
        console.log(`  Local OCR Worker : ${d.localWorker?.available ? 'INSTALLED v' + d.localWorker.version : (d.localWorker?.reason || 'not installed')}`);
        console.log(`  Cloud Vision     : gemini=${d.cloudVision?.gemini} openrouter=${d.cloudVision?.openrouter}`);
      });
      return;
    }
    if (sub === 'scan') {
      const filePath = positional[2];
      if (!filePath) throw new Error('Usage: urdfw ocr scan <file> [--mode event|bulletin|directory|raw] [--lang auto|en|es] [--stage] [--force] [--json]');
      const resolved = path.resolve(filePath);
      if (!fs.existsSync(resolved)) throw new Error(`File not found: ${resolved}`);
      const buf = fs.readFileSync(resolved);
      const ext = path.extname(resolved).toLowerCase();
      const mimeMap = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.pdf': 'application/pdf' };
      const mimeType = mimeMap[ext] || '';
      const mode = flags.mode || 'event';
      const data = await apiRequest(cfg, 'POST', '/api/ocr/scan', {
        filename: path.basename(resolved),
        mimeType,
        dataBase64: buf.toString('base64'),
        mode,
        language: flags.lang || 'auto',
        preferEngine: flags.engine || 'auto',
        forceRescan: !!flags.force,
      });
      if (flags.stage && mode === 'directory' && Array.isArray(data.structured?.churches) && data.structured.churches.length) {
        data.staged = await apiRequest(cfg, 'POST', '/api/ocr/stage-discovery', {
          churches: data.structured.churches,
          query: `CLI Batch/Scan: ${data.filename}`,
          city: data.structured.churches[0]?.area || 'Dallas',
        });
      }
      printOutput(data, flags, (d) => {
        console.log(`Scan Complete: ${d.filename} (${d.engine} · ${d.model} · ${Math.round((d.confidence || 0.9) * 100)}%${d.cached ? ' · CACHED' : ''})`);
        console.log(JSON.stringify(d.structured || {}, null, 2));
        if (d.staged) console.log(`Staged ${d.staged.newCount ?? d.staged.foundCount ?? 0} church(es) in Discovery Queue.`);
      });
      return;
    }
    if (sub === 'batch') {
      const dirPath = positional[2];
      if (!dirPath) throw new Error('Usage: urdfw ocr batch <folder> [--mode event|bulletin|directory|raw] [--lang auto|en|es] [--stage] [--json]');
      const resolvedDir = path.resolve(dirPath);
      if (!fs.existsSync(resolvedDir) || !fs.statSync(resolvedDir).isDirectory()) {
        throw new Error(`Directory not found: ${resolvedDir}`);
      }
      const mimeMap = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.pdf': 'application/pdf' };
      const files = fs.readdirSync(resolvedDir)
        .filter((f) => mimeMap[path.extname(f).toLowerCase()])
        .slice(0, Number(flags.limit) || 25);
      const mode = flags.mode || 'event';
      const results = [];
      for (const f of files) {
        const full = path.join(resolvedDir, f);
        try {
          const buf = fs.readFileSync(full);
          const scan = await apiRequest(cfg, 'POST', '/api/ocr/scan', {
            filename: f,
            mimeType: mimeMap[path.extname(f).toLowerCase()],
            dataBase64: buf.toString('base64'),
            mode,
            language: flags.lang || 'auto',
            forceRescan: !!flags.force,
          });
          results.push({ ok: true, filename: f, id: scan.id, cached: !!scan.cached, structured: scan.structured });
        } catch (err) {
          results.push({ ok: false, filename: f, error: err.message });
        }
      }
      const summary = {
        ok: true,
        folder: resolvedDir,
        mode,
        total: files.length,
        succeeded: results.filter((r) => r.ok).length,
        failed: results.filter((r) => !r.ok).length,
        results,
      };
      printOutput(summary, flags, (s) => {
        console.log(`Batch OCR Complete (${s.folder}): ${s.succeeded}/${s.total} succeeded, ${s.failed} failed`);
        s.results.forEach((r) => console.log(`  ${r.ok ? '✓' : '✗'} ${r.filename}${r.cached ? ' (cached)' : ''}${r.error ? ' — ' + r.error : ''}`));
      });
      return;
    }
    throw new Error('Usage: urdfw ocr <status|scan|batch>');
  }

  if (cmd === 'discover') {
    const sub = positional[1];
    if (sub === 'status') {
      const data = await apiRequest(cfg, 'GET', '/api/discovery/status');
      printOutput(data, flags, (d) => {
        console.log(`Upper Room DFW Church Discovery Engine`);
        console.log(`  Preferred Mode : ${d.preferredMode} (native=${d.nativeBinary}, docker=${d.dockerAvailable})`);
        console.log(`  Jobs / Staged  : ${d.totalJobs} job(s), ${d.stagedCandidates} staged candidate(s)`);
      });
      return;
    }
    if (sub === 'jobs') {
      const data = await apiRequest(cfg, 'GET', '/api/discovery/jobs');
      printOutput(data, flags, (d) => {
        console.log(`Discovery Jobs (${(d.jobs || []).length}):`);
        (d.jobs || []).forEach((j) => console.log(`  ${j.id} | ${j.query} [${j.status}] found=${j.foundCount} new=${j.newCount} dup=${j.duplicateCount}`));
      });
      return;
    }
    if (sub === 'start') {
      const query = positional.slice(2).join(' ').trim();
      if (!query) throw new Error('Usage: urdfw discover start "<query>" [--city Plano] [--depth 1] [--emails]');
      const data = await apiRequest(cfg, 'POST', '/api/discovery/jobs', {
        query,
        city: flags.city || 'Dallas',
        depth: Number(flags.depth) || 1,
        extractEmails: !!flags.emails,
      });
      printOutput(data, flags, (d) => console.log(`Discovery job started: ${d.job?.id} (${d.job?.query})`));
      return;
    }
    if (sub === 'approve') {
      const id = positional[2];
      if (!id) throw new Error('Usage: urdfw discover approve <candidateId>');
      const data = await apiRequest(cfg, 'POST', `/api/discovery/candidates/${id}/approve`, {});
      printOutput(data, flags, (d) => console.log(`Approved & published: ${d.listing?.name} (${d.listing?.slug})`));
      return;
    }
    throw new Error('Usage: urdfw discover <status|jobs|start|approve>');
  }

  throw new Error(`Unknown command: ${cmd}. Run "urdfw --help" for usage.`);
}

main().catch((err) => {
  const isJson = process.argv.includes('--json') || process.argv.includes('-j');
  if (isJson) {
    process.stderr.write(JSON.stringify({ ok: false, error: err.message, status: err.status || 1 }) + '\n');
  } else {
    process.stderr.write(`Error: ${err.message}\n`);
  }
  process.exit(1);
});
