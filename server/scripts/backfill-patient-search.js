#!/usr/bin/env node
'use strict';

// Adds `search_tokens` to patients created before front-desk name search
// existed, so they can be found by name on the dashboard. Only writes that
// one field, only on patients that have a name, and recomputes it from the
// current name — safe to run more than once.
//
// Usage:
//   node server/scripts/backfill-patient-search.js            # dry run (default)
//   node server/scripts/backfill-patient-search.js --apply     # actually writes
//
// Requires the same FIREBASE_SERVICE_ACCOUNT env var (or a path to the
// JSON key file) the main server uses.

const admin = require('firebase-admin');
const { searchTokens } = require('../modules/identity');

async function main() {
  const apply = process.argv.includes('--apply');

  const sa = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!sa) {
    console.error('FIREBASE_SERVICE_ACCOUNT is not set. Aborting.');
    process.exit(1);
  }
  let serviceAccount;
  try { serviceAccount = JSON.parse(sa); } catch { serviceAccount = require(sa); }
  admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
  const db = admin.firestore();

  console.log(apply ? 'Running LIVE (writes enabled)' : 'Running DRY RUN (no writes — pass --apply to write)');

  const snap = await db.collection('patients').get();
  let updated = 0, unchanged = 0, noName = 0;
  for (const doc of snap.docs) {
    const { name, search_tokens: existing } = doc.data();
    if (!name) { noName++; continue; }
    const tokens = searchTokens(name);
    if (existing && existing.length === tokens.length && tokens.every(t => existing.includes(t))) {
      unchanged++;
      continue;
    }
    if (apply) await doc.ref.update({ search_tokens: tokens });
    updated++;
  }

  console.log({ scanned: snap.size, [apply ? 'updated' : 'would_update']: updated, unchanged, skipped_no_name: noName });
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
