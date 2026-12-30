const jwt = require('jsonwebtoken');
const { isProduction } = require('./security');

const JWT_SECRET = process.env.JWT_SECRET || 'urdfw-dev-secret-change-in-production';

if (isProduction() && (!process.env.JWT_SECRET || JWT_SECRET === 'urdfw-dev-secret-change-in-production')) {
  console.error('\n  FATAL: JWT_SECRET must be set in production.\n');
  process.exit(1);
}

function signToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
}

function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

function authOptional(req, res, next) {
  if (req.user) return next();
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (token) {
    try {
      req.user = verifyToken(token);
    } catch { /* ignore */ }
  }
  next();
}

function authRequired(req, res, next) {
  if (req.user) return next();
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ ok: false, error: 'Unauthorized' });
  try {
    req.user = verifyToken(token);
    next();
  } catch {
    return res.status(401).json({ ok: false, error: 'Invalid or expired token' });
  }
}

function adminRequired(req, res, next) {
  authRequired(req, res, () => {
    if (req.user?.role !== 'admin') return res.status(403).json({ ok: false, error: 'Admin only' });
    next();
  });
}

module.exports = { signToken, verifyToken, authOptional, authRequired, adminRequired, JWT_SECRET };