/**
 * Upper Room DFW — Official Antigravity CLI (`agy`) Headless Engine Runner
 *
 * Invokes `agy` via its official non-interactive print mode:
 *   agy -p "<prompt>" --model <model> --output-format json --disable-slash-commands --print-timeout 45s
 *
 * Safety & Reliability:
 *  - Zero shell interpolation (`spawn(agyBin, args, { shell: false })`)
 *  - Non-blocking `getAntigravityCliStatus()` (<1ms fs check + background async `--version` refresh)
 *  - Bounded concurrency semaphore (max 3 simultaneous `agy` child processes) + hard timeout guard
 *  - Automatically disables itself on serverless/Amplify environments where `agy` is unavailable
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const MAX_CONCURRENT = 3;
let activeJobs = 0;
const waitQueue = [];

let cachedCliInfo = null;
let cachedAt = 0;
let versionProbeInFlight = false;

function isServerlessEnv() {
  return !!(
    process.env.AWS_EXECUTION_ENV ||
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
    process.env.AWS_APP_ID ||
    process.env.AMPLIFY_HOSTING ||
    process.env.DISABLE_ANTIGRAVITY_CLI === '1'
  );
}

function resolveAntigravityBinary() {
  const custom = (process.env.ANTIGRAVITY_CLI_PATH || '').trim();
  if (custom && fs.existsSync(custom)) return custom;

  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE || '', 'AppData', 'Local');
    const winDefault = path.join(localAppData, 'agy', 'bin', 'agy.exe');
    if (fs.existsSync(winDefault)) return winDefault;
  }

  try {
    const finder = process.platform === 'win32' ? 'where' : 'which';
    const r = spawnSync(finder, ['agy'], { encoding: 'utf8', timeout: 2000 });
    if (r.status === 0 && r.stdout.trim()) {
      return r.stdout.trim().split(/\r?\n/)[0].trim();
    }
  } catch { /* ignore */ }

  return null;
}

function refreshVersionAsync(binPath) {
  if (versionProbeInFlight || !binPath) return;
  versionProbeInFlight = true;
  try {
    const child = spawn(binPath, ['--version'], { windowsHide: true });
    let out = '';
    const t = setTimeout(() => { try { child.kill(); } catch { /* ignore */ } }, 8000);
    child.stdout?.on('data', (d) => { out += d.toString(); });
    child.on('close', (code) => {
      clearTimeout(t);
      versionProbeInFlight = false;
      if (code === 0 && cachedCliInfo) {
        const ver = out.trim().split(/\r?\n/).pop()?.trim();
        if (ver) cachedCliInfo.version = ver;
      }
    });
    child.on('error', () => { clearTimeout(t); versionProbeInFlight = false; });
  } catch {
    versionProbeInFlight = false;
  }
}

function getAntigravityCliStatus(forceRefresh = false) {
  if (!forceRefresh && cachedCliInfo && (Date.now() - cachedAt < 300_000)) {
    return cachedCliInfo;
  }
  if (isServerlessEnv()) {
    cachedCliInfo = { available: false, reason: 'Disabled in serverless/cloud environment', version: null, path: null };
    cachedAt = Date.now();
    return cachedCliInfo;
  }

  const binPath = resolveAntigravityBinary();
  if (!binPath) {
    cachedCliInfo = { available: false, reason: 'Antigravity CLI (agy) not found on PATH', version: null, path: null };
    cachedAt = Date.now();
    return cachedCliInfo;
  }

  const prevVersion = cachedCliInfo?.version || 'installed';
  cachedCliInfo = {
    available: true,
    version: prevVersion,
    path: binPath,
    authMode: 'antigravity-account',
    reason: 'Ready',
  };
  cachedAt = Date.now();
  refreshVersionAsync(binPath);
  return cachedCliInfo;
}

function acquireSlot() {
  if (activeJobs < MAX_CONCURRENT) {
    activeJobs += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => waitQueue.push(resolve));
}

function releaseSlot() {
  activeJobs = Math.max(0, activeJobs - 1);
  if (waitQueue.length > 0) {
    activeJobs += 1;
    const next = waitQueue.shift();
    next();
  }
}

function parseAgyJson(stdout) {
  const s = String(stdout || '').trim();
  if (!s) return null;
  try {
    return JSON.parse(s);
  } catch {
    const start = s.lastIndexOf('{"conversation_id"');
    const idx = start >= 0 ? start : s.indexOf('{');
    const end = s.lastIndexOf('}');
    if (idx >= 0 && end > idx) {
      try { return JSON.parse(s.slice(idx, end + 1)); } catch { /* ignore */ }
    }
  }
  return null;
}

async function runAntigravityCliText(prompt, {
  systemInstruction = '',
  model = 'gemini-4-carbon-low',
  timeoutMs = 60000,
} = {}) {
  const status = getAntigravityCliStatus();
  if (!status.available) {
    throw new Error(status.reason || 'Antigravity CLI unavailable');
  }
  const binPath = resolveAntigravityBinary();
  if (!binPath) throw new Error('Antigravity CLI binary not found');

  await acquireSlot();
  try {
    const fullPrompt = [
      systemInstruction ? `System Instructions:\n${systemInstruction}\n` : '',
      String(prompt || '').slice(0, 12000),
    ].filter(Boolean).join('\n');

    const printTimeoutSec = Math.max(25, Math.min(90, Math.round((timeoutMs - 6000) / 1000)));
    const useStdin = fullPrompt.length > 4000;
    const chosenModel = String(model || 'gemini-4-carbon-low');
    const args = [
      '-p',
      useStdin ? 'Follow the instructions provided on stdin strictly and return only the requested output.' : fullPrompt,
      '--model', chosenModel,
      '--output-format', 'json',
      '--disable-slash-commands',
      '--print-timeout', `${printTimeoutSec}s`,
    ];

    const start = Date.now();
    return await new Promise((resolve, reject) => {
      let stdout = '';
      let stderr = '';
      let settled = false;

      const child = spawn(binPath, args, {
        cwd: os.tmpdir(),
        env: Object.assign({}, process.env, { NO_COLOR: '1' }),
        stdio: [useStdin ? 'pipe' : 'ignore', 'pipe', 'pipe'],
        windowsHide: true,
        shell: false,
      });

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try { child.kill(); } catch { /* ignore */ }
        reject(new Error(`Antigravity CLI timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      child.stdout?.on('data', (d) => { stdout += d.toString(); });
      child.stderr?.on('data', (d) => { stderr += d.toString(); });

      child.on('error', (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      });

      child.on('close', (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);

        const parsed = parseAgyJson(stdout);
        const text = String(parsed?.response || '').trim();
        if (code === 0 && parsed?.status === 'SUCCESS' && text) {
          return resolve({
            text,
            model: chosenModel,
            conversationId: parsed?.conversation_id || null,
            durationSeconds: parsed?.duration_seconds || null,
            latencyMs: Date.now() - start,
            version: status.version,
          });
        }

        const errMsg = parsed?.error || (stderr || stdout || '').trim().slice(0, 260) || `Antigravity CLI exited with code ${code}`;
        reject(new Error(errMsg));
      });

      if (useStdin && child.stdin) {
        child.stdin.write(fullPrompt, 'utf8');
        child.stdin.end();
      }
    });
  } finally {
    releaseSlot();
  }
}

module.exports = {
  getAntigravityCliStatus,
  runAntigravityCliText,
};
