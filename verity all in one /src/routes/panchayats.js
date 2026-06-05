/**
 * Panchayats — reference data shared by all three personas.
 *
 *   GET  /api/panchayats        all panchayats
 *   GET  /api/panchayats/:id    single panchayat
 */

const express = require('express');
const db = require('../data/db');

const router = express.Router();

router.get('/', (req, res) => {
  res.json(db.getAllPanchayats());
});

router.get('/:id', (req, res) => {
  const p = db.getPanchayat(req.params.id.toUpperCase());
  if (!p) return res.status(404).json({ error: 'Panchayat not found' });
  res.json(p);
});

module.exports = router;
