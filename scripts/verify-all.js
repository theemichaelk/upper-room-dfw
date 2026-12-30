#!/usr/bin/env node
/**
 * Upper Room DFW — Verification-Before-Completion Gate (`npm run verify:all`)
 *
 * Runs:
 *   1. Superpowers plugin & URDFW domain skill integrity check
 *   2. S3/Amplify deploy exclusion check (.agents/, docs/, .env)
 *   3. Secret leak scan across tracked files
 *   4. Zero-warning injection audit (`scripts/audit-injection.js`)
 *   5. Mobile offline audit (`upperroom-dfw-mobile/scripts/audit-offline.mjs`)
 *   6. Live server suites (`test-api.js`, `test-features.js`, `test-pinecone.js`)
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const BASE = (process.env.URDFW_URL || 'http://localhost:8000').replace(/\/$/, '');

const REQUIRED_SKILLS = [
  'urdfw-backend-security',
  'urdfw-frontend-portal',
  'urdfw-church-catalog',
  'urdfw-blog-seo-drip',
  'urdfw-mobile-sync',
  'urdfw-release-gate',
  'ui-ux-pro-max',
  'urdfw-maps-discovery',
  'urdfw-document-ocr',
];

let failed = 0;

function step(label, ok, detail) {
  if (ok) {
    console.log(`  ✓ ${label}`);
  } else {
    console.error(`  ✗ ${label}${detail ? ' — ' + detail : ''}`);
    failed++;
  }
}

function runNodeScript(relScript, args = [], opts = {}) {
  const full = path.join(ROOT, relScript);
  const res = spawnSync(process.execPath, [full, ...args], {
    cwd: opts.cwd || ROOT,
    encoding: 'utf8',
    env: process.env,
  });
  return res;
}

function checkHealth() {
  return new Promise((resolve) => {
    const u = new URL('/api/health', BASE);
    const req = http.get({ hostname: u.hostname, port: u.port || 80, path: u.pathname, timeout: 3000 }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}

async function main() {
  console.log('\n=== Upper Room DFW — Verification Gate ===\n');

  // 1. Superpowers plugin + 6 domain skills integrity
  const spManifest = path.join(ROOT, '.agents', 'plugins', 'superpowers', '.antigravity-plugin', 'plugin.json');
  step('Superpowers plugin manifest present', fs.existsSync(spManifest));

  const spSkillsDir = path.join(ROOT, '.agents', 'plugins', 'superpowers', 'skills');
  const spCount = fs.existsSync(spSkillsDir)
    ? fs.readdirSync(spSkillsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).length
    : 0;
  step(`Superpowers core skills installed (${spCount})`, spCount >= 12, `found ${spCount}`);

  let validDomainSkills = 0;
  for (const name of REQUIRED_SKILLS) {
    const p = path.join(ROOT, '.agents', 'skills', name, 'SKILL.md');
    if (fs.existsSync(p)) {
      const s = fs.readFileSync(p, 'utf8');
      if (/^---\r?\nname:\s*.+\r?\ndescription:\s*.+\r?\n---/s.test(s)) validDomainSkills++;
    }
  }
  step(`All ${REQUIRED_SKILLS.length} custom URDFW domain skills valid`, validDomainSkills === REQUIRED_SKILLS.length, `${validDomainSkills}/${REQUIRED_SKILLS.length}`);

  const wsManifest = path.join(ROOT, '.agents', 'plugins', 'urdfw-playbooks', 'plugin.json');
  const wsSkillsDir = path.join(ROOT, '.agents', 'plugins', 'urdfw-playbooks', 'skills');
  const wsAgentsDir = path.join(ROOT, '.agents', 'plugins', 'urdfw-playbooks', 'agents');
  const wsSkills = fs.existsSync(wsSkillsDir) ? fs.readdirSync(wsSkillsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).length : 0;
  const wsAgents = fs.existsSync(wsAgentsDir) ? fs.readdirSync(wsAgentsDir).filter((f) => f.endsWith('.md')).length : 0;
  step(`Upper Room DFW Specialist Playbooks valid (${wsSkills} skills, ${wsAgents} agents)`, fs.existsSync(wsManifest) && wsSkills >= 20 && wsAgents >= 20);

  // Repository isolation & data safety check (no external git remotes, submodules, or nested .git inside .agents)
  const hasGitmodules = fs.existsSync(path.join(ROOT, '.gitmodules'));
  const gitConfig = fs.existsSync(path.join(ROOT, '.git', 'config'))
    ? fs.readFileSync(path.join(ROOT, '.git', 'config'), 'utf8')
    : '';
  const externalRemote = /url\s*=\s*.*github\.com\/(?!theemichaelk\/upper-room-dfw)/i.test(gitConfig);
  const agentsNestedGit = [];
  (function checkAgentsGit(dir) {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.name === '.git') agentsNestedGit.push(path.relative(ROOT, full));
      else if (e.isDirectory()) checkAgentsGit(full);
    }
  })(path.join(ROOT, '.agents'));
  step(
    'Self-contained repo isolation (no external remotes, submodules, or nested .agents/.git)',
    !hasGitmodules && !externalRemote && agentsNestedGit.length === 0,
    [hasGitmodules && '.gitmodules present', externalRemote && 'external remote', agentsNestedGit.join(',')].filter(Boolean).join('; ')
  );

  // Validate Church JSON-LD structured data across all churches/*.html
  const churchesDir = path.join(ROOT, 'churches');
  let ldChecked = 0;
  const ldBad = [];
  if (fs.existsSync(churchesDir)) {
    for (const f of fs.readdirSync(churchesDir)) {
      if (!f.endsWith('.html') || f === 'index.html') continue;
      ldChecked++;
      const html = fs.readFileSync(path.join(churchesDir, f), 'utf8');
      const m = html.match(/<script\s+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/i);
      if (!m) { ldBad.push(f + ':missing'); continue; }
      try {
        const j = JSON.parse(m[1]);
        if (!j['@type'] || !j.name) ldBad.push(f + ':incomplete');
      } catch {
        ldBad.push(f + ':invalid-json');
      }
    }
  }
  step(`All ${ldChecked} church detail pages have valid JSON-LD schema`, ldBad.length === 0, ldBad.slice(0, 5).join(', '));

  // 2. Deploy safety excludes
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const deployS3 = pkg.scripts?.['deploy:s3'] || '';
  const amplifyBundle = fs.readFileSync(path.join(ROOT, 'scripts', 'build-amplify-bundle.js'), 'utf8');
  step('deploy:s3 excludes .agents/, docs/, .github/, .env', deployS3.includes('--exclude .agents/**') && deployS3.includes('--exclude docs/**') && deployS3.includes('--exclude .env'));
  step('build-amplify-bundle.js excludes .agents, docs, .github', amplifyBundle.includes("'.agents'") && amplifyBundle.includes("'docs'") && amplifyBundle.includes("'.github'"));

  // 3. Secret scan across tracked files
  const secretHits = [];
  function scanSecrets(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules', '.git', '.amplify-hosting', 'upperroom-dfw-mobile'].includes(e.name)) continue;
      if ((e.name === 'superpowers' || e.name === 'urdfw-playbooks') && dir.endsWith('plugins')) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) scanSecrets(full);
      else if (/\.(js|md|html|json|yml|example)$/.test(e.name) && e.name !== 'amplify-env.production.json') {
        const s = fs.readFileSync(full, 'utf8');
        if (/pcsk_[A-Za-z0-9_]{12,}|AQ\.Ab8[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{35}|sk-or-v1-[a-f0-9]{20,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[0-9a-f]{32}|sk_live_[A-Za-z0-9]{12,}|AKIA[0-9A-Z]{16}|Kingme05\$/.test(s)) {
          secretHits.push(path.relative(ROOT, full));
        }
      }
    }
  }
  scanSecrets(ROOT);
  step('Zero committed secrets in tracked files', secretHits.length === 0, secretHits.join(', '));

  // 4. Injection & duplicate audits (0 critical, 0 warnings, 0 duplicate sets)
  const inj = runNodeScript('scripts/audit-injection.js');
  const injOut = (inj.stdout || '') + (inj.stderr || '');
  const injClean = inj.status === 0 && /Critical issues:\s+0/.test(injOut) && /Warnings:\s+0/.test(injOut);
  step('audit-injection.js passes with 0 critical and 0 warnings', injClean, injClean ? '' : injOut.trim().slice(-240));

  const dup = runNodeScript('scripts/audit-duplicates.js');
  const dupOut = (dup.stdout || '') + (dup.stderr || '');
  step('audit-duplicates.js passes with 0 duplicate sets', dup.status === 0 && /Duplicate sets:\s+0/.test(dupOut), dup.status === 0 ? '' : dupOut.trim().slice(-240));

  // 5. Mobile offline audit
  const mobScript = path.join(ROOT, 'upperroom-dfw-mobile', 'scripts', 'audit-offline.mjs');
  if (fs.existsSync(mobScript)) {
    const mob = spawnSync(process.execPath, [mobScript], { cwd: path.join(ROOT, 'upperroom-dfw-mobile'), encoding: 'utf8' });
    step('mobile audit:offline passes', mob.status === 0, mob.status === 0 ? '' : (mob.stderr || mob.stdout));
  }

  // 6. Live server suites
  const serverUp = await checkHealth();
  if (!serverUp) {
    step(`Local server reachable at ${BASE}`, false, 'Start server before running verify:all');
  } else {
    for (const [label, script] of [
      ['test-api.js', 'scripts/test-api.js'],
      ['test-features.js', 'scripts/test-features.js'],
      ['test-pinecone.js', 'scripts/test-pinecone.js'],
      ['test-e2e-flows.js', 'scripts/test-e2e-flows.js'],
      ['test-subscriptions.js', 'scripts/test-subscriptions.js'],
      ['test-automation.js', 'scripts/test-automation.js'],
      ['test-ai-studio.js', 'scripts/test-ai-studio.js'],
      ['test-social-connect.js', 'scripts/test-social-connect.js'],
      ['test-maps-discovery.js', 'scripts/test-maps-discovery.js'],
      ['test-ocr-scanner.js', 'scripts/test-ocr-scanner.js'],
    ]) {
      const r = runNodeScript(script);
      step(`${label} passes`, r.status === 0, r.status === 0 ? '' : (r.stdout + r.stderr).trim().slice(-240));
    }
  }

  console.log(`\n=== VERIFY GATE: ${failed === 0 ? 'ALL PASSED' : failed + ' FAILED'} ===\n`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
