/**
 * Upper Room DFW — Smart Document Scanner Routes (Hybrid Local OCR + Cloud Vision)
 */

function registerOcrRoutes(router, { db, authRequired, adminRequired, ocrLimiter, ocrEngine, mapsDiscovery, resolveStudioAccess }) {
  router.get('/ocr/status', authRequired, (req, res) => {
    const access = resolveStudioAccess(req);
    res.json({
      ...ocrEngine.getOcrStatus(db),
      access: {
        allowed: !!access.allowed,
        canStageDiscovery: req.user?.role === 'admin',
        plan: access.plan || (req.user?.role === 'admin' ? 'Admin' : 'Free'),
      },
    });
  });

  router.post('/ocr/scan', ocrLimiter, authRequired, async (req, res) => {
    const access = resolveStudioAccess(req);
    if (!access.allowed) {
      return res.status(403).json({
        ok: false,
        error: 'Upgrade to Standard ($29/mo) or Premium ($79/mo) to use the Upper Room DFW Smart Document Scanner.',
      });
    }
    const body = req.body || {};
    const mode = String(body.mode || 'event').toLowerCase();
    if (mode === 'directory' && req.user?.role !== 'admin') {
      return res.status(403).json({ ok: false, error: 'Admin privileges required for directory/verification intake scanning.' });
    }
    try {
      const out = await ocrEngine.scanDocument(db, {
        filename: body.filename || 'document.png',
        mimeType: body.mimeType || '',
        dataBase64: body.dataBase64 || '',
        mode,
        language: body.language || 'auto',
        preferEngine: body.preferEngine || 'auto',
        forceRescan: !!body.forceRescan,
        clientId: access.clientId || null,
        ownerEmail: req.user?.email || 'admin',
      });
      res.json(out);
    } catch (err) {
      res.status(err.status || 400).json({ ok: false, error: err.message });
    }
  });

  router.get('/ocr/history', authRequired, (req, res) => {
    const scans = ocrEngine.listScans(db, {
      ownerEmail: req.user?.email || '',
      isAdmin: req.user?.role === 'admin',
      limit: req.query.limit || 20,
    });
    res.json({ ok: true, scans });
  });

  router.get('/ocr/history/:id', authRequired, (req, res) => {
    const scan = ocrEngine.getScanById(db, req.params.id, {
      ownerEmail: req.user?.email || '',
      isAdmin: req.user?.role === 'admin',
    });
    if (!scan) return res.status(404).json({ ok: false, error: 'Scan record not found' });
    res.json({ ok: true, scan });
  });

  router.delete('/ocr/history/:id', authRequired, (req, res) => {
    const ok = ocrEngine.deleteScan(db, req.params.id, {
      ownerEmail: req.user?.email || '',
      isAdmin: req.user?.role === 'admin',
    });
    if (!ok) return res.status(404).json({ ok: false, error: 'Scan record not found' });
    res.json({ ok: true, id: req.params.id });
  });

  router.post('/ocr/stage-discovery', adminRequired, (req, res) => {
    const { churches, query, city } = req.body || {};
    if (!Array.isArray(churches) || !churches.length) {
      return res.status(400).json({ ok: false, error: 'churches array is required to stage discovery candidates' });
    }
    try {
      const out = mapsDiscovery.importDiscoveryData(db, {
        records: churches,
        query: query || 'Smart Document Scanner Intake',
        city: city || churches[0]?.area || 'Dallas',
        createdBy: req.user?.email || 'admin',
      });
      res.status(201).json(out);
    } catch (err) {
      res.status(err.status || 400).json({ ok: false, error: err.message });
    }
  });
}

module.exports = { registerOcrRoutes };
