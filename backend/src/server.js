'use strict';

/*
 * Server entry point. Wires middleware and route groups together and starts
 * listening. Kept thin on purpose: all real logic lives in the route modules.
 */

const express = require('express');
const cors = require('cors');
const { PORT } = require('./config');

const authRoutes = require('./routes/auth');
const orgRoutes = require('./routes/organizations');
const flagRoutes = require('./routes/flags');

const app = express();

// The three frontends run on different origins, so CORS is open here. In
// production this would be restricted to the known frontend origins.
app.use(cors());
app.use(express.json());

// Health check — handy for verifying the server is up.
app.get('/health', (req, res) => res.json({ status: 'ok' }));

app.use('/auth', authRoutes);
app.use('/organizations', orgRoutes);
app.use('/flags', flagRoutes);

// 404 for anything unmatched.
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

/*
 * Central error handler. Any error thrown in a route (including the re-thrown
 * database errors) lands here, so unexpected failures return a clean 500
 * instead of crashing the process or leaking a stack trace to the client.
 */
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

// Only listen when run directly, so tests can import the app without a port.
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Feature-flag backend listening on http://localhost:${PORT}`);
  });
}

module.exports = app;
