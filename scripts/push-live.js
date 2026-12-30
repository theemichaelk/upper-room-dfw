#!/usr/bin/env node
/**
 * Full production deploy for Upper Room DFW (AWS CloudFront + S3 + ECR + EC2):
 *   1. Build static assets & sync to private S3 web bucket (upperroomdfw-web-072320589330)
 *   2. Invalidate CloudFront distribution (E2L265MIECK0RZ)
 *   3. Build & push Docker API image to ECR + roll out on EC2 via SSM (unless --static-only)
 *
 * Usage:
 *   npm run push:live
 *   node scripts/push-live.js --static-only
 *   node scripts/push-live.js --api-only
 */
const { execSync } = require('child_process');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const REGION = process.env.AWS_REGION || 'us-east-1';
const PROFILE = process.env.AWS_PROFILE || 'new-aws';
const CF_DIST = process.env.CLOUDFRONT_DIST_ID || 'E2L265MIECK0RZ';

const args = new Set(process.argv.slice(2));
const staticOnly = args.has('--static-only');
const apiOnly = args.has('--api-only');

function run(cmd, label) {
  console.log('\n▶', label || cmd);
  execSync(cmd, {
    stdio: 'inherit',
    cwd: ROOT,
    shell: true,
    env: { ...process.env, AWS_PROFILE: PROFILE, AWS_REGION: REGION },
  });
}

async function main() {
  console.log(`=== Upper Room DFW — push:live (profile=${PROFILE}, region=${REGION}, cf=${CF_DIST}) ===`);

  if (!apiOnly) {
    run('npm run deploy:s3', 'Build & sync static assets to S3 (upperroomdfw-web-072320589330)');
    run(
      `aws cloudfront create-invalidation --distribution-id ${CF_DIST} --paths "/*" --profile ${PROFILE} --region ${REGION}`,
      `Invalidate CloudFront (${CF_DIST})`
    );
  }

  if (!staticOnly) {
    run('node scripts/deploy-api-ec2.js', 'Build & deploy API container to ECR + EC2');
  }

  console.log('\n✓ push:live complete. Verify with: URDFW_URL=https://upperroomdfw.com npm run test:ocr');
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
