import path from "node:path";
import fs from "node:fs";
import express from "express";
import cors from "cors";
import bcrypt from "bcryptjs";
import { openDatabase } from "./db.js";
import { seedDatabase } from "./seed.js";
import { signToken, requireAuth, optionalAuth, requireAdmin } from "./auth.js";
import { formatChurch, processVoiceCommand } from "./voice.js";

export function createApp(options = {}) {
  const dbPath = options.dbPath || process.env.DB_PATH || path.resolve(process.cwd(), "data", "upperroom.db");
  const db = openDatabase(dbPath);
  seedDatabase(db, { churchesJsonPath: options.churchesJsonPath });

  const app = express();
  const corsOrigins = process.env.CORS_ORIGINS || "*";
  app.use(cors({
    origin: corsOrigins === "*" ? true : corsOrigins.split(",").map((s) => s.trim()),
    credentials: true
  }));
  app.use(express.json({ limit: "1mb" }));

  const repoRoot = path.resolve(process.cwd(), "..");
  const imagesDir = path.join(repoRoot, "images");
  const pwaDir = path.join(repoRoot, "pwa");
  if (fs.existsSync(imagesDir)) {
    app.use("/images", express.static(imagesDir, { maxAge: "7d" }));
  }
  if (fs.existsSync(pwaDir)) {
    app.use("/mobile", express.static(pwaDir));
    app.get("/mobile", (_req, res) => res.sendFile(path.join(pwaDir, "index.html")));
  }

  app.get("/health", (_req, res) => {
    const churchesCount = db.prepare("SELECT COUNT(*) AS c FROM churches").get().c;
    const eventsCount = db.prepare("SELECT COUNT(*) AS c FROM events").get().c;
    const prayersCount = db.prepare("SELECT COUNT(*) AS c FROM prayers").get().c;
    res.json({
      ok: true,
      service: "upper-room-dfw-api",
      brand: "The Upper Room DFW",
      website: "https://upperroomdfw.com",
      version: "1.0.0",
      churchesCount,
      eventsCount,
      prayersCount,
      timestamp: new Date().toISOString()
    });
  });

  app.get("/api/meta", (_req, res) => {
    const areas = db.prepare("SELECT area, COUNT(*) AS count FROM churches GROUP BY area ORDER BY count DESC").all();
    const categories = db.prepare("SELECT category, COUNT(*) AS count FROM churches GROUP BY category ORDER BY count DESC").all();
    const denominations = db.prepare("SELECT denomination, COUNT(*) AS count FROM churches GROUP BY denomination ORDER BY count DESC").all();
    const churchesCount = db.prepare("SELECT COUNT(*) AS c FROM churches").get().c;
    const eventsCount = db.prepare("SELECT COUNT(*) AS c FROM events").get().c;
    const prayersCount = db.prepare("SELECT COUNT(*) AS c FROM prayers").get().c;

    res.json({
      brand: {
        name: "The Upper Room DFW",
        tagline: "Find Your Spiritual Home in Dallas-Fort Worth",
        website: "https://upperroomdfw.com",
        phone: "(682) 358-3942",
        email: "michaelk@tsbrenterprises.com",
        address: "Dallas, TX 76040",
        hours: "Mon-Fri 9am-6pm",
        logoUrl: "/images/logo-upper-room-dfw.png",
        colors: {
          primary: "#0369a1",
          skyDeep: "#0c4a6e",
          skyMedium: "#0284c7",
          skyBaby: "#38bdf8",
          skyLight: "#e0f2fe"
        }
      },
      stats: {
        churchesCount,
        areasCount: areas.length,
        eventsCount,
        prayersCount,
        familiesConnected: 12840,
        averageRating: 4.8
      },
      areas,
      categories,
      denominations
    });
  });

  app.post("/api/auth/register", (req, res) => {
    const { name, email, password, homeArea } = req.body || {};
    if (!name || !email || !password || String(password).length < 6) {
      return res.status(400).json({ error: "Name, valid email, and password (6+ chars) are required" });
    }
    const cleanEmail = String(email).trim().toLowerCase();
    const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(cleanEmail);
    if (existing) {
      return res.status(409).json({ error: "An account with this email already exists" });
    }
    const hash = bcrypt.hashSync(String(password), 10);
    const info = db
      .prepare("INSERT INTO users (name, email, password_hash, role, home_area) VALUES (?, ?, ?, 'member', ?)")
      .run(String(name).trim(), cleanEmail, hash, String(homeArea || "Dallas").trim());
    const user = db.prepare("SELECT id, name, email, role, home_area, created_at FROM users WHERE id = ?").get(info.lastInsertRowid);
    return res.status(201).json({ token: signToken(user), user });
  });

  app.post("/api/auth/login", (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required" });
    }
    const cleanEmail = String(email).trim().toLowerCase();
    const userRow = db.prepare("SELECT * FROM users WHERE email = ?").get(cleanEmail);
    if (!userRow || !bcrypt.compareSync(String(password), userRow.password_hash)) {
      return res.status(401).json({ error: "Invalid email or password" });
    }
    const user = {
      id: userRow.id,
      name: userRow.name,
      email: userRow.email,
      role: userRow.role,
      home_area: userRow.home_area,
      created_at: userRow.created_at
    };
    return res.json({ token: signToken(user), user });
  });

  app.get("/api/auth/me", requireAuth, (req, res) => {
    const user = db.prepare("SELECT id, name, email, role, home_area, created_at FROM users WHERE id = ?").get(req.user.id);
    if (!user) return res.status(404).json({ error: "User not found" });
    const favoritesCount = db.prepare("SELECT COUNT(*) AS c FROM favorites WHERE user_id = ?").get(req.user.id).c;
    const visitsCount = db.prepare("SELECT COUNT(*) AS c FROM visit_plans WHERE user_id = ?").get(req.user.id).c;
    return res.json({ user, favoritesCount, visitsCount });
  });

  app.get("/api/churches", (req, res) => {
    const { q, area, category, denomination, tag, size, featured } = req.query;
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 150);
    const offset = Math.max(Number(req.query.offset) || 0, 0);

    const clauses = [];
    const params = [];
    if (q) {
      const like = `%${String(q).trim()}%`;
      clauses.push("(lower(name) LIKE lower(?) OR lower(area) LIKE lower(?) OR lower(description) LIKE lower(?) OR lower(denomination) LIKE lower(?) OR lower(tags_json) LIKE lower(?))");
      params.push(like, like, like, like, like);
    }
    if (area && area !== "All") {
      clauses.push("lower(area) = lower(?)");
      params.push(String(area).trim());
    }
    if (category && category !== "All") {
      clauses.push("lower(category) = lower(?)");
      params.push(String(category).trim());
    }
    if (denomination && denomination !== "All") {
      clauses.push("lower(denomination) LIKE lower(?)");
      params.push(`%${String(denomination).trim()}%`);
    }
    if (tag) {
      clauses.push("lower(tags_json) LIKE lower(?)");
      params.push(`%${String(tag).trim()}%`);
    }
    if (size) {
      clauses.push("lower(size) = lower(?)");
      params.push(String(size).trim());
    }
    if (featured === "1" || featured === "true") {
      clauses.push("featured = 1");
    }

    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const total = db.prepare(`SELECT COUNT(*) AS c FROM churches ${where}`).get(...params).c;
    const rows = db.prepare(`SELECT * FROM churches ${where} ORDER BY featured DESC, rating DESC, name ASC LIMIT ? OFFSET ?`).all(...params, limit, offset);
    res.json({ total, limit, offset, churches: rows.map(formatChurch) });
  });

  app.get("/api/churches/:idOrSlug", (req, res) => {
    const key = req.params.idOrSlug;
    const row = /^\d+$/.test(key)
      ? db.prepare("SELECT * FROM churches WHERE id = ?").get(Number(key))
      : db.prepare("SELECT * FROM churches WHERE slug = ?").get(key);
    if (!row) return res.status(404).json({ error: "Church or ministry not found" });
    return res.json({ church: formatChurch(row) });
  });

  app.post("/api/churches", requireAuth, requireAdmin, (req, res) => {
    const { name, area, category, address, phone, email, website, times, description, denomination, size, tags } = req.body || {};
    if (!name || !area) {
      return res.status(400).json({ error: "Name and area are required" });
    }
    const slug = String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" + Date.now().toString(36);
    const info = db.prepare(`
      INSERT INTO churches (slug, name, area, category, address, phone, email, website, times, description, full_description, denomination, size, tags_json, image, featured, verified, rating)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'images/logo-upper-room-dfw.png', 0, 1, 4.9)
    `).run(
      slug,
      String(name).trim(),
      String(area).trim(),
      String(category || "Church").trim(),
      String(address || ""),
      String(phone || ""),
      String(email || ""),
      String(website || ""),
      String(times || "Sundays 10:00am"),
      String(description || ""),
      String(description || ""),
      String(denomination || "Non-denominational"),
      String(size || "Medium"),
      JSON.stringify(Array.isArray(tags) ? tags : [])
    );
    const created = db.prepare("SELECT * FROM churches WHERE id = ?").get(info.lastInsertRowid);
    return res.status(201).json({ church: formatChurch(created) });
  });

  app.get("/api/events", optionalAuth, (req, res) => {
    const { area, category } = req.query;
    const clauses = [];
    const params = [];
    if (area && area !== "All") { clauses.push("lower(area) = lower(?)"); params.push(String(area).trim()); }
    if (category && category !== "All") { clauses.push("lower(category) = lower(?)"); params.push(String(category).trim()); }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const rows = db.prepare(`SELECT * FROM events ${where} ORDER BY event_date ASC`).all(...params);
    let userRsvps = new Set();
    if (req.user) {
      const rRows = db.prepare("SELECT event_id FROM event_rsvps WHERE user_id = ?").all(req.user.id);
      userRsvps = new Set(rRows.map((r) => r.event_id));
    }
    res.json({
      events: rows.map((e) => ({ ...e, rsvped: userRsvps.has(e.id) }))
    });
  });

  app.post("/api/events/:id/rsvp", requireAuth, (req, res) => {
    const eventId = Number(req.params.id);
    const ev = db.prepare("SELECT * FROM events WHERE id = ?").get(eventId);
    if (!ev) return res.status(404).json({ error: "Event not found" });
    const existing = db.prepare("SELECT 1 FROM event_rsvps WHERE user_id = ? AND event_id = ?").get(req.user.id, eventId);
    if (existing) {
      db.prepare("DELETE FROM event_rsvps WHERE user_id = ? AND event_id = ?").run(req.user.id, eventId);
      db.prepare("UPDATE events SET rsvp_count = MAX(0, rsvp_count - 1) WHERE id = ?").run(eventId);
    } else {
      db.prepare("INSERT INTO event_rsvps (user_id, event_id) VALUES (?, ?)").run(req.user.id, eventId);
      db.prepare("UPDATE events SET rsvp_count = rsvp_count + 1 WHERE id = ?").run(eventId);
    }
    const updated = db.prepare("SELECT * FROM events WHERE id = ?").get(eventId);
    return res.json({ event: { ...updated, rsvped: !existing } });
  });

  app.get("/api/prayers", (req, res) => {
    const { area, category } = req.query;
    const clauses = [];
    const params = [];
    if (area && area !== "All") { clauses.push("lower(area) = lower(?)"); params.push(String(area).trim()); }
    if (category && category !== "All") { clauses.push("lower(category) = lower(?)"); params.push(String(category).trim()); }
    const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
    const prayers = db.prepare(`SELECT * FROM prayers ${where} ORDER BY id DESC LIMIT 50`).all(...params);
    res.json({ prayers });
  });

  app.post("/api/prayers", optionalAuth, (req, res) => {
    const { authorName, area, category, requestText, isAnonymous } = req.body || {};
    if (!requestText || String(requestText).trim().length < 5) {
      return res.status(400).json({ error: "Please share a prayer request (at least 5 characters)" });
    }
    const anon = Boolean(isAnonymous);
    const author = anon ? "Anonymous" : String(authorName || req.user?.name || "DFW Believer").trim();
    const info = db
      .prepare("INSERT INTO prayers (user_id, author_name, area, category, request_text, pray_count, is_anonymous) VALUES (?, ?, ?, ?, ?, 1, ?)")
      .run(
        req.user?.id || null,
        author,
        String(area || "DFW").trim(),
        String(category || "Family").trim(),
        String(requestText).trim(),
        anon ? 1 : 0
      );
    const prayer = db.prepare("SELECT * FROM prayers WHERE id = ?").get(info.lastInsertRowid);
    return res.status(201).json({ prayer });
  });

  app.post("/api/prayers/:id/pray", (req, res) => {
    const prayerId = Number(req.params.id);
    const existing = db.prepare("SELECT * FROM prayers WHERE id = ?").get(prayerId);
    if (!existing) return res.status(404).json({ error: "Prayer request not found" });
    db.prepare("UPDATE prayers SET pray_count = pray_count + 1 WHERE id = ?").run(prayerId);
    const prayer = db.prepare("SELECT * FROM prayers WHERE id = ?").get(prayerId);
    return res.json({ prayer });
  });

  app.get("/api/resources", (_req, res) => {
    const resources = db.prepare("SELECT * FROM resources ORDER BY id ASC").all();
    res.json({ resources });
  });

  app.get("/api/favorites", requireAuth, (req, res) => {
    const rows = db.prepare(`
      SELECT c.* FROM churches c
      INNER JOIN favorites f ON f.church_id = c.id
      WHERE f.user_id = ?
      ORDER BY f.created_at DESC
    `).all(req.user.id);
    res.json({ favorites: rows.map(formatChurch) });
  });

  app.post("/api/favorites/:churchId", requireAuth, (req, res) => {
    const churchId = Number(req.params.churchId);
    const exists = db.prepare("SELECT id FROM churches WHERE id = ?").get(churchId);
    if (!exists) return res.status(404).json({ error: "Church not found" });
    db.prepare("INSERT OR IGNORE INTO favorites (user_id, church_id) VALUES (?, ?)").run(req.user.id, churchId);
    return res.status(201).json({ saved: true, churchId });
  });

  app.delete("/api/favorites/:churchId", requireAuth, (req, res) => {
    const churchId = Number(req.params.churchId);
    db.prepare("DELETE FROM favorites WHERE user_id = ? AND church_id = ?").run(req.user.id, churchId);
    return res.json({ saved: false, churchId });
  });

  app.get("/api/visits", requireAuth, (req, res) => {
    const visits = db.prepare(`
      SELECT v.*, c.name AS church_name, c.area AS church_area, c.times AS church_times, c.address AS church_address
      FROM visit_plans v
      INNER JOIN churches c ON c.id = v.church_id
      WHERE v.user_id = ?
      ORDER BY v.visit_date ASC
    `).all(req.user.id);
    res.json({ visits });
  });

  app.post("/api/visits", requireAuth, (req, res) => {
    const { churchId, visitDate, guests, notes } = req.body || {};
    const cid = Number(churchId);
    const church = db.prepare("SELECT id, name FROM churches WHERE id = ?").get(cid);
    if (!church || !visitDate) {
      return res.status(400).json({ error: "Valid churchId and visitDate are required" });
    }
    const info = db
      .prepare("INSERT INTO visit_plans (user_id, church_id, visit_date, guests, notes) VALUES (?, ?, ?, ?, ?)")
      .run(req.user.id, cid, String(visitDate).trim(), Math.max(1, Number(guests) || 1), String(notes || "").trim());
    const visit = db.prepare("SELECT * FROM visit_plans WHERE id = ?").get(info.lastInsertRowid);
    return res.status(201).json({ visit });
  });

  app.post("/api/voice/command", optionalAuth, (req, res) => {
    const { transcript, command } = req.body || {};
    const result = processVoiceCommand(db, transcript || command || "", req.user || null);
    res.json(result);
  });

  app.db = db;
  return app;
}
