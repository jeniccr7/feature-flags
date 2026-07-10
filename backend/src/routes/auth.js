'use strict';

/*
 * Auth routes — signup and login.
 *
 * Three login-ish flows live here because they share the same shape (take
 * credentials, return a JWT):
 *   POST /auth/super-admin/login  — static-credential login for the host.
 *   POST /auth/signup             — org admins and end users create accounts.
 *   POST /auth/login              — org admins and end users log in.
 */

const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const { signToken } = require('../middleware/auth');
const { SUPER_ADMIN } = require('../config');

const router = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/*
 * Super Admin login. No database involved — compares against static config
 * credentials. The issued token carries role 'super_admin' and no org_id,
 * because the Super Admin is not scoped to any single organization.
 */
router.post('/super-admin/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'email and password are required' });
  }

  if (email !== SUPER_ADMIN.email || password !== SUPER_ADMIN.password) {
    return res.status(401).json({ error: 'Invalid super admin credentials' });
  }

  const token = signToken({ role: 'super_admin' });
  res.json({ token, role: 'super_admin' });
});

/*
 * Signup for org admins and end users.
 *
 * The spec fully describes admin signup but is vague on how end users are
 * created. ASSUMPTION (documented): end users self-serve the same way, choosing
 * an existing org and the 'end_user' role. Signup therefore takes a role but
 * restricts it to these two — you can never sign up as super_admin.
 */
router.post('/signup', (req, res) => {
  const { email, password, org_id, role } = req.body || {};

  if (!email || !password || !org_id || !role) {
    return res.status(400).json({ error: 'email, password, org_id and role are required' });
  }
  if (!EMAIL_RE.test(email)) {
    return res.status(400).json({ error: 'Invalid email format' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }
  if (!['org_admin', 'end_user'].includes(role)) {
    return res.status(400).json({ error: "role must be 'org_admin' or 'end_user'" });
  }

  // The org must exist before someone can join it.
  const org = db.prepare('SELECT id FROM organizations WHERE id = ?').get(org_id);
  if (!org) {
    return res.status(404).json({ error: 'Organization not found' });
  }

  const password_hash = bcrypt.hashSync(password, 10);

  try {
    const result = db
      .prepare('INSERT INTO users (email, password_hash, role, org_id) VALUES (?, ?, ?, ?)')
      .run(email, password_hash, role, org_id);

    const token = signToken({ sub: result.lastInsertRowid, role, org_id });
    res.status(201).json({ token, role, org_id, user_id: result.lastInsertRowid });
  } catch (err) {
    // UNIQUE constraint on email.
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'Email already registered' });
    }
    throw err;
  }
});

/*
 * Login for org admins and end users. Looks the user up by email, verifies the
 * password against the stored bcrypt hash, and issues a token carrying their
 * role and org_id — the org_id is what later scopes their access to their own
 * organization's data.
 */
router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'email and password are required' });
  }

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);

  // Same generic message whether the email is unknown or the password is wrong,
  // so we don't leak which emails are registered.
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  const token = signToken({ sub: user.id, role: user.role, org_id: user.org_id });
  res.json({ token, role: user.role, org_id: user.org_id, user_id: user.id });
});

module.exports = router;
