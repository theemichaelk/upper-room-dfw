/**
 * Recurring blog drip: regenerate due posts on writable hosts.
 * Amplify/Lambda package FS is read-only — skip there (use Amplify build +
 * scripts/publish-due-blog.js / GitHub schedule instead).
 */
const { execFile } = require('child_process');
const path = require('path');
const { isLambdaLike, canWriteDir, projectRoot } = require('./writable-fs');

const DEFAULT_INTERVAL_MS = 12 * 60 * 60 * 1000; // 12 hours
const BOOT_DELAY_MS = 90 * 1000;

let timer = null;
let bootTimer = null;
let running = false;

function runPublishDue(root) {
  if (running) return Promise.resolve({ skipped: true, reason: 'already-running' });
  running = true;
  const script = path.join(root, 'scripts', 'publish-due-blog.js');
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [script, '--sitemap'],
      { cwd: root, timeout: 600000, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout, stderr) => {
        running = false;
        if (stdout) process.stdout.write(stdout);
        if (stderr) process.stderr.write(stderr);
        if (err) {
          console.warn('[blog-drip] publish-due failed:', err.message);
          resolve({ ok: false, error: err.message });
          return;
        }
        console.log('[blog-drip] publish-due completed');
        resolve({ ok: true });
      }
    );
  });
}

/**
 * Start background drip. Safe to call once at server boot.
 * Set BLOG_DRIP_SCHEDULER=0 to disable.
 */
function startBlogDripScheduler(opts = {}) {
  if (process.env.BLOG_DRIP_SCHEDULER === '0') {
    console.log('[blog-drip] scheduler disabled (BLOG_DRIP_SCHEDULER=0)');
    return { started: false, reason: 'disabled' };
  }
  if (isLambdaLike()) {
    console.log('[blog-drip] scheduler skipped (Lambda/Amplify read-only FS)');
    return { started: false, reason: 'lambda' };
  }

  const root = projectRoot(opts.rootDir);
  if (!canWriteDir(path.join(root, 'blog')) || !canWriteDir(path.join(root, 'data'))) {
    console.log('[blog-drip] scheduler skipped (blog/data not writable)');
    return { started: false, reason: 'not-writable' };
  }

  const intervalMs = Math.max(
    60 * 60 * 1000,
    parseInt(process.env.BLOG_DRIP_INTERVAL_MS || String(opts.intervalMs || DEFAULT_INTERVAL_MS), 10) || DEFAULT_INTERVAL_MS
  );

  const tick = () => {
    runPublishDue(root).catch((err) => console.warn('[blog-drip]', err.message));
  };

  if (bootTimer) clearTimeout(bootTimer);
  if (timer) clearInterval(timer);

  bootTimer = setTimeout(tick, opts.bootDelayMs != null ? opts.bootDelayMs : BOOT_DELAY_MS);
  timer = setInterval(tick, intervalMs);
  if (typeof timer.unref === 'function') timer.unref();
  if (bootTimer && typeof bootTimer.unref === 'function') bootTimer.unref();

  console.log(`[blog-drip] scheduler on (first run ~${Math.round((opts.bootDelayMs != null ? opts.bootDelayMs : BOOT_DELAY_MS) / 1000)}s, then every ${Math.round(intervalMs / 3600000)}h)`);
  return { started: true, intervalMs };
}

function stopBlogDripScheduler() {
  if (bootTimer) clearTimeout(bootTimer);
  if (timer) clearInterval(timer);
  bootTimer = null;
  timer = null;
}

module.exports = {
  startBlogDripScheduler,
  stopBlogDripScheduler,
  runPublishDue,
};
