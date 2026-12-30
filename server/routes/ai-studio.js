/**
 * Upper Room DFW — AI Studio & Multi-Provider Key Management Routes
 */

function createStudioAccessResolver({ db, findClientForUser, getEntitlements, aiProviders }) {
  return function resolveStudioAccess(req) {
    if (req.user?.role === 'admin') {
      return {
        allowed: true,
        isAdmin: true,
        tier: 'admin',
        plan: 'Admin',
        clientId: null,
        canInfographic: true,
        canNotebookAudio: true,
        canVisual: true,
        canContentPack: true,
        canByok: true,
      };
    }
    const clientRow = findClientForUser(db, req.user);
    const ent = getEntitlements(clientRow);
    const policy = aiProviders.getPolicy(db);
    const tier = ent.tier; // 'free' | 'standard' | 'premium'
    const allowed =
      (tier === 'premium' && policy.allowPremiumStudio) ||
      (tier === 'standard' && policy.allowStandardStudio);
    return {
      allowed,
      isAdmin: false,
      tier,
      plan: ent.plan || (tier === 'premium' ? 'Premium' : tier === 'standard' ? 'Standard' : 'Free'),
      clientId: clientRow?.id || null,
      canInfographic: allowed,
      canNotebookAudio: tier === 'premium' && policy.allowPremiumStudio,
      canVisual: allowed,
      canContentPack: allowed,
      canByok: policy.allowMemberByok && (tier === 'standard' || tier === 'premium'),
    };
  };
}

function registerAiStudioRoutes(router, { db, authRequired, adminRequired, aiProviders, aiStudio, resolveStudioAccess }) {
  router.get('/ai-studio/status', authRequired, (req, res) => {
    const access = resolveStudioAccess(req);
    const status = aiProviders.getPublicProviderStatus(db, { clientId: access.clientId });
    res.json({ ok: true, access, ...status });
  });

  router.get('/ai-studio/providers', adminRequired, (req, res) => {
    const status = aiProviders.getPublicProviderStatus(db, { clientId: null });
    res.json({ ok: true, ...status });
  });

  router.put('/ai-studio/providers/:provider', adminRequired, (req, res) => {
    try {
      const updated = aiProviders.updateAdminProvider(db, req.params.provider, req.body || {});
      res.json({ ok: true, provider: updated });
    } catch (err) {
      res.status(400).json({ ok: false, error: err.message });
    }
  });

  router.put('/ai-studio/policy', adminRequired, (req, res) => {
    const policy = aiProviders.updatePolicy(db, req.body || {});
    res.json({ ok: true, policy });
  });

  router.post('/ai-studio/providers/:provider/test', authRequired, async (req, res) => {
    const access = resolveStudioAccess(req);
    if (!access.isAdmin && !access.canByok) {
      return res.status(403).json({ ok: false, error: 'Upgrade to Standard or Premium to test AI provider keys.' });
    }
    try {
      const result = await aiProviders.testProviderConnection(db, req.params.provider, {
        clientId: access.isAdmin ? null : access.clientId,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ ok: false, error: err.message });
    }
  });

  router.post('/ai-studio/infographic', authRequired, async (req, res) => {
    const access = resolveStudioAccess(req);
    if (!access.canInfographic) {
      return res.status(403).json({ ok: false, error: 'Infographic Maker requires a Standard or Premium church subscription.' });
    }
    try {
      const out = await aiStudio.createInfographic(db, {
        ...(req.body || {}),
        ownerEmail: req.user.email,
        clientId: access.clientId,
      });
      res.json(out);
    } catch (err) {
      res.status(502).json({ ok: false, error: err.message });
    }
  });

  router.post('/ai-studio/notebook-audio', authRequired, async (req, res) => {
    const access = resolveStudioAccess(req);
    if (!access.canNotebookAudio) {
      return res.status(403).json({ ok: false, error: 'Notebook Audio Overview requires a Premium church subscription or Admin access.' });
    }
    try {
      const out = await aiStudio.createNotebookAudioOverview(db, {
        ...(req.body || {}),
        ownerEmail: req.user.email,
        clientId: access.clientId,
      });
      res.json(out);
    } catch (err) {
      res.status(502).json({ ok: false, error: err.message });
    }
  });

  router.post('/ai-studio/visual', authRequired, async (req, res) => {
    const access = resolveStudioAccess(req);
    if (!access.canVisual) {
      return res.status(403).json({ ok: false, error: 'Visual Studio requires a Standard or Premium church subscription.' });
    }
    try {
      const out = await aiStudio.createVisualAsset(db, {
        ...(req.body || {}),
        ownerEmail: req.user.email,
        clientId: access.clientId,
      });
      res.json(out);
    } catch (err) {
      res.status(502).json({ ok: false, error: err.message });
    }
  });

  router.post('/ai-studio/generate', authRequired, async (req, res) => {
    const access = resolveStudioAccess(req);
    if (!access.canContentPack) {
      return res.status(403).json({ ok: false, error: 'AI Content Studio requires a Standard or Premium church subscription.' });
    }
    try {
      const out = await aiStudio.createContentPack(db, {
        ...(req.body || {}),
        ownerEmail: req.user.email,
        clientId: access.clientId,
      });
      res.json(out);
    } catch (err) {
      res.status(502).json({ ok: false, error: err.message });
    }
  });

  router.get('/ai-studio/history', authRequired, (req, res) => {
    const isAdmin = req.user.role === 'admin';
    const creations = aiStudio.listCreations(db, {
      ownerEmail: req.user.email,
      isAdmin,
      limit: req.query.limit || 25,
    });
    res.json({ ok: true, creations });
  });

  router.delete('/ai-studio/history/:id', authRequired, (req, res) => {
    const deleted = aiStudio.deleteCreation(db, req.params.id, {
      ownerEmail: req.user.email,
      isAdmin: req.user.role === 'admin',
    });
    if (!deleted) return res.status(404).json({ ok: false, error: 'Creation not found' });
    res.json({ ok: true, id: req.params.id });
  });
}

module.exports = { createStudioAccessResolver, registerAiStudioRoutes };
