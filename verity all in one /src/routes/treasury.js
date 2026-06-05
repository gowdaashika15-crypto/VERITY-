/**
 * Treasury routes — the Treasury Officer persona.
 *
 *   GET  /api/treasury/summary       aggregate stats for the dashboard
 *   GET  /api/treasury/transactions  paginated transaction list
 *   POST /api/treasury/score         pre-disbursement risk gate
 *   POST /api/treasury/disburse      score AND record (passes the gate)
 *   GET  /api/treasury/by-scheme     scheme-level disbursement breakdown
 */

const express = require('express');
const db = require('../data/db');
const { scoreTransaction } = require('../services/riskScorer');

const router = express.Router();

router.get('/summary', (req, res) => {
  const txs = db.getAllTransactions();
  const total = txs.reduce((s, t) => s + t.amount, 0);
  const flagged = txs.filter(t => t.is_anomaly).length;
  const avgRisk = txs.length
    ? +(txs.reduce((s, t) => s + t.risk_score, 0) / txs.length).toFixed(2)
    : 0;

  res.json({
    total_disbursed: total,
    transaction_count: txs.length,
    flagged_count: flagged,
    avg_risk_score: avgRisk,
  });
});

router.get('/transactions', (req, res) => {
  const limit = Math.min(parseInt(req.query.limit, 10) || 50, 500);
  res.json(db.getRecentTransactions(limit));
});

router.get('/by-scheme', (req, res) => {
  const txs = db.getAllTransactions();
  const byScheme = {};
  for (const t of txs) {
    byScheme[t.scheme] = (byScheme[t.scheme] || 0) + t.amount;
  }
  const sorted = Object.entries(byScheme)
    .map(([scheme, amount]) => ({ scheme, amount }))
    .sort((a, b) => b.amount - a.amount);
  res.json(sorted);
});

/**
 * Score a hypothetical transaction without recording it.
 * Use this for the pre-disbursement risk gate UI.
 */
router.post('/score', (req, res) => {
  const { panchayat_id, vendor_name, vendor_age_days, amount, purpose, scheme } = req.body || {};
  if (!panchayat_id || !vendor_name || vendor_age_days == null || !amount) {
    return res.status(400).json({
      error: 'Missing required fields: panchayat_id, vendor_name, vendor_age_days, amount',
    });
  }

  const ledger = db.getAllTransactions();
  const result = scoreTransaction(
    {
      panchayat_id,
      vendor_name,
      vendor_age_days: +vendor_age_days,
      amount: +amount,
      purpose: purpose || '',
      scheme: scheme || 'MGNREGA',
    },
    ledger
  );

  res.json(result);
});

/**
 * Score AND commit. Used by the Treasury Officer to actually disburse —
 * the same gate runs, but the transaction is persisted regardless of
 * recommendation (BLOCK_PENDING_REVIEW transactions are recorded so an
 * auditor can see what got attempted).
 */
router.post('/disburse', (req, res) => {
  const { panchayat_id, vendor_name, vendor_age_days, amount, purpose, scheme } = req.body || {};
  if (!panchayat_id || !vendor_name || vendor_age_days == null || !amount || !purpose) {
    return res.status(400).json({
      error: 'Missing required fields: panchayat_id, vendor_name, vendor_age_days, amount, purpose',
    });
  }

  if (!db.getPanchayat(panchayat_id)) {
    return res.status(404).json({ error: `Unknown panchayat: ${panchayat_id}` });
  }

  const ledger = db.getAllTransactions();
  const tx = {
    panchayat_id,
    vendor_name,
    vendor_age_days: +vendor_age_days,
    amount: +amount,
    purpose,
    scheme: scheme || 'MGNREGA',
  };
  const scored = scoreTransaction(tx, ledger);

  const row = {
    ...tx,
    risk_score: scored.score,
    is_anomaly: scored.score > 0.7,
    flags: scored.flags,
    recommendation: scored.recommendation,
    timestamp: new Date().toISOString(),
  };
  const result = db.insertTransaction(row);

  res.status(201).json({
    id: result.lastInsertRowid,
    ...row,
    score_breakdown: scored,
  });
});

module.exports = router;
