'use strict';

/*
 * Authentication & authorization middleware.
 *
 * Two separate concerns, kept separate on purpose:
 *   1. authenticate — WHO are you? Verifies the JWT and attaches req.user.
 *   2. requireRole  — are you ALLOWED? Checks the role on the verified user.
 *
 * Splitting them means each route composes the exact guards it needs, e.g.
 * `router.post('/', authenticate, requireRole('org_admin'), handler)`.
 */

const jwt = require('jsonwebtoken');
const { JWT_SECRET, JWT_EXPIRES_IN } = require('../config');

/**
 * Create a signed token for a logged-in identity.
 * The payload is intentionally small: just what later requests need to make
 * authorization decisions without hitting the database again.
 */
function signToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

/**
 * Gate that verifies the "Authorization: Bearer <token>" header.
 * On success, attaches the decoded token to req.user and calls next().
 * On failure, responds 401 and stops the request.
 */
function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Missing or malformed Authorization header' });
  }

  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch (err) {
    // Covers both expired and tampered tokens.
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

/**
 * Gate that requires the authenticated user to have one of the given roles.
 * Must run AFTER authenticate, since it reads req.user.
 */
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden: insufficient role' });
    }
    next();
  };
}

module.exports = { signToken, authenticate, requireRole };
