#!/usr/bin/env node
/**
 * Zero-touch Floci setup for Upper Room DFW local development.
 *
 *   npm run floci:ready          # start Floci + UI, create bucket, print status
 *   npm run floci:ready -- --server   # also start the site on :8000
 *   npm run dev:floci            # same as --server
 *
 * After this once, plain `npm start` / `npm run restart` uses Floci via .env.floci
 * (auto-loaded only on local machines, never on Amplify).
 */
const { execSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');

const ROOT = path.join(__dirname, '..');
const COMPOSE = path.join(ROOT, 'docker-compose.floci.yml');
const ENV_FLOCI = path.join(ROOT, '.env.floci');
const ENDPOINT = 'http://127.0.0.1:4566';
const BUCKET = 'upperroomdfw-local';
const withServer = process.argv.includes('--server') || process.argv.includes('-s');
const withUi = !process.argv.includes('--no-ui');

function log(msg) {
  console.log(msg);
}

function run(cmd, opts = {}) {
  try {
    return execSync(cmd, {
      cwd: ROOT,
      stdio: opts.silent ? 'pipe' : 'inherit',
      encoding: 'utf8',
      env: { ...process.env, ...opts.env },
      shell: true,
    });
  } catch (e) {
    if (opts.allowFail) return e.stdout || e.stderr || '';
    // Docker Compose often writes progress to stderr; if containers exist, continue
    if (opts.dockerCompose) {
      try {
        const ps = execSync('docker ps -q -f name=urdfw-floci', { encoding: 'utf8', shell: true });
        if (ps && ps.trim()) return '';
      } catch { /* fall through */ }
    }
    throw e;
  }
}

function httpGet(url, timeoutMs = 4000) {
  return new Promise((resolve) => {
    const lib = url.startsWith('https') ? https : http;
    const req = lib.get(url, { timeout: timeoutMs }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        resolve({
          ok: res.statusCode >= 200 && res.statusCode < 500,
          status: res.statusCode,
          body: Buffer.concat(chunks).toString('utf8'),
        });
      });
    });
    req.on('error', (e) => resolve({ ok: false, error: e.message }));
    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, error: 'timeout' });
    });
  });
}

async function waitForFloci(maxMs = 120000) {
  const start = Date.now();
  const paths = ['/_floci/health', '/_localstack/health', '/', '/health'];
  while (Date.now() - start < maxMs) {
    for (const p of paths) {
      const r = await httpGet(ENDPOINT + p, 2500);
      if (r.ok) {
        log(`  ✓ Floci responding on ${ENDPOINT}${p} (HTTP ${r.status})`);
        return true;
      }
    }
    process.stdout.write('.');
    await new Promise((r) => setTimeout(r, 2000));
  }
  process.stdout.write('\n');
  return false;
}

function ensureEnvFloci() {
  const content = `# Auto-loaded for local dev only (never on Amplify).
# Managed by scripts/floci-ready.js — safe to leave in place.
USE_FLOCI=1
AWS_ENDPOINT_URL=http://127.0.0.1:4566
FLOCI_ENDPOINT=http://127.0.0.1:4566
AWS_ACCESS_KEY_ID=test
AWS_SECRET_ACCESS_KEY=test
AWS_REGION=us-east-1
AWS_DEFAULT_REGION=us-east-1
AWS_S3_FORCE_PATH_STYLE=true
DB_BACKUP_BUCKET=${BUCKET}
DB_BACKUP_KEY=data/urdfw.db
DB_BACKUP_INTERVAL_MS=120000
MEDIA_BUCKET=${BUCKET}
MEDIA_PUBLIC_BASE=http://localhost:8000
`;
  fs.writeFileSync(ENV_FLOCI, content);
  log(`  ✓ Wrote ${path.relative(ROOT, ENV_FLOCI)}`);
}

function dockerAvailable() {
  try {
    run('docker info', { silent: true });
    return true;
  } catch {
    return false;
  }
}

function startCompose() {
  const profile = withUi ? '--profile ui' : '';
  log('\n▶ Starting Floci containers…');
  const cmd = `docker compose -f "${COMPOSE}" ${profile} up -d`.replace(/\s+/g, ' ').trim();
  try {
    run(cmd, { dockerCompose: true });
  } catch (e) {
    // One more attempt — image may still be starting
    run(cmd, { dockerCompose: true, allowFail: true });
  }
}

async function ensureBucket() {
  log('\n▶ Ensuring S3 bucket…');
  const env = {
    AWS_ACCESS_KEY_ID: 'test',
    AWS_SECRET_ACCESS_KEY: 'test',
    AWS_DEFAULT_REGION: 'us-east-1',
    AWS_REGION: 'us-east-1',
  };

  // Prefer AWS CLI if present
  try {
    run(
      `aws --endpoint-url=${ENDPOINT} s3 mb s3://${BUCKET} --region us-east-1 2>&1 || aws --endpoint-url=${ENDPOINT} s3 ls s3://${BUCKET} --region us-east-1 2>&1`,
      { silent: true, env: { ...process.env, ...env } }
    );
    log(`  ✓ Bucket s3://${BUCKET} ready (aws cli)`);
    return true;
  } catch {
    /* try SDK */
  }

  try {
    const { S3Client, CreateBucketCommand, HeadBucketCommand } = require('@aws-sdk/client-s3');
    const client = new S3Client({
      region: 'us-east-1',
      endpoint: ENDPOINT,
      forcePathStyle: true,
      credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
    });
    try {
      await client.send(new HeadBucketCommand({ Bucket: BUCKET }));
      log(`  ✓ Bucket s3://${BUCKET} already exists`);
    } catch {
      await client.send(new CreateBucketCommand({ Bucket: BUCKET }));
      log(`  ✓ Created bucket s3://${BUCKET}`);
    }
    return true;
  } catch (e) {
    log(`  ⚠ Bucket setup: ${e.message}`);
    log('    (Server can still run; first backup may create objects when Floci is ready.)');
    return false;
  }
}

function printStatus() {
  log(`
═══════════════════════════════════════════════════════════
  Floci is ready — you do not need to configure anything
═══════════════════════════════════════════════════════════
  S3 API:     ${ENDPOINT}
  Bucket:     ${BUCKET}
  Console:    http://127.0.0.1:4500   ${withUi ? '(started)' : '(npm run floci:ui)'}
  Env file:   .env.floci  (auto-loaded by local server only)

  Start the site (any of these):
    npm run dev:floci     ← recommended (Floci + server)
    npm run restart       ← uses Floci automatically now
    npm start

  Stop Floci later:
    npm run floci:down

  Production go-live is unchanged:
    npm run push:live     (real Amplify + S3 — ignores Floci)
═══════════════════════════════════════════════════════════
`);
}

function startServer() {
  log('\n▶ Starting Upper Room DFW on http://localhost:8000 …\n');
  const child = spawn(process.execPath, [path.join(ROOT, 'scripts', 'restart-server.js')], {
    cwd: ROOT,
    stdio: 'inherit',
    shell: true,
    env: { ...process.env },
  });
  child.on('exit', (code) => process.exit(code ?? 0));
}

async function main() {
  log('=== Upper Room DFW — Floci zero-touch setup ===\n');

  if (!dockerAvailable()) {
    console.error('Docker is not running. Start Docker Desktop, then re-run: npm run floci:ready');
    process.exit(1);
  }
  log('  ✓ Docker is running');

  if (!fs.existsSync(COMPOSE)) {
    console.error('Missing docker-compose.floci.yml');
    process.exit(1);
  }

  ensureEnvFloci();
  startCompose();

  log('\n▶ Waiting for Floci on :4566 …');
  const ok = await waitForFloci(120000);
  if (!ok) {
    console.error('\nFloci did not become healthy in time.');
    console.error('Check: docker logs urdfw-floci');
    console.error('Then re-run: npm run floci:ready');
    process.exit(1);
  }

  await ensureBucket();
  printStatus();

  if (withServer) startServer();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
