const bcrypt = require('bcryptjs');
const { uuid } = require('./utils');
const { isProduction } = require('./middleware/security');

function adminEmailList() {
  const raw =
    process.env.ADMIN_EMAILS ||
    process.env.ADMIN_EMAIL ||
    'theesaintmichael@gmail.com,michaelk@tsbrenterprises.com';
  return raw.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
}

function displayName(email) {
  if (email === 'michaelk@tsbrenterprises.com') return 'Michael K — TSB Enterprises';
  if (email === 'theesaintmichael@gmail.com') return 'Michael — Admin';
  return email.split('@')[0].replace(/[._]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function ensureAdmins(db) {
  const emails = adminEmailList();
  const explicitPass = (process.env.ADMIN_PASSWORD || '').trim();
  const adminPass = explicitPass || (isProduction() ? '' : 'admin123');
  if (!adminPass) {
    console.warn('[admins] ADMIN_PASSWORD not set in production — keeping existing admin hashes only.');
    return;
  }
  const hash = bcrypt.hashSync(adminPass, 10);
  const now = new Date().toISOString();

  for (const email of emails) {
    const existing = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!existing) {
      db.prepare(
        'INSERT INTO users (id, email, password_hash, name, role, email_verified, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(uuid(), email, hash, displayName(email), 'admin', 1, now);
      console.log('[admins] Created admin:', email);
      continue;
    }
    if (explicitPass || !existing.password_hash) {
      db.prepare('UPDATE users SET role = ?, password_hash = ?, name = ? WHERE id = ?').run(
        'admin',
        hash,
        displayName(email),
        existing.id
      );
    } else if (existing.role !== 'admin') {
      db.prepare('UPDATE users SET role = ?, name = ? WHERE id = ?').run(
        'admin',
        displayName(email),
        existing.id
      );
    }
  }
}

module.exports = { ensureAdmins, adminEmailList };