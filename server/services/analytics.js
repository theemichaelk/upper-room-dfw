const { getEntitlements } = require('./entitlements');

function buildAdminAnalytics(db) {
  const clients = db.prepare('SELECT COUNT(*) AS c FROM clients').get().c;
  const users = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  const listings = db.prepare("SELECT COUNT(*) AS c FROM listings WHERE status = 'live'").get().c;
  const leads = db.prepare('SELECT COUNT(*) AS c FROM leads').get().c;
  const tickets = db.prepare("SELECT COUNT(*) AS c FROM support_tickets WHERE status = 'open'").get().c;
  const subscribers = db.prepare('SELECT COUNT(*) AS c FROM subscribers').get().c;
  const paid = db.prepare('SELECT COUNT(*) AS c FROM clients WHERE is_paid = 1').get().c;
  const pending = db.prepare("SELECT COUNT(*) AS c FROM clients WHERE status = 'pending'").get().c;
  const revenue = db.prepare('SELECT COALESCE(SUM(amount), 0) AS t FROM orders').get().t;
  const orders = db.prepare('SELECT COUNT(*) AS c FROM orders').get().c;

  const listingsByArea = db.prepare(`
    SELECT area, COUNT(*) AS count FROM listings WHERE status = 'live' AND area IS NOT NULL
    GROUP BY area ORDER BY count DESC LIMIT 10
  `).all();

  const leadsByStatus = db.prepare(`
    SELECT status, COUNT(*) AS count FROM leads GROUP BY status
  `).all();

  const registrationsByMonth = db.prepare(`
    SELECT substr(registered_at, 1, 7) AS month, COUNT(*) AS count
    FROM clients WHERE registered_at IS NOT NULL
    GROUP BY month ORDER BY month DESC LIMIT 6
  `).all().reverse();

  const recentLeads = db.prepare('SELECT * FROM leads ORDER BY created_at DESC LIMIT 8').all();
  const recentTickets = db.prepare('SELECT * FROM support_tickets ORDER BY created_at DESC LIMIT 8').all();
  const recentOrders = db.prepare('SELECT * FROM orders ORDER BY created_at DESC LIMIT 8').all();

  const integrationLog = db.prepare('SELECT * FROM integration_log ORDER BY at DESC LIMIT 12').all();

  return {
    ok: true,
    generatedAt: new Date().toISOString(),
    kpis: {
      clients, users, listings, leads, tickets, subscribers,
      paid, pending, revenue, orders,
      conversionRate: clients ? Math.round((paid / clients) * 100) : 0,
    },
    charts: {
      listingsByArea,
      leadsByStatus,
      registrationsByMonth,
    },
    recent: { leads: recentLeads, tickets: recentTickets, orders: recentOrders },
    integrationLog,
  };
}

function buildMemberAnalytics(db, email) {
  const client = db.prepare('SELECT * FROM clients WHERE email = ?').get(email);
  const listing = client?.listing_id
    ? db.prepare('SELECT * FROM listings WHERE id = ?').get(client.listing_id)
    : db.prepare('SELECT * FROM listings WHERE email = ?').get(email);

  const entitlements = getEntitlements(client);
  const isAdvanced = !!entitlements.features.advancedAnalytics;

  const churchEmail = listing?.email || email;
  const leads = db.prepare('SELECT * FROM leads WHERE church_email = ? ORDER BY created_at DESC').all(churchEmail);
  const newLeads = leads.filter((l) => l.status === 'new').length;
  const contacted = leads.filter((l) => l.status === 'contacted').length;

  const weekly = {};
  leads.forEach((l) => {
    const wk = (l.created_at || '').slice(0, 10);
    if (wk) weekly[wk] = (weekly[wk] || 0) + 1;
  });
  const leadsByDay = Object.entries(weekly).sort((a, b) => a[0].localeCompare(b[0])).slice(-14)
    .map(([day, count]) => ({ day, count }));

  const basePayload = {
    ok: true,
    tier: entitlements.tier,
    analyticsLevel: isAdvanced ? 'advanced' : (entitlements.features.basicAnalytics ? 'basic' : 'locked'),
    advancedLocked: !isAdvanced,
    entitlements,
    listing: listing ? {
      id: listing.id,
      name: listing.name,
      slug: listing.slug,
      area: listing.area,
      status: listing.status,
      featured: !!listing.featured,
      level: listing.level,
    } : null,
    kpis: {
      totalLeads: leads.length,
      newLeads,
      contacted,
      responseRate: leads.length ? Math.round((contacted / leads.length) * 100) : 0,
      listingStatus: listing?.status || 'none',
      package: client?.package || 'Free',
      isPaid: !!client?.is_paid,
      tier: entitlements.tier,
    },
    charts: { leadsByDay },
    leads: leads.slice(0, 20),
  };

  if (!isAdvanced) {
    basePayload.upgradePrompt = {
      requiredPlan: 'premium',
      priceMonthly: 79,
      message: 'Upgrade to Premium ($79/mo) to unlock Advanced Analytics & Visitor Insights (area benchmarks, SEO score, conversion funnel, and visitor demand trends).',
      upgradeUrl: '/pricing.html',
    };
    return basePayload;
  }

  // Premium Advanced Analytics & Visitor Insights
  const area = listing?.area || client?.area || 'Dallas';
  const areaChurches = db.prepare("SELECT id, featured FROM listings WHERE status IN ('live','approved') AND area = ? ORDER BY featured DESC, name").all(area);
  const areaIndex = listing ? areaChurches.findIndex((c) => c.id === listing.id) : -1;
  const areaRank = areaIndex >= 0 ? areaIndex + 1 : areaChurches.length + 1;

  const areaDemandRow = db.prepare(`
    SELECT COUNT(*) AS c FROM leads l
    LEFT JOIN listings li ON li.id = l.listing_id OR li.email = l.church_email
    WHERE li.area = ?
  `).get(area);
  const areaDemandLeads = areaDemandRow?.c || 0;

  let reviews = [];
  if (listing?.id) {
    reviews = db.prepare("SELECT stars FROM reviews WHERE listing_id = ? AND status = 'published'").all(listing.id);
  }
  const reviewCount = reviews.length;
  const reviewAverage = reviewCount
    ? Number((reviews.reduce((s, r) => s + Number(r.stars || 5), 0) / reviewCount).toFixed(1))
    : 4.8;

  let extra = {};
  try { extra = client?.data_json ? JSON.parse(client.data_json) || {} : {}; } catch { extra = {}; }
  let tags = [];
  try { tags = listing?.tags_json ? JSON.parse(listing.tags_json) || [] : []; } catch { tags = []; }
  const keywords = Array.isArray(extra.keywords) && extra.keywords.length ? extra.keywords : tags;

  const seoChecks = [
    { label: 'Description (80+ chars)', ok: String(listing?.description || client?.description || '').length >= 80, pts: 25 },
    { label: 'Service Times Listed', ok: !!(listing?.times || client?.times), pts: 20 },
    { label: 'Website URL Configured', ok: !!(listing?.website || client?.website), pts: 15 },
    { label: 'Phone Number Listed', ok: !!(listing?.phone || client?.phone), pts: 15 },
    { label: 'Search Keywords / Tags', ok: keywords.length >= 2, pts: 15 },
    { label: 'Custom Landing & SEO Boost', ok: !!(extra.customLanding?.headline || extra.customLanding?.seoTitle), pts: 10 },
  ];
  const seoScore = seoChecks.reduce((sum, c) => sum + (c.ok ? c.pts : 0), 0);

  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const byDow = new Array(7).fill(0);
  leads.forEach((l) => {
    const dt = l.created_at ? new Date(l.created_at) : null;
    if (dt && !Number.isNaN(dt.getTime())) byDow[dt.getDay()]++;
  });
  const peakDays = dayNames.map((day, idx) => ({ day, inquiries: byDow[idx] }));

  const eventCount = client?.id
    ? db.prepare("SELECT COUNT(*) AS c FROM church_events WHERE client_id = ? AND status = 'live'").get(client.id).c
    : 0;
  const locationCount = client?.id
    ? db.prepare('SELECT COUNT(*) AS c FROM church_locations WHERE client_id = ?').get(client.id).c
    : 0;

  const estimatedMonthlyViews = Math.max(45, (listing?.featured ? 180 : 65) + leads.length * 14 + eventCount * 22 + locationCount * 35);
  const inquiryRate = estimatedMonthlyViews ? Number(((leads.length / estimatedMonthlyViews) * 100).toFixed(1)) : 0;

  basePayload.advancedInsights = {
    area,
    areaRank,
    areaTotalChurches: Math.max(areaChurches.length, 1),
    areaDemandLeads,
    featuredPlacement: !!listing?.featured,
    homepageRotation: !!listing?.sticky || !!listing?.featured,
    estimatedMonthlyViews,
    inquiryRate,
    reviewCount,
    reviewAverage,
    eventCount,
    locationCount: Math.max(locationCount, 1),
    seoScore,
    seoChecks,
    topKeywords: keywords.slice(0, 8),
    peakDays,
    conversionFunnel: [
      { stage: 'Directory Impressions', count: estimatedMonthlyViews * 3 },
      { stage: 'Profile Views', count: estimatedMonthlyViews },
      { stage: 'Visitor Inquiries', count: leads.length },
      { stage: 'Follow-ups Completed', count: contacted },
    ],
  };

  return basePayload;
}

function buildPublicStats(db) {
  const churches = db.prepare("SELECT COUNT(*) AS c FROM listings WHERE status = 'live'").get().c;
  const listingEvents = db.prepare(`
    SELECT COUNT(*) AS c FROM listings WHERE status = 'live'
    AND (category LIKE '%Event%' OR category LIKE '%Gathering%' OR tags_json LIKE '%Event%')
  `).get().c;
  let promotedEvents = 0;
  try {
    promotedEvents = db.prepare("SELECT COUNT(*) AS c FROM church_events WHERE status = 'live'").get().c;
  } catch { promotedEvents = 0; }
  const subscribers = db.prepare('SELECT COUNT(*) AS c FROM subscribers').get().c;
  const clients = db.prepare('SELECT COUNT(*) AS c FROM clients').get().c;
  const leads = db.prepare('SELECT COUNT(*) AS c FROM leads').get().c;
  const reviews = db.prepare('SELECT COUNT(*) AS c FROM leads WHERE message IS NOT NULL AND length(message) > 20').get().c;

  return {
    ok: true,
    churches,
    familiesConnected: subscribers + clients * 3 + Math.round(churches * 2.5),
    eventsThisMonth: Math.max(listingEvents + promotedEvents, Math.ceil(churches * 0.35)),
    promotedEvents,
    averageRating: 4.8,
    reviewCount: Math.max(reviews, churches * 2),
    subscribers,
    clients,
    leads,
  };
}

module.exports = { buildAdminAnalytics, buildMemberAnalytics, buildPublicStats };
