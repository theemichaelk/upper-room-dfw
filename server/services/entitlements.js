/**
 * Subscription Tiers, 30-Day Free Trial, and Feature Entitlements
 *
 * Canonical source of truth matching the 3 advertised plans:
 *  - Free for Families ($0 Forever)
 *  - Standard for Churches ($29/mo · 30-Day Free Trial)
 *  - Premium for Churches ($79/mo · 30-Day Free Trial)
 */

const TRIAL_DAYS = 30;

const PLAN_CATALOG = [
  {
    id: 'free',
    name: 'Free for Families',
    shortName: 'Free',
    price: 0,
    period: 'Forever',
    trialDays: 0,
    popular: false,
    cta: 'Get Started Free →',
    ctaHref: 'directory.html',
    features: [
      'Full access to directory & map',
      'Save favorites & receive alerts',
      'Contact churches directly',
      'Event calendar & community feed',
    ],
  },
  {
    id: 'standard',
    name: 'Standard for Churches',
    shortName: 'Standard',
    price: 29,
    period: '/mo',
    trialDays: TRIAL_DAYS,
    popular: true,
    cta: 'Start 30-Day Free Trial',
    ctaHref: 'register.html?plan=Standard',
    features: [
      'Full verified profile + photos',
      'Appear in search results',
      'Receive visitor inquiries',
      'Basic analytics dashboard',
      'Event promotion',
    ],
  },
  {
    id: 'premium',
    name: 'Premium for Churches',
    shortName: 'Premium',
    price: 79,
    period: '/mo',
    trialDays: TRIAL_DAYS,
    popular: false,
    cta: 'Start 30-Day Free Trial',
    ctaHref: 'register.html?plan=Premium',
    features: [
      'Everything in Standard',
      'Featured placement + homepage rotation',
      'Advanced analytics & visitor insights',
      'Priority support + training calls',
      'Custom landing page + SEO boost',
      'Multi-location support',
    ],
  },
];

const FEATURE_META = {
  verifiedProfile: { plan: 'standard', label: 'Verified profile & photo gallery' },
  searchPlacement: { plan: 'standard', label: 'Search placement' },
  visitorInquiries: { plan: 'standard', label: 'Visitor inquiries & CRM' },
  basicAnalytics: { plan: 'standard', label: 'Basic analytics dashboard' },
  eventPromotion: { plan: 'standard', label: 'Event promotion' },
  featuredPlacement: { plan: 'premium', label: 'Featured placement & homepage rotation' },
  homepageRotation: { plan: 'premium', label: 'Homepage featured rotation' },
  advancedAnalytics: { plan: 'premium', label: 'Advanced analytics & visitor insights' },
  prioritySupport: { plan: 'premium', label: 'Priority support' },
  trainingCalls: { plan: 'premium', label: '1-on-1 priority training calls' },
  customLandingPage: { plan: 'premium', label: 'Custom landing page' },
  seoBoost: { plan: 'premium', label: 'AI SEO boost' },
  multiLocation: { plan: 'premium', label: 'Multi-location campus support' },
  customDns: { plan: 'premium', label: 'Custom domain & DNS' },
};

function normalizePlan(pkg) {
  const p = String(pkg || '').trim().toLowerCase();
  if (p === 'premium' || p === 'vip' || p === '79') return 'premium';
  if (p === 'standard' || p === '29') return 'standard';
  return 'free';
}

function getTrialInfo(client) {
  const trialStart = client?.trial_start || client?.trialStart || null;
  const startMs = trialStart ? new Date(trialStart).getTime() : NaN;
  const validStart = !Number.isNaN(startMs);
  const trialEndMs = validStart ? startMs + TRIAL_DAYS * 86400000 : null;
  const nowMs = Date.now();
  const isPaid = !!(client?.is_paid || client?.isPaid);
  const pkg = normalizePlan(client?.package);
  const hasChurchTrialPlan = pkg === 'standard' || pkg === 'premium';
  const isTrial = !!(validStart && !isPaid && hasChurchTrialPlan && nowMs < trialEndMs);
  const daysLeft = validStart && hasChurchTrialPlan
    ? Math.max(0, Math.ceil((trialEndMs - nowMs) / 86400000))
    : 0;
  const expired = !!(validStart && !isPaid && hasChurchTrialPlan && nowMs >= trialEndMs);

  return {
    trialDays: TRIAL_DAYS,
    trialStart: validStart ? new Date(startMs).toISOString() : null,
    trialEnd: trialEndMs ? new Date(trialEndMs).toISOString() : null,
    isPaid,
    isTrial,
    daysLeft,
    expired,
    isActive: isPaid || isTrial,
  };
}

function resolveTier(client) {
  if (!client) return 'free';
  const pkg = normalizePlan(client.package);
  const trial = getTrialInfo(client);
  if (trial.isPaid) {
    return pkg === 'premium' ? 'premium' : 'standard';
  }
  if (trial.isTrial) {
    return pkg === 'premium' ? 'premium' : 'standard';
  }
  return 'free';
}

function getEntitlements(client) {
  const tier = resolveTier(client);
  const trial = getTrialInfo(client);
  const isStandardPlus = tier === 'standard' || tier === 'premium';
  const isPremium = tier === 'premium';
  const planObj = PLAN_CATALOG.find((p) => p.id === tier) || PLAN_CATALOG[0];

  return {
    tier,
    package: client?.package || planObj.shortName,
    planName: planObj.name,
    priceMonthly: planObj.price,
    trial,
    features: {
      directoryAccess: true,
      saveFavoritesAndAlerts: true,
      directChurchContact: true,
      eventCalendarFeed: true,
      verifiedProfile: isStandardPlus,
      searchPlacement: isStandardPlus,
      visitorInquiries: isStandardPlus,
      basicAnalytics: isStandardPlus,
      eventPromotion: isStandardPlus,
      featuredPlacement: isPremium,
      homepageRotation: isPremium,
      advancedAnalytics: isPremium,
      prioritySupport: isPremium,
      trainingCalls: isPremium,
      customLandingPage: isPremium,
      seoBoost: isPremium,
      multiLocation: isPremium,
      customDns: isPremium,
    },
  };
}

function findClientForUser(db, user) {
  if (!user) return null;
  if (user.clientId) {
    const byId = db.prepare('SELECT * FROM clients WHERE id = ?').get(user.clientId);
    if (byId) return byId;
  }
  if (user.email) {
    return db.prepare('SELECT * FROM clients WHERE email = ?').get(String(user.email).toLowerCase()) || null;
  }
  return null;
}

function requireFeature(db, featureKey) {
  return (req, res, next) => {
    if (req.user?.role === 'admin') {
      req.entitlements = getEntitlements({ package: 'Premium', is_paid: 1 });
      return next();
    }
    const client = findClientForUser(db, req.user);
    const ent = getEntitlements(client);
    req.clientRow = client;
    req.entitlements = ent;

    if (!ent.features[featureKey]) {
      const meta = FEATURE_META[featureKey] || { plan: 'premium', label: 'This feature' };
      const planLabel = meta.plan === 'standard' ? 'Standard ($29/mo)' : 'Premium ($79/mo)';
      return res.status(403).json({
        ok: false,
        code: 'PLAN_UPGRADE_REQUIRED',
        error: `${meta.label} requires the ${planLabel} plan.`,
        feature: featureKey,
        currentTier: ent.tier,
        requiredPlan: meta.plan,
        upgradeUrl: '/pricing.html',
      });
    }
    return next();
  };
}

module.exports = {
  TRIAL_DAYS,
  PLAN_CATALOG,
  FEATURE_META,
  normalizePlan,
  getTrialInfo,
  resolveTier,
  getEntitlements,
  findClientForUser,
  requireFeature,
};
