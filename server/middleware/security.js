function isProduction() {
  return process.env.NODE_ENV === 'production'
    || (process.env.APP_URL || '').includes('upperroomdfw.com');
}

const CSP_DIRECTIVES = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.tailwindcss.com https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://unpkg.com https://js.stripe.com https://www.google.com https://www.gstatic.com https://www.googletagmanager.com https://pagead2.googlesyndication.com https://googleads.g.doubleclick.net https://ep1.adtrafficquality.google https://ep2.adtrafficquality.google https://fundingchoicesmessages.google.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://unpkg.com",
  "font-src 'self' data: https://fonts.gstatic.com https://cdn.jsdelivr.net https://cdnjs.cloudflare.com",
  "img-src 'self' data: blob: https:",
  "media-src 'self' data: blob: https:",
  "connect-src 'self' https://upperroomdfw.com https://www.upperroomdfw.com https://api.stripe.com https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://*.googleapis.com https://*.googlesyndication.com https://*.doubleclick.net https://*.adtrafficquality.google https://fundingchoicesmessages.google.com https://cdn.jsdelivr.net https://unpkg.com",
  "frame-src 'self' https://js.stripe.com https://hooks.stripe.com https://www.google.com https://www.youtube.com https://maps.google.com https://googleads.g.doubleclick.net https://tpc.googlesyndication.com https://ep2.adtrafficquality.google https://www.googletagmanager.com",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'self'",
].join('; ');

function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', CSP_DIRECTIVES);
  if (isProduction()) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

function assertProductionSecrets() {
  if (!isProduction()) return;

  const weakJwt = !process.env.JWT_SECRET || process.env.JWT_SECRET === 'urdfw-dev-secret-change-in-production';
  if (weakJwt) {
    console.error('\n  FATAL: Set a strong JWT_SECRET in production (.env / Amplify).\n');
    process.exit(1);
  }

  const weakAdmin = process.env.ADMIN_PASSWORD === 'admin123';
  if (weakAdmin) {
    console.warn('  WARN: ADMIN_PASSWORD is still the default — use bcrypt admin users only.\n');
  }
}

module.exports = { securityHeaders, assertProductionSecrets, isProduction, CSP_DIRECTIVES };