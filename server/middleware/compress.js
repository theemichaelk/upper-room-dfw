const zlib = require('zlib');

const COMPRESSIBLE_RE = /^(text\/|application\/(javascript|json|xml|rss\+xml)|image\/svg\+xml)/i;

/**
 * Lightweight native zlib (Brotli / Gzip) HTTP response compression middleware.
 * - Immediately bypasses binary streams (video/images/fonts) with zero RAM buffering.
 * - Compresses text/JSON/JS/CSS/SVG/XML payloads >= 1024 bytes when requested by client.
 * - Safely guards 204/304/HEAD/Range responses and weakens strong ETags per RFC 9110.
 */
function compressionMiddleware(req, res, next) {
  if (req.method === 'HEAD' || req.headers.range) return next();
  const ae = String(req.headers['accept-encoding'] || '');
  const useBr = /\bbr\b/i.test(ae) && typeof zlib.brotliCompressSync === 'function';
  const useGzip = !useBr && /\bgzip\b/i.test(ae);
  if (!useBr && !useGzip) return next();

  const origEnd = res.end.bind(res);
  const origWrite = res.write.bind(res);
  const chunks = [];
  let bypassed = false;
  let checkedContentType = false;

  function shouldCompress() {
    if (res.headersSent) return false;
    if (res.statusCode === 204 || res.statusCode === 304) return false;
    if (res.getHeader('Content-Encoding')) return false;
    const ct = String(res.getHeader('Content-Type') || '');
    return COMPRESSIBLE_RE.test(ct);
  }

  function appendVary(value) {
    const existing = res.getHeader('Vary');
    if (!existing) {
      res.setHeader('Vary', value);
    } else if (!new RegExp('\\b' + value + '\\b', 'i').test(String(existing))) {
      res.setHeader('Vary', String(existing) + ', ' + value);
    }
  }

  res.write = function (chunk, encoding, cb) {
    if (bypassed) return origWrite(chunk, encoding, cb);

    // On first write, if Content-Type is already known and NOT compressible (e.g. MP4/JPG/PNG),
    // bypass immediately so large binary files stream directly with zero memory buffering.
    if (!checkedContentType) {
      checkedContentType = true;
      const ct = String(res.getHeader('Content-Type') || '');
      if (ct && !shouldCompress()) {
        bypassed = true;
        return origWrite(chunk, encoding, cb);
      }
    }

    if (chunk) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof encoding === 'string' ? encoding : 'utf8'));
    }
    if (typeof encoding === 'function') encoding();
    else if (typeof cb === 'function') cb();
    return true;
  };

  res.end = function (chunk, encoding, cb) {
    if (bypassed) return origEnd(chunk, encoding, cb);
    if (chunk) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof encoding === 'string' ? encoding : 'utf8'));
    }
    const raw = chunks.length ? Buffer.concat(chunks) : Buffer.alloc(0);

    if (raw.length < 1024 || !shouldCompress()) {
      bypassed = true;
      return origEnd(raw, cb);
    }

    try {
      const compressed = useBr
        ? zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } })
        : zlib.gzipSync(raw, { level: 6 });

      const etag = res.getHeader('ETag');
      if (typeof etag === 'string' && !etag.startsWith('W/')) {
        res.setHeader('ETag', 'W/' + etag);
      }
      res.setHeader('Content-Encoding', useBr ? 'br' : 'gzip');
      appendVary('Accept-Encoding');
      res.setHeader('Content-Length', String(compressed.length));
      bypassed = true;
      return origEnd(compressed, cb);
    } catch {
      bypassed = true;
      return origEnd(raw, cb);
    }
  };

  next();
}

module.exports = { compressionMiddleware };
