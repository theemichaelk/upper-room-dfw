/**
 * Upper Room DFW — Church Discovery Engine Routes (Staged Verified Imports)
 */

function registerDiscoveryRoutes(router, { db, adminRequired, mapsDiscovery }) {
  router.get('/discovery/status', adminRequired, (req, res) => {
    res.json(mapsDiscovery.getRuntimeStatus(db));
  });

  router.get('/discovery/jobs', adminRequired, (req, res) => {
    res.json({ ok: true, jobs: mapsDiscovery.listJobs(db, req.query.limit || 20) });
  });

  router.post('/discovery/jobs', adminRequired, (req, res) => {
    try {
      const out = mapsDiscovery.startDiscoveryJob(db, {
        ...(req.body || {}),
        createdBy: req.user?.email || 'admin',
      });
      res.status(202).json(out);
    } catch (err) {
      res.status(err.status || 400).json({ ok: false, error: err.message });
    }
  });

  router.get('/discovery/jobs/:id', adminRequired, (req, res) => {
    const detail = mapsDiscovery.getJobDetail(db, req.params.id);
    if (!detail) return res.status(404).json({ ok: false, error: 'Discovery job not found' });
    res.json({ ok: true, job: detail });
  });

  router.post('/discovery/import', adminRequired, (req, res) => {
    try {
      const out = mapsDiscovery.importDiscoveryData(db, {
        ...(req.body || {}),
        createdBy: req.user?.email || 'admin',
      });
      res.status(201).json(out);
    } catch (err) {
      res.status(err.status || 400).json({ ok: false, error: err.message });
    }
  });

  router.post('/discovery/candidates/:id/approve', adminRequired, (req, res) => {
    try {
      const out = mapsDiscovery.approveCandidate(db, req.params.id);
      res.json(out);
    } catch (err) {
      res.status(err.status || 400).json({ ok: false, error: err.message });
    }
  });

  router.delete('/discovery/candidates/:id', adminRequired, (req, res) => {
    const ok = mapsDiscovery.dismissCandidate(db, req.params.id);
    if (!ok) return res.status(404).json({ ok: false, error: 'Candidate not found' });
    res.json({ ok: true, id: req.params.id });
  });

  router.delete('/discovery/jobs/:id', adminRequired, (req, res) => {
    const ok = mapsDiscovery.deleteJob(db, req.params.id);
    if (!ok) return res.status(404).json({ ok: false, error: 'Discovery job not found' });
    res.json({ ok: true, id: req.params.id });
  });

  router.get('/discovery/jobs/:id/export.csv', adminRequired, (req, res) => {
    const csv = mapsDiscovery.exportJobCsv(db, req.params.id);
    if (!csv) return res.status(404).json({ ok: false, error: 'Discovery job not found' });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="urdfw-discovery-${req.params.id.slice(0, 8)}.csv"`);
    res.send(csv);
  });
}

module.exports = { registerDiscoveryRoutes };
