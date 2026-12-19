'use strict';

// Integration-style, same approach as auth.test.js: a real Express app with
// the real role middleware (token verification stubbed) and staff router,
// backed by fakeFirestore, exercised over HTTP with built-in fetch.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const { createFakeFirestore } = require('./fakeFirestore');
const { requireRole } = require('../middleware/auth');
const { createStaffRouter } = require('../modules/staff');

// Stand-in for admin.auth().verifyIdToken: the token string names the claims.
const TOKENS = {
  'admin-token':   { uid: 'u-admin', email: 'reception@clinic.co.za', admin: true },
  'doctor-token':  { uid: 'u-doc', email: 'doctor@clinic.co.za', doctor: true },
  'patient-token': { uid: 'u-pat', email: 'someone@example.com' },
};
async function verifyIdToken(token) {
  if (!TOKENS[token]) throw new Error('invalid token');
  return TOKENS[token];
}

let baseUrl;
let server;
let db;

before(async () => {
  db = createFakeFirestore();
  const app = express();
  app.use(express.json());
  app.use('/api/v1/staff',
    requireRole(['doctor', 'admin'], { verifyIdToken, staticToken: 'machine-token' }),
    createStaffRouter(db));
  app.get('/doctor-only', requireRole(['doctor'], { verifyIdToken }), (req, res) => res.json({ success: true, staff: req.staff }));
  app.get('/machine-ok', requireRole(['doctor'], { verifyIdToken, staticToken: 'machine-token', allowStaticToken: true }), (req, res) => res.json({ success: true }));

  server = http.createServer(app);
  await new Promise(resolve => server.listen(0, resolve));
  baseUrl = `http://localhost:${server.address().port}`;
});

after(() => {
  server.closeAllConnections();
  server.close();
});

// What every booking/walk-in must carry (same as the WhatsApp flow).
const VISIT = { payment_method: 'cash', id_number: '8803150123080', reason_for_visit: 'Check-up' };

function call(method, path, { token = 'admin-token', body } = {}) {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
}

test('role middleware: 401 without/invalid token, 403 without a staff claim, static token only where allowed', async () => {
  assert.equal((await call('GET', '/api/v1/staff/patients?q=x', { token: null })).status, 401);
  assert.equal((await call('GET', '/api/v1/staff/patients?q=x', { token: 'garbage' })).status, 401);
  assert.equal((await call('GET', '/api/v1/staff/patients?q=x', { token: 'patient-token' })).status, 403);
  assert.equal((await call('GET', '/api/v1/staff/patients?q=x', { token: 'machine-token' })).status, 401);
  assert.equal((await call('GET', '/api/v1/staff/patients?q=x', { token: 'doctor-token' })).status, 200);

  assert.equal((await call('GET', '/doctor-only', { token: 'admin-token' })).status, 403);
  const doc = await (await call('GET', '/doctor-only', { token: 'doctor-token' })).json();
  assert.deepEqual(doc.staff, { uid: 'u-doc', name: 'doctor@clinic.co.za', roles: ['doctor'] });
  assert.equal((await call('GET', '/machine-ok', { token: 'machine-token' })).status, 200);
});

test('front desk registers a patient, finds them, and gets the existing record back for a known phone', async () => {
  const created = await (await call('POST', '/api/v1/staff/patients', {
    body: { name: 'Nomsa Gqoli', phone: '0721112222', id_number: '9001015000085' },
  })).json();
  assert.equal(created.success, true);
  assert.equal(created.existing, false);
  assert.equal(created.data.id_number, '9001015000085');
  assert.equal(created.data.password_hash, undefined);
  assert.equal(created.data.search_tokens, undefined);

  const again = await (await call('POST', '/api/v1/staff/patients', {
    body: { name: 'Different Name', phone: '+27721112222', medical_aid: 'GEMS' },
  })).json();
  assert.equal(again.existing, true);
  assert.equal(again.data.id, created.data.id);
  assert.equal(again.data.name, 'Nomsa Gqoli'); // not overwritten
  assert.equal(again.data.medical_aid, 'GEMS'); // blank field filled

  const found = await (await call('GET', '/api/v1/staff/patients?q=gqo')).json();
  assert.deepEqual(found.data.map(p => p.id), [created.data.id]);
});

test('front desk booking is confirmed immediately and the slot disappears from /slots', async () => {
  await db.collection('time_slots').add({ date: '2026-10-14', time: '09:00', status: 'available' });
  await db.collection('time_slots').add({ date: '2026-10-14', time: '10:00', status: 'available' });
  const patient = (await (await call('POST', '/api/v1/staff/patients', { body: { name: 'Ayanda Zulu', phone: '0731112222' } })).json()).data;

  const slots = await (await call('GET', '/api/v1/staff/slots?date=2026-10-14')).json();
  assert.deepEqual(slots.data, ['09:00', '10:00']);

  const res = await call('POST', '/api/v1/staff/bookings', {
    body: {
      ...VISIT, patient_id: patient.id, date: '2026-10-14', time: '09:00',
      payment_method: 'medical_aid', medical_aid: 'Bonitas', membership_number: 'B12345',
    },
  });
  const apt = (await res.json()).data;
  assert.equal(res.status, 200);
  assert.equal(apt.status, 'confirmed');
  assert.equal(apt.source, 'front_desk');
  assert.equal(apt.approved_by, 'reception@clinic.co.za');
  assert.equal(apt.medical_aid, 'Bonitas');
  assert.equal(apt.patient_id, patient.id);

  assert.deepEqual((await (await call('GET', '/api/v1/staff/slots?date=2026-10-14')).json()).data, ['10:00']);
  // Medical aid captured at booking is saved to the patient for next time.
  assert.equal((await db.collection('patients').doc(patient.id).get()).data().medical_aid, 'Bonitas');

  const clash = await call('POST', '/api/v1/staff/bookings', { body: { ...VISIT, patient_id: patient.id, date: '2026-10-14', time: '09:00' } });
  assert.equal(clash.status, 409);
  assert.equal((await call('GET', '/api/v1/staff/slots?date=bad')).status, 400);
});

test('walk-in needs a name on file, then joins the queue as arrived', async () => {
  // WhatsApp-first patients can exist with no name.
  const { getOrCreatePatientByPhone } = require('../modules/identity');
  const nameless = await getOrCreatePatientByPhone(db, '0741112222', { source: 'whatsapp' });

  const noName = await call('POST', '/api/v1/staff/walk-ins', { body: { ...VISIT, patient_id: nameless.id } });
  assert.equal(noName.status, 400);

  const res = await call('POST', '/api/v1/staff/walk-ins', {
    body: { ...VISIT, patient_id: nameless.id, patient_name: 'Lindiwe Khumalo', reason_for_visit: 'Flu' },
  });
  const apt = (await res.json()).data;
  assert.equal(apt.status, 'arrived');
  assert.equal(apt.walk_in, true);
  assert.equal(apt.patient_name, 'Lindiwe Khumalo');
  assert.equal(apt.approved_by, 'reception@clinic.co.za');

  assert.equal((await call('POST', '/api/v1/staff/walk-ins', { body: { ...VISIT, patient_id: 'P-999999' } })).status, 404);
});

test('visit status: check in, then cancelling is allowed but checking in twice is a 409', async () => {
  await db.collection('time_slots').add({ date: '2026-10-15', time: '09:00', status: 'available' });
  const patient = (await (await call('POST', '/api/v1/staff/patients', { body: { name: 'Bongani Sithole', phone: '0751112222' } })).json()).data;
  const apt = (await (await call('POST', '/api/v1/staff/bookings', { body: { ...VISIT, patient_id: patient.id, date: '2026-10-15', time: '09:00' } })).json()).data;

  const arrived = await (await call('POST', `/api/v1/staff/appointments/${apt.id}/status`, { body: { status: 'arrived' } })).json();
  assert.equal(arrived.data.status, 'arrived');
  assert.equal((await call('POST', `/api/v1/staff/appointments/${apt.id}/status`, { body: { status: 'arrived' } })).status, 409);
  assert.equal((await call('POST', `/api/v1/staff/appointments/${apt.id}/status`, { body: { status: 'bogus' } })).status, 400);
  assert.equal((await call('POST', '/api/v1/staff/appointments/nope/status', { body: { status: 'arrived' } })).status, 404);

  const cancelled = await (await call('POST', `/api/v1/staff/appointments/${apt.id}/status`, {
    body: { status: 'cancelled', reason: '  Left before being seen ' },
  })).json();
  assert.equal(cancelled.data.cancel_reason, 'Left before being seen');
});

test('walk-in/booking requires the same details WhatsApp collects, and saves them to the profile', async () => {
  const patient = (await (await call('POST', '/api/v1/staff/patients', { body: { name: 'Zola Mkhize', phone: '0761112222' } })).json()).data;
  const walkIn = body => call('POST', '/api/v1/staff/walk-ins', { body: { patient_id: patient.id, ...body } });
  const errorOf = async res => (await res.json()).error;

  assert.match(await errorOf(await walkIn({ ...VISIT, payment_method: undefined })), /cash or medical aid/);
  assert.match(await errorOf(await walkIn({ ...VISIT, id_number: undefined })), /ID or passport/);
  assert.match(await errorOf(await walkIn({ ...VISIT, id_number: '8803150123081' })), /valid South African ID/); // bad checksum
  assert.match(await errorOf(await walkIn({ ...VISIT, reason_for_visit: ' ' })), /reason/);
  assert.match(await errorOf(await walkIn({ ...VISIT, payment_method: 'medical_aid', membership_number: 'X1' })), /medical aid/);
  assert.match(await errorOf(await walkIn({ ...VISIT, payment_method: 'medical_aid', medical_aid: 'GEMS', membership_number: 'abcd' })), /membership number/);

  const res = await walkIn({
    ...VISIT, id_number: 'a1234567', payment_method: 'medical_aid', medical_aid: 'GEMS', medical_plan: 'Emerald', membership_number: 'G1234567',
  });
  assert.equal(res.status, 200);
  const saved = (await db.collection('patients').doc(patient.id).get()).data();
  assert.equal(saved.id_number, 'A1234567'); // passport, normalised
  assert.equal(saved.medical_aid, 'GEMS');
  assert.equal(saved.membership_number, 'G1234567');

  // Next visit: ID already on file, so it needn't be re-entered.
  const again = await walkIn({ payment_method: 'cash', reason_for_visit: 'Follow-up' });
  assert.equal(again.status, 200);
});
