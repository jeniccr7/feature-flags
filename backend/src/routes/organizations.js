'use strict';

/*
 * Organization routes — Super Admin only.
 *   POST /organizations  — create an organization.
 *   GET  /organizations  — list all organizations.
 *
 * Both are guarded by authenticate + requireRole('super_admin'). The signup
 * flow reads this list (end users pick an org), so GET is also allowed for any
 * authenticated user further below — see the note on the public list route.
 */

const express = require('express');
const db = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');

const router = express.Router();

// Create an organization.
router.post('/', authenticate, requireRole('super_admin'), (req, res) => {
  const { name } = req.body || {};
  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'name is required' });
  }

  try {
    const result = db
      .prepare('INSERT INTO organizations (name) VALUES (?)')
      .run(name.trim());
    const org = db
      .prepare('SELECT id, name, created_at FROM organizations WHERE id = ?')
      .get(result.lastInsertRowid);
    res.status(201).json(org);
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'An organization with that name already exists' });
    }
    throw err;
  }
});

// List all organizations (super admin dashboard).
router.get('/', authenticate, requireRole('super_admin'), (req, res) => {
  const orgs = db
    .prepare('SELECT id, name, created_at FROM organizations ORDER BY id')
    .all();
  res.json(orgs);
});

/*
 * Public list of organizations (id + name only).
 * Needed by the signup screens so a new admin/user can pick which org to join.
 * Intentionally unauthenticated and intentionally minimal — it exposes no data
 * beyond names that a person signing up would need to see anyway.
 */
router.get('/public', (req, res) => {
  const orgs = db.prepare('SELECT id, name FROM organizations ORDER BY name').all();
  res.json(orgs);
});

module.exports = router;
