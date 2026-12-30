#!/usr/bin/env node
/**
 * Weekly / daily blog drip publisher.
 *
 * Why this exists: posts use publishedAt as a gate in generate-blog.js, but
 * static HTML (noindex, blog.html, feed.xml, sitemap) only updates when the
 * generator runs. Without a recurring job, due posts never "go live".
 *
 * Usage:
 *   node scripts/publish-due-blog.js
 *   node scripts/publish-due-blog.js --sitemap
 *   node scripts/publish-due-blog.js --deploy   # also S3-sync blog artifacts (needs AWS CLI)
 *
 * Env:
 *   BLOG_DRIP_DEPLOY=1     same as --deploy
 *   S3_BUCKET              default upperroomdfw.com
 *   AWS_REGION             default us-east-2
 */
const { execSync, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'data', 'blog-posts.json');

function parseArgs(argv) {
  return {
    sitemap: argv.includes('--sitemap') || !argv.includes('--no-sitemap'),
    deploy: argv.includes('--deploy') || process.env.BLOG_DRIP_DEPLOY === '1',
    quiet: argv.includes('--quiet'),
  };
}

function loadSummary() {
  const data = JSON.parse(fs.readFileSync(DATA, 'utf8'));
  const now = new Date();
  const posts = data.posts || [];
  const live = posts.filter((p) => p.publishedAt && p.status !== 'draft' && new Date(p.publishedAt) <= now);
  const scheduled = posts.filter((p) => p.publishedAt && p.status !== 'draft' && new Date(p.publishedAt) > now);
  const next = scheduled.sort((a, b) => new Date(a.publishedAt) - new Date(b.publishedAt))[0];
  const staleStatus = posts.filter(
    (p) => p.publishedAt && p.status === 'scheduled' && new Date(p.publishedAt) <= now
  );
  return {
    total: posts.length,
    live: live.length,
    scheduled: scheduled.length,
    staleStatus: staleStatus.length,
    next: next ? { slug: next.slug, publishedAt: next.publishedAt, title: next.title } : null,
  };
}

function runNode(script, args = []) {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', script), ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    env: process.env,
  });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  if (r.status !== 0) {
    throw new Error(`${script} failed with exit ${r.status}`);
  }
}

function deployBlogArtifacts() {
  const bucket = process.env.S3_BUCKET || process.env.DEPLOY_S3_BUCKET || 'upperroomdfw.com';
  const region = process.env.AWS_REGION || 'us-east-2';
  const paths = [
    ['blog/', `s3://${bucket}/blog/`],
    ['blog.html', `s3://${bucket}/blog.html`],
    ['feed.xml', `s3://${bucket}/feed.xml`],
    ['sitemap.xml', `s3://${bucket}/sitemap.xml`],
    ['sitemap.html', `s3://${bucket}/sitemap.html`],
    ['index.html', `s3://${bucket}/index.html`],
    ['data/blog-posts.json', `s3://${bucket}/data/blog-posts.json`],
  ];

  console.log(`Deploying drip artifacts → s3://${bucket} (${region})`);
  for (const [local, remote] of paths) {
    const abs = path.join(ROOT, local);
    if (!fs.existsSync(abs)) {
      console.warn('  skip missing', local);
      continue;
    }
    if (fs.statSync(abs).isDirectory()) {
      execSync(`aws s3 sync "${abs}" "${remote}" --region ${region} --delete`, {
        cwd: ROOT,
        stdio: 'inherit',
        shell: true,
      });
    } else {
      execSync(`aws s3 cp "${abs}" "${remote}" --region ${region}`, {
        cwd: ROOT,
        stdio: 'inherit',
        shell: true,
      });
    }
  }

  const dist = process.env.CLOUDFRONT_DIST_ID || 'EI9QWFII46LGX';
  if (dist && process.env.BLOG_DRIP_INVALIDATE !== '0') {
    try {
      execSync(
        `aws cloudfront create-invalidation --distribution-id ${dist} --paths "/blog/*" "/blog.html" "/feed.xml" "/sitemap.xml" "/sitemap.html" "/index.html" "/data/blog-posts.json" --region ${region}`,
        { cwd: ROOT, stdio: 'inherit', shell: true }
      );
    } catch (err) {
      console.warn('CloudFront invalidation skipped:', err.message);
    }
  }
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const before = loadSummary();

  if (!opts.quiet) {
    console.log('=== Blog drip publish-due ===');
    console.log(`Before: ${before.live} live / ${before.scheduled} scheduled / ${before.staleStatus} stale status`);
    if (before.next) {
      console.log(`Next scheduled: ${before.next.slug} @ ${before.next.publishedAt}`);
    }
  }

  // generate-blog syncs status + rewrites HTML/index/RSS with publishedAt gate
  runNode('generate-blog.js');

  if (opts.sitemap) {
    runNode('generate-sitemap.js');
  }

  // Re-apply platform head/telemetry/meta/preconnect injection to regenerated blog & sitemap HTML
  runNode('inject-platform.js');

  // Keep Pinecone blog namespace in sync when PINECONE_API_KEY is configured
  if (process.env.PINECONE_API_KEY) {
    try {
      runNode('sync-pinecone.js', ['--namespace=blog']);
    } catch (err) {
      console.warn('Pinecone blog sync skipped:', err.message);
    }
  }

  const after = loadSummary();
  if (!opts.quiet) {
    console.log(`After:  ${after.live} live / ${after.scheduled} scheduled / ${after.staleStatus} stale status`);
    if (after.next) {
      console.log(`Next drip: ${after.next.slug} @ ${after.next.publishedAt}`);
    }
  }

  if (opts.deploy) {
    deployBlogArtifacts();
  } else if (!opts.quiet) {
    console.log('Tip: re-run with --deploy (or BLOG_DRIP_DEPLOY=1) to push blog/RSS/sitemap to S3.');
  }

  return { before, after };
}

if (require.main === module) {
  try {
    main();
  } catch (err) {
    console.error(err.message || err);
    process.exit(1);
  }
}

module.exports = { main, loadSummary };
