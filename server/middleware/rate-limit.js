function prune(buckets) {
  const now = Date.now();
  for (const [key, entry] of buckets) {
    if (now - entry.start > entry.windowMs * 2) buckets.delete(key);
  }
}

function createRateLimiter({ windowMs = 60000, max = 30, keyFn, maxBuckets = 10000 } = {}) {
  const buckets = new Map();
  const sweepMs = Math.max(windowMs, 60000);
  const sweepTimer = setInterval(() => prune(buckets), sweepMs);
  if (typeof sweepTimer.unref === 'function') sweepTimer.unref();

  return (req, res, next) => {
    const key = (keyFn || ((r) => r.ip || r.socket?.remoteAddress || 'unknown'))(req);
    const now = Date.now();
    let entry = buckets.get(key);

    if (!entry || now - entry.start > windowMs) {
      if (!entry && buckets.size >= maxBuckets) prune(buckets);
      entry = { start: now, count: 0, windowMs };
      buckets.set(key, entry);
    }

    entry.count += 1;
    if (entry.count > max) {
      res.setHeader('Retry-After', Math.ceil((entry.start + windowMs - now) / 1000));
      return res.status(429).json({ ok: false, error: 'Too many requests. Please try again shortly.' });
    }
    next();
  };
}

const isProd = process.env.NODE_ENV === 'production';
const authLimiter = createRateLimiter({ windowMs: 15 * 60000, max: isProd ? 20 : 120 });
const formLimiter = createRateLimiter({ windowMs: 60000, max: isProd ? 25 : 80 });
const apiLimiter = createRateLimiter({ windowMs: 60000, max: isProd ? 120 : 300 });
const ocrLimiter = createRateLimiter({ windowMs: 15 * 60000, max: isProd ? 25 : 120 });

module.exports = { createRateLimiter, authLimiter, formLimiter, apiLimiter, ocrLimiter };
