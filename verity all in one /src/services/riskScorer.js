/**
 * Risk Scorer
 * -----------
 * Weighted feature-based scorer. Designed as a drop-in for an XGBoost or
 * logistic-regression model — feature extractors are stable, only the
 * weighting changes when a trained model lands.
 *
 * MIRRORS the in-browser scorer in verity.html (frontend can switch from
 * local computation to API calls without behavioural drift).
 *
 * Features extracted:
 *   f1  vendor_newness        (0–1, exponential decay from registration)
 *   f2  amount_log_z          (log-scale magnitude, normalised against ₹50L)
 *   f3  amount_roundness      (1 if perfect multiple of ₹1L, else 0)
 *   f4  threshold_proximity   (1 if amount sits just below the ₹5L gate)
 *   f5  vendor_fanout         (cross-panchayat reuse, computed from ledger)
 *   f6  split_invoice_signal  (multiple sub-threshold txs same vendor+panchayat)
 */

const FEATURE_WEIGHTS = {
  vendor_newness:       0.32,
  amount_log_z:         0.18,
  amount_roundness:     0.14,
  threshold_proximity:  0.22,
  vendor_fanout:        0.20,
  split_invoice_signal: 0.28,
};

const APPROVAL_THRESHOLD = 500000; // ₹5 lakh

function extractFeatures(tx, ledger = []) {
  // f1: exponential decay over ~90 days
  const newness = Math.max(0, Math.exp(-tx.vendor_age_days / 90));

  // f2: log-amount normalised so ₹10k → 0, ₹50L → 1
  const logAmount = Math.log10(Math.max(1, tx.amount));
  const amountZ = Math.max(0, Math.min(1, (logAmount - 4) / 3.7));

  // f3: divisibility by ₹1L
  const roundness = (tx.amount % 100000 === 0 && tx.amount >= 100000) ? 1 : 0;

  // f4: within 2% just under the ₹5L approval gate
  const distFromGate = APPROVAL_THRESHOLD - tx.amount;
  const proximity = (distFromGate > 0 && distFromGate < APPROVAL_THRESHOLD * 0.02) ? 1 : 0;

  // f5: distinct panchayats already paying this vendor
  const samePayees = new Set(
    ledger.filter(l => l.vendor_name === tx.vendor_name).map(l => l.panchayat_id)
  );
  const fanout = Math.min(1, samePayees.size / 4);

  // f6: same vendor + same panchayat with multiple sub-threshold tx
  const subThresholdCount = ledger.filter(l =>
    l.vendor_name === tx.vendor_name &&
    l.panchayat_id === tx.panchayat_id &&
    l.amount < APPROVAL_THRESHOLD &&
    l.amount > APPROVAL_THRESHOLD * 0.95
  ).length;
  const splitSignal = Math.min(1, subThresholdCount / 3);

  return {
    vendor_newness: newness,
    amount_log_z: amountZ,
    amount_roundness: roundness,
    threshold_proximity: proximity,
    vendor_fanout: fanout,
    split_invoice_signal: splitSignal,
  };
}

function scoreTransaction(tx, ledger = []) {
  const features = extractFeatures(tx, ledger);

  // Linear combination, then logistic squash
  let raw = 0;
  for (const k in FEATURE_WEIGHTS) raw += features[k] * FEATURE_WEIGHTS[k];
  const score = +(1 / (1 + Math.exp(-4 * (raw - 0.4)))).toFixed(2);

  // Translate features into human-readable flags
  const flags = [];
  if (features.vendor_newness > 0.6)        flags.push('VENDOR_TOO_NEW');
  else if (features.vendor_newness > 0.25)  flags.push('VENDOR_RECENTLY_REGISTERED');
  if (features.amount_roundness)            flags.push('SUSPICIOUSLY_ROUND_AMOUNT');
  if (features.threshold_proximity)         flags.push('JUST_BELOW_APPROVAL_GATE');
  if (features.amount_log_z > 0.85)         flags.push('UNUSUALLY_LARGE_AMOUNT');
  else if (features.amount_log_z > 0.65)    flags.push('LARGE_AMOUNT');
  if (features.vendor_fanout > 0.5)         flags.push('CROSS_JURISDICTION_VENDOR');
  if (features.split_invoice_signal > 0.5)  flags.push('SPLIT_INVOICE_PATTERN');

  let recommendation = 'APPROVE';
  if (score > 0.7) recommendation = 'BLOCK_PENDING_REVIEW';
  else if (score > 0.4) recommendation = 'REQUIRE_ADDITIONAL_APPROVAL';

  return { score, flags, recommendation, features };
}

module.exports = {
  scoreTransaction,
  extractFeatures,
  FEATURE_WEIGHTS,
  APPROVAL_THRESHOLD,
};
