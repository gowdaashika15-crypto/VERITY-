/**
 * Anomaly Detector
 * ----------------
 * Surfaces three structural fraud patterns from the ledger:
 *
 *   1. SHELL_VENDOR_FANOUT       newly-registered vendor + funds from many panchayats
 *   2. SPLIT_INVOICE_PATTERN     multiple invoices clustered just below approval gate
 *   3. ROUND_FIGURE_LAUNDERING   every payment is a perfect ₹1L multiple
 *
 * Plus an aggregate-risk catch-all for vendors whose composite score exceeds
 * the block threshold without a single dominant pattern.
 *
 * GNN-ready: the per-vendor stats this builds (panchayats Set, perPanchayat
 * Map, total, age) are exactly the node features a graph neural network
 * would consume. The pattern rules below are the labels we'd train against.
 */

const APPROVAL_GATE = 500000;

function fmtIN(n) { return Number(n).toLocaleString('en-IN'); }

function detectAnomalies(transactions) {
  const anomalies = [];

  // Build per-vendor aggregate stats from the ledger
  const vendorStats = new Map();
  for (const t of transactions) {
    const k = t.vendor_name;
    if (!vendorStats.has(k)) {
      vendorStats.set(k, {
        name: k,
        age: t.vendor_age_days,
        panchayats: new Set(),
        txs: [],
        total: 0,
        perPanchayat: new Map(),
        maxRisk: 0,
      });
    }
    const v = vendorStats.get(k);
    v.panchayats.add(t.panchayat_id);
    v.txs.push(t);
    v.total += t.amount;
    v.maxRisk = Math.max(v.maxRisk, t.risk_score || 0);
    if (!v.perPanchayat.has(t.panchayat_id)) v.perPanchayat.set(t.panchayat_id, []);
    v.perPanchayat.get(t.panchayat_id).push(t);
  }

  for (const v of vendorStats.values()) {
    const vid = 'v_' + v.name.replace(/\s+/g, '_');

    // ── Pattern 1: Shell vendor — newly registered + multi-jurisdiction fan-out ──
    if (v.age < 30 && v.panchayats.size >= 3) {
      anomalies.push({
        node_id: vid,
        target_label: v.name,
        type: 'SHELL_VENDOR_FANOUT',
        severity: 'high',
        reason:
          `Vendor registered ${v.age} days ago is already receiving funds from ` +
          `${v.panchayats.size} panchayats across multiple states. Pattern strongly ` +
          `consistent with shell-company laundering.`,
        meta: `Age ${v.age}d · ${v.panchayats.size} panchayats · ₹${fmtIN(v.total)} total`,
        evidence: {
          vendor_age_days: v.age,
          panchayat_count: v.panchayats.size,
          total_amount: v.total,
          panchayats: [...v.panchayats],
        },
      });
    }

    // ── Pattern 2: Split invoicing — multiple invoices just below the approval gate ──
    for (const [pid, txs] of v.perPanchayat) {
      const justBelow = txs.filter(
        t => t.amount < APPROVAL_GATE && t.amount > APPROVAL_GATE * 0.95
      );
      if (justBelow.length >= 3) {
        const min = Math.min(...justBelow.map(t => t.amount));
        const max = Math.max(...justBelow.map(t => t.amount));
        const sum = justBelow.reduce((s, t) => s + t.amount, 0);
        anomalies.push({
          node_id: vid,
          target_label: v.name,
          type: 'SPLIT_INVOICE_PATTERN',
          severity: 'high',
          reason:
            `${justBelow.length} consecutive invoices to ${pid}, each ₹${fmtIN(min)}–₹${fmtIN(max)} ` +
            `— all sitting just below the ₹${fmtIN(APPROVAL_GATE)} approval gate. ` +
            `Likely deliberate threshold evasion.`,
          meta: `${justBelow.length} sub-gate invoices · ${pid} · ₹${fmtIN(sum)} aggregate`,
          evidence: {
            panchayat_id: pid,
            invoice_count: justBelow.length,
            min_amount: min,
            max_amount: max,
            aggregate: sum,
            approval_gate: APPROVAL_GATE,
          },
        });
        break; // one anomaly of this type per vendor
      }
    }

    // ── Pattern 3: Round-figure laundering — only if no higher-severity pattern caught it ──
    const alreadyHigh = anomalies.some(a => a.node_id === vid && a.severity === 'high');
    if (!alreadyHigh && v.txs.length >= 3) {
      const allRound = v.txs.every(t => t.amount % 100000 === 0 && t.amount >= 100000);
      if (allRound && v.age < 365) {
        anomalies.push({
          node_id: vid,
          target_label: v.name,
          type: 'ROUND_FIGURE_LAUNDERING',
          severity: 'warn',
          reason:
            `${v.txs.length} payments to this vendor, every single one a perfect multiple ` +
            `of ₹1 lakh. Genuine vendor invoices almost never hit exact round figures. ` +
            `Pattern consistent with round-tripping or fabricated invoices.`,
          meta: `${v.txs.length} txs · all round · age ${v.age}d`,
          evidence: {
            transaction_count: v.txs.length,
            vendor_age_days: v.age,
            all_round: true,
          },
        });
      }
    }

    // ── Catch-all: aggregate high risk without a dominant single pattern ──
    if (
      v.maxRisk > 0.85 &&
      !anomalies.some(a => a.node_id === vid && a.severity === 'high')
    ) {
      anomalies.push({
        node_id: vid,
        target_label: v.name,
        type: 'AGGREGATE_HIGH_RISK',
        severity: 'high',
        reason:
          `Aggregate risk score ${v.maxRisk.toFixed(2)}. Combined feature signal exceeds ` +
          `the block threshold even without a single dominant pattern.`,
        meta: `Age ${v.age}d · risk ${v.maxRisk.toFixed(2)} · ${v.panchayats.size} panchayats`,
        evidence: {
          max_risk_score: v.maxRisk,
          panchayat_count: v.panchayats.size,
        },
      });
    }
  }

  // High-severity first
  anomalies.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'high' ? -1 : 1;
    return 0;
  });

  return anomalies;
}

module.exports = { detectAnomalies, APPROVAL_GATE };
