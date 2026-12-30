#!/usr/bin/env node
/**
 * Pinecone CLI — sync churches, blog posts, and .md docs into Pinecone serverless index,
 * check index status, or run a semantic duplicate / SEO overlap audit.
 *
 * Usage:
 *   npm run pinecone:sync                 # upsert churches + blog + docs
 *   node scripts/sync-pinecone.js --namespace=churches
 *   npm run pinecone:status               # check connection & record counts
 *   npm run pinecone:audit                # run semantic overlap & coverage gap audit
 */
const path = require('path');
const ROOT = path.join(__dirname, '..');
require('dotenv').config({ path: path.join(ROOT, '.env') });

const {
  pineconeStatus,
  syncAll,
  auditSemanticHealth,
} = require('../server/services/pinecone');

function tryOpenDb() {
  try {
    const { initDb } = require('../server/db');
    return initDb();
  } catch {
    return null;
  }
}

async function main() {
  const args = process.argv.slice(2);
  const isStatus = args.includes('--status');
  const isAudit = args.includes('--audit');
  const nsArg = args.find((a) => a.startsWith('--namespace='));
  const namespace = nsArg ? nsArg.split('=')[1] : 'all';

  const db = tryOpenDb();
  try {
    if (isStatus) {
      const st = await pineconeStatus(db, ROOT);
      console.log(JSON.stringify(st, null, 2));
      process.exit(st.ok ? 0 : 1);
    }

    if (isAudit) {
      const report = await auditSemanticHealth(db, { rootDir: ROOT });
      console.log('\n  Upper Room DFW — Semantic Content & Catalog Audit');
      console.log('  ──────────────────────────────────────────────────');
      console.log(`  Churches:        ${report.totals.churches}`);
      console.log(`  Blog posts:      ${report.totals.blogPosts}`);
      console.log(`  Markdown chunks: ${report.totals.docChunks}`);
      console.log(`  Pinecone live:   ${report.pineconeConfigured ? 'yes' : 'no (local TF-IDF mode)'}`);
      console.log(`  Church overlaps: ${report.churchOverlaps.length}`);
      console.log(`  Blog overlaps:   ${report.blogOverlaps.length}`);
      console.log(`  City gaps (<3):  ${report.coverageGaps.length}`);
      if (report.churchOverlaps.length) {
        console.log('\n  Top Church Overlaps:');
        report.churchOverlaps.slice(0, 5).forEach((o) => {
          console.log(`   - ${o.a.name} (${o.a.area}) <-> ${o.b.name} (${o.b.area}) [${o.similarity}]`);
        });
      }
      if (report.blogOverlaps.length) {
        console.log('\n  Top Blog Overlaps (possible SEO cannibalization):');
        report.blogOverlaps.slice(0, 8).forEach((o) => {
          console.log(`   - ${o.a.slug} <-> ${o.b.slug} [${o.similarity}]`);
        });
      }
      if (report.coverageGaps.length) {
        console.log('\n  Cities in blog with < 3 churches:');
        report.coverageGaps.forEach((g) => console.log(`   - ${g.city}: ${g.churchCount}`));
      }
      console.log('');
      process.exit(0);
    }

    const res = await syncAll(db, { rootDir: ROOT, namespace });
    if (!res.ok) {
      console.error('[pinecone:sync]', res.error || 'Sync failed');
      process.exit(1);
    }
    console.log('\n  Pinecone Sync Complete');
    console.log('  ──────────────────────');
    console.log('  Index:', res.index?.indexName, res.index?.created ? '(newly created)' : '(existing)');
    for (const [ns, r] of Object.entries(res.synced || {})) {
      console.log(`  Namespace "${ns}": ${r.count} records upserted`);
    }
    console.log('');
  } finally {
    if (db && typeof db.close === 'function') db.close();
  }
}

main().catch((err) => {
  console.error('[pinecone]', err.message || err);
  process.exit(1);
});
