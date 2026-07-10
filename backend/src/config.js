'use strict';

/*
 * Central config. Everything secret or environment-specific lives here so it is
 * read from one place and can be overridden with environment variables.
 *
 * The Super Admin uses STATIC credentials (per the spec) rather than a database
 * row, because it is a single system-level account that sits above all orgs.
 * Defaults are provided so the project runs out of the box; in any real
 * deployment these would be set via environment variables only.
 */

module.exports = {
  PORT: process.env.PORT || 4000,

  // Secret used to sign JWTs. MUST be overridden in production.
  JWT_SECRET: process.env.JWT_SECRET || 'dev-only-change-me',

  // How long a login stays valid.
  JWT_EXPIRES_IN: '8h',

  // Static Super Admin credentials (spec: "hardcoded or config-based").
  SUPER_ADMIN: {
    email: process.env.SUPER_ADMIN_EMAIL || 'superadmin@byepo.local',
    password: process.env.SUPER_ADMIN_PASSWORD || 'super-secret-123',
  },
};
