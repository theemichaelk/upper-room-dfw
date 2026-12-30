/**
 * SQLite backup/restore via S3 — survives Amplify cold starts.
 * Set DB_BACKUP_BUCKET (e.g. upperroomdfw.com) and DB_BACKUP_KEY (e.g. data/urdfw.db).
 */
const fs = require('fs');
const path = require('path');

let GetObjectCommand;
let PutObjectCommand;
let HeadObjectCommand;
let CreateBucketCommand;
const { createS3Client, isLocalS3 } = require('./services/s3-client');

function s3Ready() {
  return !!(process.env.DB_BACKUP_BUCKET && process.env.DB_BACKUP_KEY);
}

function getClient() {
  if (!GetObjectCommand) {
    ({ GetObjectCommand, PutObjectCommand, HeadObjectCommand, CreateBucketCommand } = require('@aws-sdk/client-s3'));
  }
  return createS3Client();
}

function bucketConfig() {
  return {
    bucket: process.env.DB_BACKUP_BUCKET,
    key: process.env.DB_BACKUP_KEY || 'data/urdfw.db',
  };
}

async function restoreDbIfNeeded(dbPath) {
  const { bucket, key } = bucketConfig();
  if (!bucket) return { restored: false, reason: 'no-bucket' };

  if (fs.existsSync(dbPath) && fs.statSync(dbPath).size > 8192) {
    return { restored: false, reason: 'local-exists' };
  }

  const client = getClient();
  try {
    await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    const res = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    const bytes = await res.Body.transformToByteArray();
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    fs.writeFileSync(dbPath, Buffer.from(bytes));
    console.log('[db-persist] Restored from s3://' + bucket + '/' + key);
    return { restored: true };
  } catch (err) {
    if (err.name === 'NotFound' || err.name === 'NoSuchKey' || err.$metadata?.httpStatusCode === 404) {
      console.log('[db-persist] No backup yet at s3://' + bucket + '/' + key);
      return { restored: false, reason: 'not-found' };
    }
    console.warn('[db-persist] Restore failed:', err.message);
    return { restored: false, reason: err.message };
  }
}

let localS3UnavailableUntil = 0;
let localS3Warned = false;
let activeDbRef = null;

async function backupNow(dbPath, opts = {}) {
  const { bucket, key } = bucketConfig();
  if (!bucket || !fs.existsSync(dbPath)) return { ok: false };

  if (isLocalS3() && !opts.force && Date.now() < localS3UnavailableUntil) {
    return { ok: false, skipped: true, reason: 'local-s3-offline' };
  }

  try {
    if (activeDbRef && typeof activeDbRef.pragma === 'function') {
      try { activeDbRef.pragma('wal_checkpoint(PASSIVE)'); } catch { /* ignore */ }
    }
    const client = getClient();
    const body = fs.readFileSync(dbPath);
    try {
      await client.send(new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: body,
        ContentType: 'application/x-sqlite3',
      }));
    } catch (putErr) {
      const noBucket = putErr?.name === 'NoSuchBucket' || /bucket does not exist/i.test(putErr?.message || '');
      if (isLocalS3() && noBucket && CreateBucketCommand) {
        await client.send(new CreateBucketCommand({ Bucket: bucket })).catch(() => {});
        await client.send(new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: body,
          ContentType: 'application/x-sqlite3',
        }));
      } else {
        throw putErr;
      }
    }
    localS3UnavailableUntil = 0;
    localS3Warned = false;
    console.log('[db-persist] Backed up to s3://' + bucket + '/' + key + (isLocalS3() ? ' (Floci/local)' : ''));
    return { ok: true, bytes: body.length, local: isLocalS3() };
  } catch (err) {
    const isConnRefused = /ECONNREFUSED|ENOTFOUND/i.test(err.message || '') || err.code === 'ECONNREFUSED';
    if (isLocalS3() && isConnRefused) {
      // Back off for 5 minutes when local Floci isn't running so logs stay clean
      localS3UnavailableUntil = Date.now() + 5 * 60 * 1000;
      if (!localS3Warned) {
        localS3Warned = true;
        console.warn('[db-persist] Local S3 (Floci) not running — skipping auto-backup (run `npm run floci:up` to enable).');
      }
      return { ok: false, error: err.message, localOffline: true };
    }
    console.warn('[db-persist] Backup failed:', err.message);
    return { ok: false, error: err.message };
  }
}

let backupTimer = null;

function scheduleBackup(dbPath) {
  if (!s3Ready()) return;
  const interval = parseInt(process.env.DB_BACKUP_INTERVAL_MS || '90000', 10);

  const run = () => backupNow(dbPath).catch(() => {});

  if (backupTimer) clearInterval(backupTimer);
  backupTimer = setInterval(run, interval);
  if (typeof backupTimer.unref === 'function') backupTimer.unref();

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    if (backupTimer) clearInterval(backupTimer);
    await backupNow(dbPath).catch(() => {});
    process.exit(0);
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);

  const bootRun = setTimeout(run, 5000);
  if (typeof bootRun.unref === 'function') bootRun.unref();
}

function wrapDbForAutoBackup(db, dbPath) {
  activeDbRef = db;
  if (!s3Ready()) return db;
  let pending = null;
  const queue = () => {
    if (pending) return;
    pending = setTimeout(async () => {
      pending = null;
      await backupNow(dbPath);
    }, 3000);
    if (typeof pending.unref === 'function') pending.unref();
  };
  const origPrepare = db.prepare.bind(db);
  db.prepare = function (sql) {
    const stmt = origPrepare(sql);
    const isWrite = /^\s*(INSERT|UPDATE|DELETE|REPLACE)/i.test(sql);
    if (!isWrite) return stmt;
    const origRun = stmt.run.bind(stmt);
    stmt.run = function (...args) {
      const result = origRun(...args);
      queue();
      return result;
    };
    return stmt;
  };
  return db;
}

module.exports = {
  s3Ready,
  restoreDbIfNeeded,
  backupNow,
  scheduleBackup,
  wrapDbForAutoBackup,
};