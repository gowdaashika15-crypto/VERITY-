/**
 * Verity backend — server entry point.
 *
 * Boots an Express app on port 3000 (configurable via PORT env var) with
 * REST endpoints for the three personas (Treasury, Auditor, Citizen) plus
 * a panchayats reference endpoint. CORS is enabled wide-open for the demo.
 *
 * On first run the SQLite database is created and seeded automatically —
 * no separate setup step. Re-seed at any time with `npm run seed`.
 *
 * If `verity.html` is dropped into ./public/ the server will also serve
 * the frontend at the root URL, so the whole stack runs from one process.
 */

const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const db = require('./data/db');
const { seed } = require('./data/seed');

const treasuryRoutes = require('./routes/treasury');
const auditorRoutes = require('./routes/auditor');
const citizenRoutes = require('./routes/citizen');
const panchayatsRoutes = require('./routes/panchayats');

const PORT = process.env.PORT || 3000;
const app = express();

app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Request logger — keep it short, one line per request
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const ms = Date.now() - start;
    console.log(`[${new Date().toISOString().slice(11, 19)}] ${req.method.padEnd(4)} ${res.statusCode} ${ms}ms ${req.originalUrl}`);
  });
  next();
});

// Health
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    transactions: db.count(),
    panchayats: db.getAllPanchayats().length,
    uptime_seconds: Math.round(process.uptime()),
  });
});

// API routes
app.use('/api/treasury', treasuryRoutes);
app.use('/api/auditor', auditorRoutes);
app.use('/api/citizen', citizenRoutes);
app.use('/api/panchayats', panchayatsRoutes);

// Serve the frontend if a `public/` folder exists. Drop verity.html in
// there and visit http://localhost:3000/ to see the full stack.
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
if (fs.existsSync(PUBLIC_DIR)) {
  app.use(express.static(PUBLIC_DIR));
  app.get('/', (req, res) => {
    const indexPath = path.join(PUBLIC_DIR, 'verity.html');
    if (fs.existsSync(indexPath)) return res.sendFile(indexPath);
    res.send('Verity backend is running. Drop verity.html into ./public/ to serve the frontend here.');
  });
}

// 404 for unknown API routes
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Not found', path: req.originalUrl });
});

// Error handler
app.use((err, req, res, next) => {
  console.error('[error]', err);
  res.status(500).json({ error: 'Internal server error', message: err.message });
});

// Auto-seed if the table is empty on first boot
function autoSeed() {
  if (db.count() === 0) {
    console.log('[boot] empty database — auto-seeding...');
    seed();
  } else {
    console.log(`[boot] database has ${db.count()} transactions — skipping seed`);
  }
}

autoSeed();

app.listen(PORT, () => {
  console.log('');
  console.log('  ╭─────────────────────────────────────────────────╮');
  console.log('  │  VERITY backend                                 │');
  console.log(`  │  http://localhost:${PORT}                            │`);
  console.log('  │                                                 │');
  console.log('  │  Try:                                           │');
  console.log(`  │    curl http://localhost:${PORT}/health              │`);
  console.log(`  │    curl http://localhost:${PORT}/api/auditor/anomalies  │`);
  console.log('  ╰─────────────────────────────────────────────────╯');
  console.log('');
});
