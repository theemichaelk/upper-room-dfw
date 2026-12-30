#!/usr/bin/env node
/**
 * Build & deploy the Upper Room DFW API container to ECR + EC2 (tsbr-prod-ec2) via SSM.
 * Stages a clean temporary build context under os.tmpdir() to avoid OneDrive mmap/locking issues.
 *
 * Usage:
 *   npm run deploy:api
 */
const { execSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const ACCOUNT = process.env.AWS_ACCOUNT_ID || '072320589330';
const REGION = process.env.AWS_REGION || 'us-east-1';
const PROFILE = process.env.AWS_PROFILE || 'new-aws';
const INSTANCE_ID = process.env.EC2_INSTANCE_ID || 'i-00e100431d0c38fce';
const REPO = `${ACCOUNT}.dkr.ecr.${REGION}.amazonaws.com/upper-room-dfw`;
const IMAGE = `${REPO}:latest`;
const ENV = { ...process.env, AWS_PROFILE: PROFILE, AWS_REGION: REGION };

function sh(cmd, opts = {}) {
  return execSync(cmd, { stdio: opts.capture ? 'pipe' : 'inherit', env: ENV, shell: true, ...opts });
}

function stageBuildContext() {
  const ctx = path.join(os.tmpdir(), `urdfw-docker-ctx-${Date.now()}`);
  fs.mkdirSync(ctx, { recursive: true });

  const copyItems = [
    'Dockerfile',
    'package.json',
    'package-lock.json',
    'server',
    'data',
    'cli',
    'llms.txt',
    'llms-full.txt',
    '.well-known',
    '404.html',
  ];

  for (const item of copyItems) {
    const src = path.join(ROOT, item);
    if (!fs.existsSync(src)) continue;
    const dst = path.join(ctx, item);
    fs.cpSync(src, dst, {
      recursive: true,
      filter: (p) => !/(\.db($|-)|node_modules|\.venv-ocr)/i.test(p),
    });
  }
  return ctx;
}

function deployToEc2() {
  const remoteScript = [
    'set -e',
    `aws ecr get-login-password --region ${REGION} | docker login --username AWS --password-stdin ${ACCOUNT}.dkr.ecr.${REGION}.amazonaws.com`,
    `docker pull ${IMAGE}`,
    'docker rm -f upper-room-dfw >/dev/null 2>&1 || true',
    `docker run -d --name upper-room-dfw --restart unless-stopped -p 8000:8000 --env-file /opt/upper-room-dfw/.env -v /opt/upper-room-dfw/data:/app/server/data ${IMAGE}`,
    'for i in $(seq 1 25); do if curl -sf http://127.0.0.1:8000/api/health; then echo ""; echo "EC2_CONTAINER_HEALTHY"; exit 0; fi; sleep 2; done',
    'docker logs --tail 40 upper-room-dfw; exit 1',
  ];

  const payloadFile = path.join(os.tmpdir(), `urdfw-ssm-${Date.now()}.json`);
  fs.writeFileSync(payloadFile, JSON.stringify({ commands: remoteScript }));
  try {
    const out = sh(
      `aws ssm send-command --instance-ids ${INSTANCE_ID} --document-name AWS-RunShellScript --parameters file://${payloadFile} --profile ${PROFILE} --region ${REGION} --query "Command.CommandId" --output text`,
      { capture: true }
    ).toString().trim();
    console.log('SSM Command ID:', out);

    for (let i = 0; i < 36; i += 1) {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5000);
      const status = sh(
        `aws ssm get-command-invocation --command-id ${out} --instance-id ${INSTANCE_ID} --profile ${PROFILE} --region ${REGION} --query "Status" --output text`,
        { capture: true }
      ).toString().trim();
      process.stdout.write(`  [ssm ${i + 1}] ${status}\n`);
      if (status === 'Success') {
        const stdout = sh(
          `aws ssm get-command-invocation --command-id ${out} --instance-id ${INSTANCE_ID} --profile ${PROFILE} --region ${REGION} --query "StandardOutputContent" --output text`,
          { capture: true }
        ).toString().trim();
        console.log('\nEC2 Health Output:\n', stdout.split('\n').slice(-5).join('\n'));
        return;
      }
      if (['Failed', 'TimedOut', 'Cancelled'].includes(status)) {
        const stderr = sh(
          `aws ssm get-command-invocation --command-id ${out} --instance-id ${INSTANCE_ID} --profile ${PROFILE} --region ${REGION} --query "StandardErrorContent" --output text`,
          { capture: true }
        ).toString().trim();
        throw new Error(`SSM deploy ${status}:\n${stderr}`);
      }
    }
    throw new Error('Timed out waiting for SSM deploy completion');
  } finally {
    try { fs.unlinkSync(payloadFile); } catch { /* ignore */ }
  }
}

function main() {
  console.log(`=== Upper Room DFW — API Deploy (${IMAGE} → ${INSTANCE_ID}) ===`);
  const ctx = stageBuildContext();
  try {
    console.log('▶ Staging clean build context:', ctx);
    sh(`docker build -t upper-room-dfw:latest -t ${IMAGE} "${ctx}"`);
    console.log('▶ Logging into ECR and pushing image...');
    const pw = sh(`aws ecr get-login-password --profile ${PROFILE} --region ${REGION}`, { capture: true }).toString().trim();
    execSync(`docker login --username AWS --password-stdin ${ACCOUNT}.dkr.ecr.${REGION}.amazonaws.com`, {
      input: pw + '\n',
      stdio: ['pipe', 'inherit', 'inherit'],
      shell: true,
    });
    sh(`docker push ${IMAGE}`);
    console.log('▶ Rolling out container on EC2 via SSM...');
    deployToEc2();
    console.log('\n✓ API deployed cleanly to EC2!');
  } finally {
    try { fs.rmSync(ctx, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

main();
