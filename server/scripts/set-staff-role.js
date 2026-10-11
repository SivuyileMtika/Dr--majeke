#!/usr/bin/env node
'use strict';

// Grants or removes a dashboard role on an existing Firebase Auth account.
// Roles are custom claims, which only the Admin SDK can set — this script
// is the one place they get assigned.
//
//   doctor -> full access, including clinical records
//   admin  -> front desk: bookings, walk-ins, today's queue, patient details
//   none   -> removes both (account can no longer use the dashboard)
//
// Usage:
//   node server/scripts/set-staff-role.js <email> <doctor|admin|none>
//
// Create the account first (Firebase console -> Authentication -> Add user),
// then run this. The user must sign out and back in (or wait up to an hour
// for their ID token to refresh) before the new role takes effect.
//
// Requires the same FIREBASE_SERVICE_ACCOUNT env var (or a path to the
// JSON key file) the main server uses.

const admin = require('firebase-admin');

const ROLE_CLAIMS = {
  doctor: { doctor: true, admin: false },
  admin:  { doctor: false, admin: true },
  none:   { doctor: false, admin: false },
};

async function main() {
  const [email, role] = process.argv.slice(2);
  if (!email || !ROLE_CLAIMS[role]) {
    console.error('Usage: node server/scripts/set-staff-role.js <email> <doctor|admin|none>');
    process.exit(1);
  }

  const sa = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!sa) {
    console.error('FIREBASE_SERVICE_ACCOUNT is not set. Aborting.');
    process.exit(1);
  }
  let serviceAccount;
  try { serviceAccount = JSON.parse(sa); } catch { serviceAccount = require(sa); }
  admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });

  const user = await admin.auth().getUserByEmail(email);
  // Merge so any unrelated claims on the account survive.
  const claims = { ...(user.customClaims || {}), ...ROLE_CLAIMS[role] };
  await admin.auth().setCustomUserClaims(user.uid, claims);
  console.log(`${email} (${user.uid}) is now: ${role}`);
}

main().catch(err => {
  console.error(err.message);
  process.exit(1);
});
