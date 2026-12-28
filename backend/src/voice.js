const AREAS = [
  "Dallas", "Fort Worth", "Arlington", "Plano", "Frisco", "Irving",
  "Mesquite", "Richardson", "Garland", "Carrollton", "Euless",
  "McKinney", "Denton", "Lewisville", "Grand Prairie"
];

const DENOMS = [
  "Non-denominational", "Pentecostal", "Catholic", "Baptist", "Southern Baptist",
  "Methodist", "Presbyterian", "Lutheran", "Assembly of God", "Church of Christ",
  "Episcopal", "Anglican", "Calvary Chapel", "Interdenominational"
];

const CATEGORIES = ["Church", "Ministry", "Outreach", "Youth", "Event"];

const TAGS = [
  "Bilingual", "Contemporary", "Family", "Prayer", "Worship", "Community",
  "Traditional", "Historic", "Outreach", "Missions", "Youth", "Small Groups",
  "Multi-ethnic", "Recovery"
];

export function formatChurch(row) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    area: row.area,
    category: row.category,
    address: row.address,
    lat: row.lat,
    lng: row.lng,
    phone: row.phone,
    email: row.email,
    website: row.website,
    times: row.times,
    description: row.description,
    fullDescription: row.full_description,
    denomination: row.denomination,
    size: row.size,
    tags: JSON.parse(row.tags_json || "[]"),
    image: row.image,
    featured: Boolean(row.featured),
    verified: Boolean(row.verified),
    rating: row.rating
  };
}

export function processVoiceCommand(db, transcriptRaw, user = null) {
  const transcript = String(transcriptRaw || "").trim();
  const lower = transcript.toLowerCase();

  if (!transcript) {
    return {
      intent: "help",
      spokenResponse: "Try saying: Find bilingual churches in Irving, Show upcoming worship events, or Pray for my family.",
      action: { type: "none" },
      results: []
    };
  }

  if (/^(pray for|add prayer|submit prayer|prayer request)/i.test(transcript) || lower.includes("prayer request for")) {
    const cleaned = transcript
      .replace(/^(please\s+)?(add a?\s+|submit a?\s+)?(prayer request\s*(for|:)?|pray for)\s*/i, "")
      .trim() || transcript;
    const areaMatch = AREAS.find((a) => lower.includes(a.toLowerCase())) || "DFW";
    const author = user?.name || "DFW Believer";
    const info = db
      .prepare("INSERT INTO prayers (user_id, author_name, area, category, request_text, pray_count, is_anonymous) VALUES (?, ?, ?, ?, ?, 1, 0)")
      .run(user?.id || null, author, areaMatch, "Community", cleaned);
    const created = db.prepare("SELECT * FROM prayers WHERE id = ?").get(info.lastInsertRowid);
    return {
      intent: "create_prayer",
      spokenResponse: `Your prayer request has been posted to the Upper Room DFW Prayer Wall for ${areaMatch}.`,
      action: { type: "navigate", tab: "events_prayer" },
      prayer: created,
      results: []
    };
  }

  if (/(open|show|go to)\s+(my\s+)?(saved|favorites)/i.test(lower)) {
    return {
      intent: "navigate",
      spokenResponse: "Opening your saved churches and ministries.",
      action: { type: "navigate", tab: "saved" },
      results: []
    };
  }
  if (/(open|show|go to)\s+(the\s+)?prayer\s*wall/i.test(lower)) {
    const prayers = db.prepare("SELECT * FROM prayers ORDER BY id DESC LIMIT 10").all();
    return {
      intent: "list_prayers",
      spokenResponse: `Showing ${prayers.length} active prayer requests on the Upper Room DFW Prayer Wall.`,
      action: { type: "navigate", tab: "events_prayer" },
      results: prayers
    };
  }

  if (/(event|worship night|gathering|outreach|conference|upcoming)/i.test(lower) && !lower.includes("churches")) {
    const areaMatch = AREAS.find((a) => lower.includes(a.toLowerCase()));
    const rows = areaMatch
      ? db.prepare("SELECT * FROM events WHERE lower(area) = lower(?) ORDER BY event_date ASC").all(areaMatch)
      : db.prepare("SELECT * FROM events ORDER BY event_date ASC LIMIT 10").all();
    return {
      intent: "search_events",
      spokenResponse: areaMatch
        ? `Found ${rows.length} upcoming Upper Room DFW event${rows.length === 1 ? "" : "s"} in ${areaMatch}.`
        : `Here are ${rows.length} upcoming worship nights and gatherings across Dallas-Fort Worth.`,
      action: { type: "navigate", tab: "events_prayer", filters: { area: areaMatch || "" } },
      results: rows
    };
  }

  if (/^(save|bookmark|favorite)\s+/i.test(lower)) {
    const nameQuery = transcript.replace(/^(save|bookmark|favorite)\s+/i, "").trim();
    const match = db.prepare("SELECT * FROM churches WHERE lower(name) LIKE lower(?) LIMIT 1").get(`%${nameQuery}%`);
    if (match) {
      if (user?.id) {
        db.prepare("INSERT OR IGNORE INTO favorites (user_id, church_id) VALUES (?, ?)").run(user.id, match.id);
      }
      return {
        intent: "save_favorite",
        spokenResponse: user?.id
          ? `Saved ${match.name} in ${match.area} to your favorites.`
          : `Found ${match.name} in ${match.area}. Sign in to sync it to your saved favorites.`,
        action: { type: "open_church", churchId: match.id },
        results: [formatChurch(match)]
      };
    }
  }

  const area = AREAS.find((a) => lower.includes(a.toLowerCase())) || "";
  const denom = DENOMS.find((d) => lower.includes(d.toLowerCase())) || "";
  const category = CATEGORIES.find((c) => lower.includes(c.toLowerCase()) && c !== "Church") || "";
  const tag = TAGS.find((t) => lower.includes(t.toLowerCase())) || "";

  const clauses = [];
  const params = [];
  if (area) { clauses.push("lower(area) = lower(?)"); params.push(area); }
  if (denom) { clauses.push("lower(denomination) LIKE lower(?)"); params.push(`%${denom}%`); }
  if (category) { clauses.push("lower(category) = lower(?)"); params.push(category); }
  if (tag) { clauses.push("lower(tags_json) LIKE lower(?)"); params.push(`%${tag}%`); }

  if (clauses.length === 0) {
    const kw = transcript
      .replace(/\b(find|search|show|me|churches|church|in|near|dfw|dallas|fort worth|please|the|a|an)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (kw) {
      clauses.push("(lower(name) LIKE lower(?) OR lower(description) LIKE lower(?) OR lower(tags_json) LIKE lower(?) OR lower(area) LIKE lower(?))");
      params.push(`%${kw}%`, `%${kw}%`, `%${kw}%`, `%${kw}%`);
    }
  }

  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = db.prepare(`SELECT * FROM churches ${where} ORDER BY featured DESC, rating DESC LIMIT 12`).all(...params);
  const churches = rows.map(formatChurch);

  const filterSummary = [tag, denom, category || "churches", area ? `in ${area}` : "across DFW"].filter(Boolean).join(" ");
  return {
    intent: "search_churches",
    spokenResponse: churches.length
      ? `Found ${churches.length} verified ${filterSummary}. Top match: ${churches[0].name} in ${churches[0].area}.`
      : `I didn't find an exact match for ${filterSummary}. Try broadening your city or denomination filter.`,
    action: {
      type: "filter_directory",
      tab: "directory",
      filters: { area, denomination: denom, category, tag }
    },
    results: churches
  };
}
