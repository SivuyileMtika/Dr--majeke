const admin = require('firebase-admin');

// Staff roles are Firebase Auth custom claims, set only via the Admin SDK
// (scripts/set-staff-role.js) — never self-assignable:
//   doctor: true  -> the doctor; full access, including clinical records
//   admin:  true  -> front desk / reception; bookings, walk-ins, queue,
//                    patient details — but not clinical notes
const STAFF_ROLES = ['doctor', 'admin'];

function rolesFromClaims(decoded) {
  return STAFF_ROLES.filter(role => decoded[role] === true);
}

// Builds a middleware that admits a request carrying either:
//  - the static DOCTOR_AUTH_TOKEN — for machine-to-machine callers that
//    can't do an interactive login (n8n's daily-summary/reminder workflows
//    hitting /appointments/today and /appointments/tomorrow); only when
//    allowStaticToken is set, so it never reaches clinical data, or
//  - a Firebase ID token for an account holding one of `roles` —
//    obtained interactively via Firebase Auth sign-in on the dashboard.
//    Short-lived and never baked into a build, unlike the old
//    REACT_APP_DOCTOR_TOKEN it replaces.
// On success attaches req.staff = { uid, name, roles } (and req.doctorUid,
// kept for existing callers). verifyIdToken/staticToken are injectable for
// tests; they default to the real Admin SDK and env var.
function requireRole(roles, {
  allowStaticToken = false,
  verifyIdToken = token => admin.auth().verifyIdToken(token),
  staticToken = process.env.DOCTOR_AUTH_TOKEN,
} = {}) {
  return async function roleMiddleware(req, res, next) {
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }

    if (allowStaticToken && staticToken && token === staticToken) {
      req.staff = { uid: null, name: 'System', roles: ['doctor'] };
      return next();
    }

    let decoded;
    try {
      decoded = await verifyIdToken(token);
    } catch {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }

    const held = rolesFromClaims(decoded);
    if (!held.some(role => roles.includes(role))) {
      return res.status(403).json({ success: false, error: 'Forbidden' });
    }
    req.staff = { uid: decoded.uid, name: decoded.name || decoded.email || 'Staff', roles: held };
    req.doctorUid = decoded.uid;
    return next();
  };
}

// No insecure fallback: DOCTOR_AUTH_TOKEN is validated as present in
// index.js's requiredEnvVars at boot, so the app never runs without it.
const authMiddleware = requireRole(['doctor', 'admin'], { allowStaticToken: true });
const requireStaff   = requireRole(['doctor', 'admin']);
const requireDoctor  = requireRole(['doctor']);
// Approving/rejecting WhatsApp & website requests is reception's job; the
// doctor can also switch to the reception screen and do it.
const requireFrontDesk = requireRole(['admin', 'doctor']);

module.exports = { requireRole, rolesFromClaims, authMiddleware, requireStaff, requireDoctor, requireFrontDesk, STAFF_ROLES };
