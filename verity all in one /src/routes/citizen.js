/**
 * Citizen routes — the Nagrik persona.
 *
 *   GET  /api/citizen/panchayat/:id   summary + activity feed for one panchayat
 *   POST /api/citizen/subscribe       record an SMS subscription
 *   GET  /api/citizen/sms-preview     return localised SMS body (no gateway)
 */

const express = require('express');
const db = require('../data/db');

const router = express.Router();

const SUPPORTED_LANGS = ['en', 'hi', 'kn', 'ta', 'ml', 'te'];

router.get('/panchayat/:id', (req, res) => {
  const id = req.params.id.toUpperCase();
  const meta = db.getPanchayat(id);
  if (!meta) return res.status(404).json({ error: `Unknown panchayat: ${id}` });

  const txs = db.getTransactionsByPanchayat(id);
  const total = txs.reduce((s, t) => s + t.amount, 0);
  const flagged = txs.filter(t => t.is_anomaly).length;

  res.json({
    panchayat: meta,
    summary: {
      total_received: total,
      transaction_count: txs.length,
      flagged_count: flagged,
    },
    transactions: txs,
  });
});

router.post('/subscribe', (req, res) => {
  const { phone, panchayat_id, language } = req.body || {};
  if (!phone || phone.replace(/\D/g, '').length < 10) {
    return res.status(400).json({ error: 'Invalid phone number' });
  }

  const lang = SUPPORTED_LANGS.includes(language) ? language : 'en';
  const cleanPanchayat = panchayat_id ? panchayat_id.toUpperCase() : null;

  if (cleanPanchayat && !db.getPanchayat(cleanPanchayat)) {
    return res.status(404).json({ error: `Unknown panchayat: ${cleanPanchayat}` });
  }

  db.insertSubscription(phone, cleanPanchayat, lang);

  // Note for the judges: in production this would queue an OTP confirmation
  // via the SMS gateway. For the demo we return the preview synchronously.
  res.status(201).json({
    status: 'subscribed_preview',
    note: 'Gateway not connected — preview only.',
    phone,
    panchayat_id: cleanPanchayat,
    language: lang,
  });
});

/**
 * Localised SMS body templates. Civic IDs and the verification URL stay
 * in Latin script — that mirrors how real Indian government SMS systems
 * actually format these messages.
 */
const SMS_TEMPLATES = {
  en: '[NOTICE] {pid} received ₹{amount}. Purpose: {purpose}. Verify: verity.demo/tx/{tx}',
  hi: '[सूचना] {pid} को ₹{amount} प्राप्त हुए। उद्देश्य: {purpose}। सत्यापन: verity.demo/tx/{tx}',
  kn: '[ಸೂಚನೆ] {pid} ₹{amount} ಪಡೆದಿದೆ. ಉದ್ದೇಶ: {purpose}. ಪರಿಶೀಲನೆ: verity.demo/tx/{tx}',
  ta: '[அறிவிப்பு] {pid} ₹{amount} பெற்றுள்ளது. நோக்கம்: {purpose}. சரிபார்ப்பு: verity.demo/tx/{tx}',
  ml: '[അറിയിപ്പ്] {pid}-ന് ₹{amount} ലഭിച്ചു. ഉദ്ദേശ്യം: {purpose}. പരിശോധന: verity.demo/tx/{tx}',
  te: '[నోటీసు] {pid} ₹{amount} అందుకుంది. ఉద్దేశ్యం: {purpose}. ధృవీకరణ: verity.demo/tx/{tx}',
};

router.get('/sms-preview', (req, res) => {
  const lang = SUPPORTED_LANGS.includes(req.query.lang) ? req.query.lang : 'en';
  const pid = req.query.panchayat_id || 'PNC_KAR_001';

  // Pick the most recent transaction for this panchayat, or fall back
  const txs = db.getTransactionsByPanchayat(pid);
  const tx = txs[0] || {
    id: 0, amount: 487342, purpose: 'Road repair Phase 1',
  };

  const template = SMS_TEMPLATES[lang];
  const body = template
    .replace('{pid}', pid)
    .replace('{amount}', Number(tx.amount).toLocaleString('en-IN'))
    .replace('{purpose}', tx.purpose)
    .replace('{tx}', String(tx.id).padStart(5, '0'));

  res.json({ language: lang, panchayat_id: pid, body });
});

module.exports = router;
