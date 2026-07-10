# Multi-Tenant Feature Flag Management System

A small SaaS-style feature-flag system: a **Super Admin** creates organizations,
**Organization Admins** manage feature flags scoped to their org, and **End Users**
check whether a given feature is enabled for their organization.

Built with Node.js + Express and SQLite, with three separate plain-HTML frontends.

---

## Architecture at a glance

```
backend/                Node.js + Express API
  src/
    config.js           secrets + static Super Admin credentials
    db/index.js         SQLite connection + schema
    middleware/auth.js  JWT signing, verification, role guards
    routes/
      auth.js           super-admin login, signup, login
      organizations.js  create / list orgs (super admin)
      flags.js          flag CRUD (admin) + check (end user)
    server.js           wires it together
  test/e2e.test.js      end-to-end tests (node --test)

frontend-super-admin/   login + create/list organizations
frontend-admin/         signup/login + create/toggle/delete flags
frontend-user/          signup/login + check a feature key
```

### Data model

| Table           | Purpose                                                              |
|-----------------|---------------------------------------------------------------------|
| `organizations` | The tenants.                                                        |
| `users`         | Org admins and end users. `role` is a CHECK-constrained column.     |
| `feature_flags` | Scoped to an org via `UNIQUE(feature_key, org_id)`.                  |

The Super Admin is **not** a database row — it uses static credentials from
config, because it is a single host-level account that sits above all orgs.

### How multi-tenancy is enforced

Every org-scoped query filters by the `org_id` carried inside the caller's
**verified JWT**, never by an id from the request body or URL. A user therefore
cannot read or modify another organization's flags even if they know the ids —
the scoping id is the one baked into their signed token. Attempts to touch
another org's flag return `404` (not `403`), so the system never even confirms
that another org's resource exists.

---

## Running it

### Backend

```bash
cd backend
npm install
npm start          # serves on http://localhost:4000
```

Default Super Admin credentials (override with env vars in real use):

```
email:    superadmin@byepo.local
password: super-secret-123
```

### Frontends

Each frontend is a single static `index.html`. Open the file directly, or serve
each folder (recommended, so they run on distinct origins):

```bash
# in three terminals, or use any static server
npx serve frontend-super-admin
npx serve frontend-admin
npx serve frontend-user
```

They call the backend at `http://localhost:4000` (CORS is enabled).

### Tests

```bash
cd backend
npm test           # runs the end-to-end suite (14 tests)
```

---

## Assumptions & decisions

These are places the spec left room, and how I resolved them:

1. **End-user creation.** The spec fully describes admin signup but is vague on
   how end users are created. I let end users self-serve signup the same way
   admins do — choosing an existing org and the `end_user` role. Signup accepts
   a role but restricts it to `org_admin` / `end_user`, so no one can sign up as
   Super Admin.

2. **Unknown feature keys default to "off".** The end-user check returns
   `enabled: false` for a key that doesn't exist rather than a 404, since a
   feature that isn't defined yet should behave as disabled. A `known` boolean
   lets callers still distinguish "defined and off" from "never defined".

3. **`role` as a column, not a table.** With a small fixed set of roles carrying
   no extra data, a CHECK-constrained column is simpler than a roles table. I'd
   normalize into a table only if roles became dynamic or carried permissions.

4. **SQLite via Node's built-in `node:sqlite`.** Chosen for zero-setup
   reproducibility — the DB is a single file, no server to provision. The schema
   is portable SQL, so moving to Postgres means changing the driver, not the
   model. `node:sqlite` is experimental; `better-sqlite3` is the production swap
   (same synchronous API, one-line change).

---

## Self-assessment (per the interview rubric)

- **Performance.** Synchronous SQLite with prepared statements is more than fast
  enough at this scale; multi-tenant queries hit indexed primary keys and the
  `UNIQUE(feature_key, org_id)` index. No N+1 patterns.

- **Readability & maintainability.** Routes grouped by consumer (auth / orgs /
  flags); auth split into `authenticate` (who) vs `requireRole` (allowed) so each
  route composes exactly the guards it needs. Comments explain *why*, not *what*.

- **Stability.** Input validation on every write, generic auth-failure messages
  (no email enumeration), duplicate handling with 409s, a global error handler
  returning clean 500s, and foreign-key enforcement on. Tenant isolation is
  covered by an explicit test.

- **Testability.** The app is exported separately from `listen()`, so tests run
  it in-process against an in-memory DB — hermetic, no cleanup. 14 tests cover
  every role path plus the isolation guarantee.

### If I had more time
- Refresh tokens / token revocation (currently a single 8h access token).
- Rate limiting on the auth endpoints.
- Audit log of flag changes.
- A proper migration tool instead of `CREATE TABLE IF NOT EXISTS`.
```
