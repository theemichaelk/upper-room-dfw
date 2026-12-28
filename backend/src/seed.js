import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";

const DEFAULT_EVENTS = [
  {
    title: "DFW United Worship & Prayer Night",
    church_name: "The Grove Community Church",
    area: "Arlington",
    category: "Worship Night",
    event_date: "2027-01-10",
    event_time: "7:00 PM - 9:30 PM",
    address: "1425 S Collins St, Arlington, TX 76010",
    description: "An evening of multi-generational worship, intercession for North Texas families, and fellowship across DFW congregations.",
    rsvp_count: 142
  },
  {
    title: "South Dallas Community Food & Coat Outreach",
    church_name: "The Sanctuary Worship Center",
    area: "Dallas",
    category: "Outreach",
    event_date: "2027-01-16",
    event_time: "9:00 AM - 1:00 PM",
    address: "3100 S Lancaster Rd, Dallas, TX 75216",
    description: "Serve local families with hot meals, winter coats, groceries, and prayer stations in the heart of South Dallas.",
    rsvp_count: 89
  },
  {
    title: "North Texas Youth Revival & Encounter",
    church_name: "Plano Fellowship Church",
    area: "Plano",
    category: "Youth",
    event_date: "2027-01-22",
    event_time: "6:30 PM - 9:00 PM",
    address: "4200 Legacy Dr, Plano, TX 75024",
    description: "Middle and high school students from Plano, Frisco, and McKinney gather for live worship, small groups, and mentorship.",
    rsvp_count: 118
  },
  {
    title: "Noche de Adoracion Bilingue (Bilingual Worship)",
    church_name: "Iglesia Vida Nueva Irving",
    area: "Irving",
    category: "Bilingual",
    event_date: "2027-01-29",
    event_time: "7:30 PM - 9:30 PM",
    address: "1910 N Story Rd, Irving, TX 75061",
    description: "Bilingual English & Spanish worship evening welcoming families from Irving, Grand Prairie, and Dallas.",
    rsvp_count: 96
  },
  {
    title: "Fort Worth Pastors & Ministry Leaders Breakfast",
    church_name: "Upper Room DFW Network",
    area: "Fort Worth",
    category: "Leadership",
    event_date: "2027-02-05",
    event_time: "8:00 AM - 10:00 AM",
    address: "500 Main St, Fort Worth, TX 76102",
    description: "Connecting church planters, pastors, and outreach directors across Tarrant County for collaboration and prayer.",
    rsvp_count: 64
  },
  {
    title: "Frisco Family Marriage & Parenting Workshop",
    church_name: "Frisco Grace Community",
    area: "Frisco",
    category: "Family",
    event_date: "2027-02-12",
    event_time: "6:00 PM - 8:30 PM",
    address: "8800 Preston Rd, Frisco, TX 75034",
    description: "Practical biblical encouragement for couples and parents raising faith-filled families in North Texas.",
    rsvp_count: 77
  }
];

const DEFAULT_PRAYERS = [
  {
    author_name: "Maria R.",
    area: "Arlington",
    category: "Family",
    request_text: "Praying for peace and strength as our family settles into Arlington and connects with a youth-focused church home.",
    pray_count: 34,
    is_anonymous: 0
  },
  {
    author_name: "Pastor Carlos M.",
    area: "Frisco",
    category: "Ministry",
    request_text: "Asking DFW believers to stand in agreement for our spring community outreach and new families visiting this Sunday.",
    pray_count: 51,
    is_anonymous: 0
  },
  {
    author_name: "Anonymous",
    area: "Dallas",
    category: "Healing",
    request_text: "Please pray for complete healing for my mother's upcoming surgery at Baylor Dallas and wisdom for her doctors.",
    pray_count: 68,
    is_anonymous: 1
  },
  {
    author_name: "James T.",
    area: "Fort Worth",
    category: "Guidance",
    request_text: "Seeking God's direction for a new career opportunity and grateful for the fellowship of believers across DFW.",
    pray_count: 23,
    is_anonymous: 0
  },
  {
    author_name: "Aisha P.",
    area: "Plano",
    category: "Gratitude",
    request_text: "Praising God for leading our family of four to a warm bilingual congregation where our kids love Sunday morning!",
    pray_count: 42,
    is_anonymous: 0
  }
];

const DEFAULT_RESOURCES = [
  {
    title: "Finding Your Spiritual Home in Dallas-Fort Worth",
    speaker: "Upper Room DFW Editorial",
    category: "Visitor Guide",
    duration: "6 min read",
    summary: "A practical checklist for North Texas families exploring churches—from kids ministries and small groups to doctrinal clarity.",
    scripture: "Hebrews 10:24-25",
    url: "https://upperroomdfw.com/blog/best-church-directory-in-texas-dfw.html"
  },
  {
    title: "Walking in Unity: Prayer Across the Metroplex",
    speaker: "Upper Room DFW Pastors Council",
    category: "Devotional",
    duration: "12 min listen",
    summary: "How congregations in Dallas, Fort Worth, Arlington, Plano, and Frisco are partnering to serve neighborhoods together.",
    scripture: "Acts 2:42-47",
    url: "https://upperroomdfw.com/blog.html"
  },
  {
    title: "Guide to Bilingual & Multicultural Churches in DFW",
    speaker: "Upper Room DFW Editorial",
    category: "Community Guide",
    duration: "5 min read",
    summary: "Discover thriving English-Spanish, Korean, and multi-ethnic worship communities welcoming newcomers every Sunday.",
    scripture: "Revelation 7:9",
    url: "https://upperroomdfw.com/blog/bilingual-churches-dallas-fort-worth.html"
  },
  {
    title: "Best Youth & Family Ministries in North Texas",
    speaker: "Upper Room DFW Family Desk",
    category: "Family & Youth",
    duration: "7 min read",
    summary: "What to look for in safe, engaging kids programs, student small groups, and summer camps across the metroplex.",
    scripture: "Proverbs 22:6",
    url: "https://upperroomdfw.com/blog/best-churches-in-plano-for-families.html"
  }
];

export function seedDatabase(db, options = {}) {
  const churchesJsonPath = options.churchesJsonPath || path.resolve(process.cwd(), "..", "data", "churches.json");

  const churchCount = db.prepare("SELECT COUNT(*) AS c FROM churches").get().c;
  if (churchCount === 0 && fs.existsSync(churchesJsonPath)) {
    const raw = JSON.parse(fs.readFileSync(churchesJsonPath, "utf8"));
    const list = Array.isArray(raw) ? raw : [];
    const insert = db.prepare(`
      INSERT OR IGNORE INTO churches
      (slug, name, area, category, address, lat, lng, phone, email, website, times, description, full_description, denomination, size, tags_json, image, featured, verified, rating)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    list.forEach((c, idx) => {
      const rating = Number((4.7 + ((idx % 4) * 0.08)).toFixed(1));
      insert.run(
        c.slug || `listing-${c.id || idx + 1}`,
        c.name || "DFW Faith Community",
        c.area || "Dallas",
        c.category || "Church",
        c.address || "",
        typeof c.lat === "number" ? c.lat : null,
        typeof c.lng === "number" ? c.lng : null,
        c.phone || "",
        c.email || "",
        c.website || "",
        c.times || "Sundays 9:00am & 11:00am",
        c.description || "",
        c.fullDescription || c.description || "",
        c.denomination || "Non-denominational",
        c.size || "Medium",
        JSON.stringify(Array.isArray(c.tags) ? c.tags : []),
        c.image || "images/logo-upper-room-dfw.png",
        idx < 6 ? 1 : 0,
        Math.min(5.0, rating)
      );
    });
  }

  const eventCount = db.prepare("SELECT COUNT(*) AS c FROM events").get().c;
  if (eventCount === 0) {
    const ins = db.prepare(`
      INSERT INTO events (title, church_name, area, category, event_date, event_time, address, description, rsvp_count)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const e of DEFAULT_EVENTS) {
      ins.run(e.title, e.church_name, e.area, e.category, e.event_date, e.event_time, e.address, e.description, e.rsvp_count);
    }
  }

  const prayerCount = db.prepare("SELECT COUNT(*) AS c FROM prayers").get().c;
  if (prayerCount === 0) {
    const ins = db.prepare(`
      INSERT INTO prayers (author_name, area, category, request_text, pray_count, is_anonymous)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const p of DEFAULT_PRAYERS) {
      ins.run(p.author_name, p.area, p.category, p.request_text, p.pray_count, p.is_anonymous);
    }
  }

  const resourceCount = db.prepare("SELECT COUNT(*) AS c FROM resources").get().c;
  if (resourceCount === 0) {
    const ins = db.prepare(`
      INSERT INTO resources (title, speaker, category, duration, summary, scripture, url)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const r of DEFAULT_RESOURCES) {
      ins.run(r.title, r.speaker, r.category, r.duration, r.summary, r.scripture, r.url);
    }
  }

  const userCount = db.prepare("SELECT COUNT(*) AS c FROM users").get().c;
  if (userCount === 0) {
    const memberHash = bcrypt.hashSync("UpperRoomDFW2026!", 10);
    const adminHash = bcrypt.hashSync("AdminUpperRoom2026!", 10);
    db.prepare("INSERT INTO users (name, email, password_hash, role, home_area) VALUES (?, ?, ?, ?, ?)").run(
      "DFW Member",
      "member@upperroomdfw.com",
      memberHash,
      "member",
      "Arlington"
    );
    db.prepare("INSERT INTO users (name, email, password_hash, role, home_area) VALUES (?, ?, ?, ?, ?)").run(
      "Upper Room Admin",
      "admin@upperroomdfw.com",
      adminHash,
      "admin",
      "Dallas"
    );
  }
}
