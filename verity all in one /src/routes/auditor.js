/**
 * Auditor routes — the Forensic Auditor persona.
 *
 *   GET  /api/auditor/graph         nodes + links for the network view
 *   GET  /api/auditor/anomalies     surfaced fraud patterns
 *   GET  /api/auditor/node/:id      drill-down for a single node
 */

const express = require('express');
const db = require('../data/db');
const { detectAnomalies } = require('../services/anomalyDetector');

const router = express.Router();

/**
 * Build the bipartite graph from the ledger:
 *   - panchayat nodes (one per panchayat that has transactions)
 *   - vendor nodes (one per vendor)
 *   - links from panchayat to vendor for each transaction
 */
function buildGraph() {
  const txs = db.getAllTransactions();
  const nodes = new Map();
  const links = [];

  for (const t of txs) {
    const pid = 'p_' + t.panchayat_id;
    const vid = 'v_' + t.vendor_name.replace(/\s+/g, '_');

    if (!nodes.has(pid)) {
      nodes.set(pid, {
        id: pid,
        label: t.panchayat_id,
        type: 'panchayat',
        risk: 0,
      });
    }

    if (!nodes.has(vid)) {
      nodes.set(vid, {
        id: vid,
        label: t.vendor_name,
        type: 'vendor',
        age_days: t.vendor_age_days,
        risk: 0,
        totalAmount: 0,
        txCount: 0,
      });
    }

    const v = nodes.get(vid);
    v.risk = Math.max(v.risk, t.risk_score);
    v.totalAmount += t.amount;
    v.txCount += 1;

    links.push({
      source: pid,
      target: vid,
      amount: t.amount,
      risk: t.risk_score,
      purpose: t.purpose,
      scheme: t.scheme,
      tx_id: t.id,
    });
  }

  return { nodes: [...nodes.values()], links };
}

router.get('/graph', (req, res) => {
  res.json(buildGraph());
});

router.get('/anomalies', (req, res) => {
  const txs = db.getAllTransactions();
  res.json(detectAnomalies(txs));
});

router.get('/node/:id', (req, res) => {
  const graph = buildGraph();
  const node = graph.nodes.find(n => n.id === req.params.id);
  if (!node) return res.status(404).json({ error: 'Node not found' });

  // Edges touching this node
  const edges = graph.links.filter(l => l.source === node.id || l.target === node.id);

  // For panchayat nodes: include the metadata
  let metadata = null;
  if (node.type === 'panchayat') {
    metadata = db.getPanchayat(node.label);
  }

  // For vendor nodes: surface any anomalies that name this vendor
  let anomalies = [];
  if (node.type === 'vendor') {
    anomalies = detectAnomalies(db.getAllTransactions()).filter(a => a.node_id === node.id);
  }

  res.json({ node, edges, metadata, anomalies });
});

module.exports = router;
