'use strict';

/*
 * Feature flag routes.
 *
 * Admin-facing (role 'org_admin', always scoped to req.user.org_id):
 *   POST   /flags          — create a flag for the admin's org.
 *   GET    /flags          — list the admin's org's flags.
 *   PATCH  /flags/:id      — enable/disable (or rename) a flag.
 *   DELETE /flags/:id      — delete a flag.
 *
 * End-user-facing (role 'end_user'):
 *   GET    /flags/check?feature_key=...  — is this feature on for MY org?
 *
 * THE KEY IDEA: every query is filtered by the org_id taken from the verified
 * token, never from the request body or params. A user physically cannot read
 * or change another organization's flags, because the org_id they're scoped to
 * is the one baked into their signed token.
 */

const express = require('express');
const db = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

// Create a flag in the caller's own organization.
router.post('/', authenticate, requireRole('org_admin'), (req, res) => {
  const { feature_key, enabled } = req.body || {};
  if (!feature_key || !feature_key.trim()) {
    return res.status(400).json({ error: 'feature_key is required' });
  }

  const key = feature_key.trim();
  const enabledInt = enabled ? 1 : 0;

  try {
    const result = db
      .prepare('INSERT INTO feature_flags (feature_key, enabled, org_id) VALUES (?, ?, ?)')
      .run(key, enabledInt, req.user.org_id);
    const flag = db
      .prepare('SELECT id, feature_key, enabled, org_id, created_at FROM feature_flags WHERE id = ?')
      .get(result.lastInsertRowid);
    res.status(201).json(toClient(flag));
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'That feature_key already exists for your organization' });
    }
    throw err;
  }
});

// List the caller's organization's flags.
router.get('/', authenticate, requireRole('org_admin'), (req, res) => {
  const flags = db
    .prepare('SELECT id, feature_key, enabled, org_id, created_at FROM feature_flags WHERE org_id = ? ORDER BY feature_key')
    .all(req.user.org_id);
  res.json(flags.map(toClient));
});

// Update a flag (toggle enabled, and/or rename). Scoped so an admin can only
// touch a flag that belongs to their own org.
router.patch('/:id', authenticate, requireRole('org_admin'), (req, res) => {
  const flag = db
    .prepare('SELECT * FROM feature_flags WHERE id = ? AND org_id = ?')
    .get(req.params.id, req.user.org_id);
  if (!flag) {
    return res.status(404).json({ error: 'Flag not found in your organization' });
  }

  const { enabled, feature_key } = req.body || {};
  const nextEnabled = enabled === undefined ? flag.enabled : (enabled ? 1 : 0);
  const nextKey = feature_key === undefined ? flag.feature_key : String(feature_key).trim();

  if (!nextKey) {
    return res.status(400).json({ error: 'feature_key cannot be empty' });
  }

  try {
    db.prepare('UPDATE feature_flags SET enabled = ?, feature_key = ? WHERE id = ?')
      .run(nextEnabled, nextKey, flag.id);
    const updated = db
      .prepare('SELECT id, feature_key, enabled, org_id, created_at FROM feature_flags WHERE id = ?')
      .get(flag.id);
    res.json(toClient(updated));
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'That feature_key already exists for your organization' });
    }
    throw err;
  }
});

// Delete a flag from the caller's org.
router.delete('/:id', authenticate, requireRole('org_admin'), (req, res) => {
  const result = db
    .prepare('DELETE FROM feature_flags WHERE id = ? AND org_id = ?')
    .run(req.params.id, req.user.org_id);
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Flag not found in your organization' });
  }
  res.status(204).end();
});

/*
 * End-user check: "is <feature_key> enabled for my org?"
 * Scoped to the caller's org_id from the token. Returns enabled:false for a
 * key that doesn't exist, which is the safe default for a feature flag — an
 * undefined feature is treated as off rather than an error.
 */
router.get('/check', authenticate, requireRole('end_user'), (req, res) => {
  const key = (req.query.feature_key || '').trim();
  if (!key) {
    return res.status(400).json({ error: 'feature_key query parameter is required' });
  }

  const flag = db
    .prepare('SELECT enabled FROM feature_flags WHERE feature_key = ? AND org_id = ?')
    .get(key, req.user.org_id);

  res.json({
    feature_key: key,
    enabled: flag ? Boolean(flag.enabled) : false,
    known: Boolean(flag),
  });
});

// Convert the stored integer `enabled` (0/1) to a real boolean for API clients.
function toClient(flag) {
  return { ...flag, enabled: Boolean(flag.enabled) };
}

module.exports = router;
