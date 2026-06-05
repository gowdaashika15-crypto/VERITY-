# Verity

**Trust, written in code.** — A public-fund transparency and procurement-fraud detection platform for India's local governments.

Verity tracks government scheme money (MGNREGA, PM-KISAN, PMAY-G, Jal Jeevan, and others) as it flows to **gram panchayats** (village councils) and flags suspicious vendor payments *before* the money moves — then makes the same ledger open for citizens to verify.

Built in 24 hours at a hackathon at Vemana Institute of Technology.

---

## The problem

Crores of rupees flow from central schemes down to tens of thousands of panchayats every year. Fraud — shell vendors, invoice splitting, round-tripping — hides in the sheer volume of transactions, and by the time a manual audit catches it, the money is gone. Verity puts a risk gate *in front of* every disbursement and an audit trail *behind* it, in a form ordinary citizens can read.

## What it does

Verity is built around three roles, each with its own interface:

- **Treasury Officer** — Disburses funds. Every payment runs through a pre-disbursement **risk gate** that scores it and recommends `APPROVE`, `REQUIRE_ADDITIONAL_APPROVAL`, or `BLOCK_PENDING_REVIEW` before the money leaves.
- **Forensic Auditor** — Explores a vendor ↔ panchayat **network graph** and reviews automatically surfaced fraud patterns, each with supporting evidence.
- **Citizen (Nagrik)** — Looks up any panchayat's incoming funds and subscribes to **SMS alerts in six Indian languages**, so spending can be verified at the village level.

## How the fraud detection works

Two layers work together:

**1. Risk scorer (per transaction)** — extracts six weighted features and combines them through a logistic function into a 0–1 risk score with human-readable flags:

| Feature | What it catches |
|---|---|
| Vendor newness | Brand-new vendors winning large contracts |
| Amount magnitude | Unusually large payments |
| Round-figure amount | Payments that are exact ₹1L multiples |
| Approval-gate proximity | Amounts parked just under the ₹5L gate |
| Cross-jurisdiction fan-out | One vendor paid by many panchayats |
| Split-invoice signal | Repeated sub-threshold invoices |

It's structured as a drop-in for a trained XGBoost / logistic-regression model — the feature extractors stay fixed, only the weighting changes when a real model lands.

**2. Anomaly detector (whole ledger)** — surfaces three structural fraud patterns, plus an aggregate-risk catch-all:

- **Shell-vendor fan-out** — a newly registered vendor already receiving funds from several panchayats across multiple states.
- **Split invoicing** — multiple invoices to one panchayat clustered just below the ₹5L approval gate (deliberate threshold evasion).
- **Round-figure laundering** — every payment a perfect ₹1 lakh multiple, which genuine invoices almost never are.

## Tech stack

- **Backend:** Node.js · Express · SQLite (better-sqlite3). The schema follows the [Open Contracting Data Standard](https://standard.open-contracting.org/) shape, so an OCDS export is one query away.
- **Frontend:** a single self-contained HTML file — vanilla JS/CSS, no build step. It mirrors the backend scorer so it also runs fully offline.
- **Zero-config:** the database is created and seeded automatically on first boot — no setup step.

## Project structure

```
verity/
├── package.json
├── public/
│   └── verity.html            # Single-file frontend (Treasury / Auditor / Citizen)
└── src/
    ├── server.js              # Express entry point + auto-seed
    ├── data/
    │   ├── db.js              # SQLite layer (OCDS-shaped schema)
    │   └── seed.js            # 9 panchayats, 35 transactions, 3 fraud patterns
    ├── routes/
    │   ├── treasury.js        # Disbursement + risk gate
    │   ├── auditor.js         # Network graph + anomalies
    │   ├── citizen.js         # Public lookup + multilingual SMS
    │   └── panchayats.js      # Reference data
    └── services/
        ├── riskScorer.js      # Weighted feature scorer
        └── anomalyDetector.js # Structural pattern detection
```

## Getting started

Requires **Node.js 18+**.

```bash
npm install      # install dependencies
npm start        # boots on http://localhost:3000 and auto-seeds on first run
```

Then open **http://localhost:3000** for the full app, or hit the API directly:

```bash
curl http://localhost:3000/health
curl http://localhost:3000/api/auditor/anomalies
```

Re-seed the sample data at any time with `npm run seed`.

## API reference

**Treasury**
- `GET  /api/treasury/summary` — dashboard aggregates
- `GET  /api/treasury/transactions` — recent transactions (paginated)
- `GET  /api/treasury/by-scheme` — disbursement breakdown by scheme
- `POST /api/treasury/score` — score a transaction without recording it
- `POST /api/treasury/disburse` — score **and** record a disbursement

**Auditor**
- `GET  /api/auditor/graph` — vendor ↔ panchayat network (nodes + links)
- `GET  /api/auditor/anomalies` — surfaced fraud patterns with evidence
- `GET  /api/auditor/node/:id` — drill-down for a single node

**Citizen**
- `GET  /api/citizen/panchayat/:id` — summary + activity feed
- `POST /api/citizen/subscribe` — register for SMS alerts
- `GET  /api/citizen/sms-preview` — localised SMS body (6 languages)

**Reference**
- `GET  /api/panchayats` · `GET /api/panchayats/:id`

## Notes

This is a hackathon prototype. The SMS gateway is stubbed (alerts return as previews rather than being sent), the risk weights are hand-tuned rather than learned, and the seed data is synthetic. The architecture is built so each of those is a clean swap to production — a trained model, a live gateway, real ledger feeds.

## License

Released under the MIT License — see [LICENSE](LICENSE).
