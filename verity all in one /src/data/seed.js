/**
 * Seed the SQLite database with 9 panchayats and 35 transactions covering
 * three distinct fraud patterns plus a healthy clean baseline.
 *
 * Mirrors the seed data baked into verity.html so frontend (offline mode)
 * and backend behave identically.
 *
 * Idempotent: clears the transactions table on each run, so you can
 * re-seed safely. Run with: `npm run seed`
 */

const db = require('./db');
const { scoreTransaction } = require('../services/riskScorer');

const PANCHAYATS = [
  { id: 'PNC_KAR_001', name: 'Hosakote Gram Panchayat',  state: 'Karnataka',     district: 'Bengaluru Rural', population: 12500 },
  { id: 'PNC_KAR_007', name: 'Devanahalli Panchayat',    state: 'Karnataka',     district: 'Bengaluru Rural', population: 9800  },
  { id: 'PNC_TN_002',  name: 'Tiruvallur Panchayat',     state: 'Tamil Nadu',    district: 'Tiruvallur',      population: 8900  },
  { id: 'PNC_TN_011',  name: 'Kanchipuram Panchayat',    state: 'Tamil Nadu',    district: 'Kanchipuram',     population: 11400 },
  { id: 'PNC_UP_003',  name: 'Sitapur Gram Panchayat',   state: 'Uttar Pradesh', district: 'Sitapur',         population: 15200 },
  { id: 'PNC_UP_019',  name: 'Barabanki Panchayat',      state: 'Uttar Pradesh', district: 'Barabanki',       population: 13700 },
  { id: 'PNC_MH_004',  name: 'Wardha Gram Panchayat',    state: 'Maharashtra',   district: 'Wardha',          population: 7600  },
  { id: 'PNC_RJ_006',  name: 'Bhilwara Panchayat',       state: 'Rajasthan',     district: 'Bhilwara',        population: 10200 },
  { id: 'PNC_WB_009',  name: 'Birbhum Gram Panchayat',   state: 'West Bengal',   district: 'Birbhum',         population: 9100  },
];

const SEED_TX = [
  // ── Clean baseline ──
  { panchayat_id: 'PNC_KAR_001', vendor_name: 'Ravi Construction',     vendor_age_days: 1825, amount: 487342,  purpose: 'Road repair Phase 1',     scheme: 'MGNREGA' },
  { panchayat_id: 'PNC_KAR_001', vendor_name: 'Lakshmi Suppliers',     vendor_age_days: 2100, amount: 234500,  purpose: 'School supplies',         scheme: 'PM-KISAN' },
  { panchayat_id: 'PNC_KAR_001', vendor_name: 'Bharati Cement Co',     vendor_age_days: 4200, amount: 312875,  purpose: 'Cement supply',           scheme: 'MGNREGA' },
  { panchayat_id: 'PNC_KAR_007', vendor_name: 'Devanahalli Hardware',  vendor_age_days: 2900, amount: 178400,  purpose: 'Tools and spares',        scheme: 'MGNREGA' },
  { panchayat_id: 'PNC_KAR_007', vendor_name: 'Karnataka Steel Ltd',   vendor_age_days: 5400, amount: 654200,  purpose: 'Reinforcement bars',      scheme: 'PMAY-G' },
  { panchayat_id: 'PNC_TN_002',  vendor_name: 'Anand Builders',        vendor_age_days: 980,  amount: 678900,  purpose: 'Drainage construction',   scheme: 'MGNREGA' },
  { panchayat_id: 'PNC_TN_002',  vendor_name: 'Murugan Hardware',      vendor_age_days: 3650, amount: 89512,   purpose: 'Tools',                   scheme: 'MGNREGA' },
  { panchayat_id: 'PNC_TN_011',  vendor_name: 'Chola Contractors',     vendor_age_days: 4100, amount: 542000,  purpose: 'Community hall flooring', scheme: 'PMAY-G' },
  { panchayat_id: 'PNC_TN_011',  vendor_name: 'Tirupur Textiles',      vendor_age_days: 3200, amount: 67450,   purpose: 'Anganwadi linens',        scheme: 'ICDS' },
  { panchayat_id: 'PNC_UP_003',  vendor_name: 'Sharma Electricals',    vendor_age_days: 1500, amount: 156782,  purpose: 'Street lighting',         scheme: 'DDUGJY' },
  { panchayat_id: 'PNC_UP_003',  vendor_name: 'Kanpur Pipes Pvt Ltd',  vendor_age_days: 2800, amount: 423100,  purpose: 'Water pipeline extension',scheme: 'Jal Jeevan' },
  { panchayat_id: 'PNC_UP_019',  vendor_name: 'Awadh Sand & Gravel',   vendor_age_days: 1900, amount: 287650,  purpose: 'Aggregate for culvert',   scheme: 'MGNREGA' },
  { panchayat_id: 'PNC_MH_004',  vendor_name: 'Vidarbha Agri Supply',  vendor_age_days: 2400, amount: 198300,  purpose: 'Seed distribution',       scheme: 'PM-KISAN' },
  { panchayat_id: 'PNC_MH_004',  vendor_name: 'Wardha Builders Co-op', vendor_age_days: 3100, amount: 367890,  purpose: 'School boundary wall',    scheme: 'PMAY-G' },
  { panchayat_id: 'PNC_RJ_006',  vendor_name: 'Mewar Stone Works',     vendor_age_days: 4500, amount: 412500,  purpose: 'Check-dam masonry',       scheme: 'MGNREGA' },
  { panchayat_id: 'PNC_RJ_006',  vendor_name: 'Bhilwara Solar Pvt',    vendor_age_days: 1100, amount: 521340,  purpose: 'Solar streetlights',      scheme: 'DDUGJY' },
  { panchayat_id: 'PNC_WB_009',  vendor_name: 'Birbhum Brickworks',    vendor_age_days: 3700, amount: 156890,  purpose: 'Bricks for housing',      scheme: 'PMAY-G' },
  { panchayat_id: 'PNC_WB_009',  vendor_name: 'Bengal Roof & Tile',    vendor_age_days: 2200, amount: 234670,  purpose: 'Roofing material',        scheme: 'PMAY-G' },

  // ── PATTERN 1: Shell vendor across jurisdictions (QuickBuild) ──
  { panchayat_id: 'PNC_UP_003',  vendor_name: 'QuickBuild Enterprises', vendor_age_days: 3, amount: 5000000, purpose: 'Emergency road work', scheme: 'MGNREGA' },
  { panchayat_id: 'PNC_KAR_001', vendor_name: 'QuickBuild Enterprises', vendor_age_days: 3, amount: 2500000, purpose: 'Bridge repair',       scheme: 'MGNREGA' },
  { panchayat_id: 'PNC_TN_002',  vendor_name: 'QuickBuild Enterprises', vendor_age_days: 3, amount: 1500000, purpose: 'Water tank',          scheme: 'Jal Jeevan' },
  { panchayat_id: 'PNC_MH_004',  vendor_name: 'QuickBuild Enterprises', vendor_age_days: 3, amount: 1000000, purpose: 'Misc supplies',       scheme: 'MGNREGA' },

  // ── PATTERN 2: Split invoicing to dodge approval gate (Vega Traders) ──
  { panchayat_id: 'PNC_UP_019',  vendor_name: 'Vega Traders Pvt Ltd', vendor_age_days: 240, amount: 499000, purpose: 'Office furniture lot A', scheme: 'PMAY-G' },
  { panchayat_id: 'PNC_UP_019',  vendor_name: 'Vega Traders Pvt Ltd', vendor_age_days: 240, amount: 498500, purpose: 'Office furniture lot B', scheme: 'PMAY-G' },
  { panchayat_id: 'PNC_UP_019',  vendor_name: 'Vega Traders Pvt Ltd', vendor_age_days: 240, amount: 497000, purpose: 'Office furniture lot C', scheme: 'PMAY-G' },
  { panchayat_id: 'PNC_UP_019',  vendor_name: 'Vega Traders Pvt Ltd', vendor_age_days: 240, amount: 495000, purpose: 'Office furniture lot D', scheme: 'PMAY-G' },
  { panchayat_id: 'PNC_UP_019',  vendor_name: 'Vega Traders Pvt Ltd', vendor_age_days: 240, amount: 499500, purpose: 'Office furniture lot E', scheme: 'PMAY-G' },

  // ── PATTERN 3: Round-figure (Stellar Logistics) ──
  { panchayat_id: 'PNC_RJ_006',  vendor_name: 'Stellar Logistics', vendor_age_days: 65, amount: 800000,  purpose: 'Transport services', scheme: 'MGNREGA' },
  { panchayat_id: 'PNC_KAR_007', vendor_name: 'Stellar Logistics', vendor_age_days: 65, amount: 1200000, purpose: 'Transport services', scheme: 'MGNREGA' },
  { panchayat_id: 'PNC_TN_011',  vendor_name: 'Stellar Logistics', vendor_age_days: 65, amount: 600000,  purpose: 'Transport services', scheme: 'MGNREGA' },

  // ── More clean tail ──
  { panchayat_id: 'PNC_KAR_001', vendor_name: 'Ravi Construction',    vendor_age_days: 1825, amount: 234890, purpose: 'Road repair Phase 2', scheme: 'MGNREGA' },
  { panchayat_id: 'PNC_TN_002',  vendor_name: 'Anand Builders',       vendor_age_days: 980,  amount: 178420, purpose: 'Drainage Phase 2',    scheme: 'MGNREGA' },
  { panchayat_id: 'PNC_UP_003',  vendor_name: 'Sharma Electricals',   vendor_age_days: 1500, amount: 89320,  purpose: 'Wiring repairs',      scheme: 'DDUGJY' },
  { panchayat_id: 'PNC_MH_004',  vendor_name: 'Vidarbha Agri Supply', vendor_age_days: 2400, amount: 145670, purpose: 'Fertiliser supply',   scheme: 'PM-KISAN' },
  { panchayat_id: 'PNC_WB_009',  vendor_name: 'Birbhum Brickworks',   vendor_age_days: 3700, amount: 198450, purpose: 'Bricks order Q2',     scheme: 'PMAY-G' },
];

function seed() {
  console.log('[seed] panchayats:', PANCHAYATS.length, '· transactions:', SEED_TX.length);

  // Insert panchayats
  for (const p of PANCHAYATS) db.insertPanchayat(p);

  // Clear and re-insert transactions, scoring iteratively so cross-tx
  // signals (fan-out, split-invoice) build up correctly
  db.clear();

  const inserted = [];
  for (let i = 0; i < SEED_TX.length; i++) {
    const t = SEED_TX[i];
    const initial = scoreTransaction(t, inserted);
    const ts = new Date(Date.now() - (SEED_TX.length - i) * 86400000 * 0.7).toISOString();
    const row = {
      ...t,
      risk_score: initial.score,
      is_anomaly: initial.score > 0.7,
      flags: initial.flags,
      recommendation: initial.recommendation,
      timestamp: ts,
    };
    db.insertTransaction(row);
    inserted.push(row);
  }

  // Re-score all rows against the full ledger so cross-tx features stabilise.
  // (First-pass scoring saw only earlier rows; full-context rescore reflects
  // the network properly — a vendor that only later turns out to span 4
  // panchayats should retroactively get a high fanout score.)
  const all = db.getAllTransactions();
  db.clear();
  for (const t of all) {
    const others = all.filter(o => o.id !== t.id);
    const final = scoreTransaction(t, others);
    db.insertTransaction({
      ...t,
      risk_score: final.score,
      is_anomaly: final.score > 0.7,
      flags: final.flags,
      recommendation: final.recommendation,
    });
  }

  const total = db.count();
  const flagged = db.getAllTransactions().filter(t => t.is_anomaly).length;
  console.log(`[seed] done · ${total} transactions · ${flagged} flagged`);
}

if (require.main === module) {
  seed();
}

module.exports = { seed, PANCHAYATS, SEED_TX };
