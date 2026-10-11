'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const express = require('express');
const { createFakeFirestore } = require('./fakeFirestore');
const clinical = require('../modules/clinical');
const booking = require('../modules/booking');
const identity = require('../modules/identity');
const { requireRole } = require('../middleware/auth');
const { createClinicalRouter } = require('../modules/clinical/router');

const doctor = { uid: 'u-doc', name: 'doctor@clinic.co.za', roles: ['doctor'] };

async function arrivedPatient(db, phone = '0821234567', name = 'Sipho Mtika') {
  const patient = await identity.getOrCreatePatientByPhone(db, phone, { name });
  const apt = await booking.createWalkIn(db, {
    phone: patient.phone, patientId: patient.id, patientName: name, reasonForVisit: 'Sore throat',
  });
  return { patient, apt };
}

const aptStatus = async (db, id) => (await db.collection('appointments').doc(id).get()).data();
const auditActions = async db => (await db.collection('audit_log').get()).docs.map(d => d.data().action);

test('cleanDiagnoses validates ICD-10 codes and keeps exactly one primary', () => {
  const out = clinical.cleanDiagnoses([
    { code: 'j06.9', description: 'URTI' },
    { code: 'I10', description: 'Hypertension', primary: true },
    { code: '', description: '' },
  ]);
  assert.deepEqual(out.map(d => [d.code, d.primary]), [['J06.9', false], ['I10', true]]);
  assert.deepEqual(clinical.cleanDiagnoses([{ description: 'Free text only' }])[0].primary, true);
  assert.throws(() => clinical.cleanDiagnoses([{ code: 'XYZ', description: 'bad' }]), err => err.code === 'INVALID_INPUT');
});

test('starting a consultation moves the visit to in_consultation, and starting again resumes the same one', async () => {
  const db = createFakeFirestore();
  const { patient, apt } = await arrivedPatient(db);

  const c = await clinical.startConsultation(db, { appointmentId: apt.id, doctor });
  assert.equal(c.status, 'draft');
  assert.equal(c.patient_id, patient.id);
  assert.equal(c.presenting_complaint, 'Sore throat'); // prefilled from the booking
  assert.equal(c.resumed, false);

  const after = await aptStatus(db, apt.id);
  assert.equal(after.status, 'in_consultation');
  assert.equal(after.consultation_id, c.id);

  const again = await clinical.startConsultation(db, { appointmentId: apt.id, doctor });
  assert.equal(again.id, c.id);
  assert.equal(again.resumed, true);
  assert.deepEqual(await auditActions(db), ['consultation.start']);
});

test('starting for a patient with no appointment creates a walk-in visit first', async () => {
  const db = createFakeFirestore();
  const patient = await identity.getOrCreatePatientByPhone(db, '0821234567', { name: 'Ad Hoc' });
  const c = await clinical.startConsultation(db, { patientId: patient.id, doctor });
  const apt = await aptStatus(db, c.appointment_id);
  assert.equal(apt.walk_in, true);
  assert.equal(apt.status, 'in_consultation');
});

test('an old appointment without patient_id gets one resolved when the consultation starts', async () => {
  const db = createFakeFirestore();
  await db.collection('appointments').doc('old').set({ phone: '27831234567', patient_name: 'Legacy', status: 'confirmed', date: '2026-10-12', time: '09:00' });
  const c = await clinical.startConsultation(db, { appointmentId: 'old', doctor });
  assert.ok(c.patient_id);
  assert.equal((await aptStatus(db, 'old')).patient_id, c.patient_id);
});

test('cannot start a consultation for a cancelled or rejected visit', async () => {
  const db = createFakeFirestore();
  const { apt } = await arrivedPatient(db);
  await booking.setVisitStatus(db, apt.id, 'cancelled');
  await assert.rejects(clinical.startConsultation(db, { appointmentId: apt.id, doctor }), err => err.code === 'INVALID_STATE');
});

test('draft updates are sanitised: unknown fields ignored, vitals numeric, prescriptions need a medicine', async () => {
  const db = createFakeFirestore();
  const { apt } = await arrivedPatient(db);
  const c = await clinical.startConsultation(db, { appointmentId: apt.id, doctor });

  const updated = await clinical.updateConsultation(db, c.id, {
    vitals: { bp_systolic: '128', bp_diastolic: 82, temperature: 'abc' },
    examination: '  Inflamed tonsils  ',
    prescriptions: [{ medicine: 'Amoxicillin 500mg', dose: '1 cap', frequency: 'tds', duration: '5 days' }, { dose: 'orphan' }],
    status: 'final', patient_id: 'P-999999', amendments: ['sneaky'],
  });
  assert.equal(updated.vitals.bp_systolic, 128);
  assert.equal(updated.vitals.temperature, null);
  assert.equal(updated.examination, 'Inflamed tonsils');
  assert.equal(updated.prescriptions.length, 1);
  assert.equal(updated.status, 'draft');
  assert.notEqual(updated.patient_id, 'P-999999');
  assert.deepEqual(updated.amendments, []);

  await assert.rejects(
    clinical.updateConsultation(db, c.id, { sick_note: { from: '2026-10-12', to: '2026-10-10' } }),
    err => err.code === 'INVALID_INPUT',
  );
});

test('finalise requires a diagnosis, completes the visit, then locks the note to amendments only', async () => {
  const db = createFakeFirestore();
  const { apt } = await arrivedPatient(db);
  const c = await clinical.startConsultation(db, { appointmentId: apt.id, doctor });

  await assert.rejects(clinical.finaliseConsultation(db, c.id, { doctor }), err => err.code === 'INVALID_INPUT');

  // A half-filled sick note saves fine as a draft but blocks finalising.
  await clinical.updateConsultation(db, c.id, {
    diagnoses: [{ code: 'J03.9', description: 'Acute tonsillitis' }], sick_note: { from: '2026-10-12' },
  });
  await assert.rejects(clinical.finaliseConsultation(db, c.id, { doctor }), err => /sick note/i.test(err.message));
  await clinical.updateConsultation(db, c.id, { sick_note: { from: '2026-10-12', to: '2026-10-14' } });
  const final = await clinical.finaliseConsultation(db, c.id, { doctor });
  assert.equal(final.status, 'final');
  assert.equal((await aptStatus(db, apt.id)).status, 'completed');

  await assert.rejects(clinical.updateConsultation(db, c.id, { plan: 'changed' }), err => err.code === 'INVALID_STATE');
  await assert.rejects(clinical.discardConsultation(db, c.id, { doctor }), err => err.code === 'INVALID_STATE');

  const amended = await clinical.addAmendment(db, c.id, 'Penicillin allergy reported after visit', { doctor });
  assert.equal(amended.amendments.length, 1);
  assert.equal(amended.amendments[0].by, doctor.name);
  assert.deepEqual(await auditActions(db), ['consultation.start', 'consultation.finalise', 'consultation.amend']);
});

test('discarding a draft deletes it and returns the patient to the waiting room', async () => {
  const db = createFakeFirestore();
  const { apt } = await arrivedPatient(db);
  const c = await clinical.startConsultation(db, { appointmentId: apt.id, doctor });
  await assert.rejects(clinical.addAmendment(db, c.id, 'x', { doctor }), err => err.code === 'INVALID_STATE');
  await clinical.discardConsultation(db, c.id, { doctor });
  await assert.rejects(clinical.getConsultation(db, c.id), err => err.code === 'NOT_FOUND');
  const after = await aptStatus(db, apt.id);
  assert.equal(after.status, 'arrived');
  assert.equal(after.consultation_id, null);
});

test('patient history returns profile + consultations newest first, without credentials, and is audited', async () => {
  const db = createFakeFirestore();
  const { patient, apt } = await arrivedPatient(db);
  const first = await clinical.startConsultation(db, { appointmentId: apt.id, doctor, now: new Date('2026-10-01T08:00:00Z') });
  const second = await clinical.startConsultation(db, { patientId: patient.id, doctor, now: new Date('2026-10-10T08:00:00Z') });

  await clinical.updateClinicalProfile(db, patient.id, { allergies: ['Penicillin', '  '], chronic_conditions: ['Hypertension'] }, { doctor });
  const h = await clinical.getPatientHistory(db, patient.id, { doctor });
  assert.deepEqual(h.consultations.map(c => c.id), [second.id, first.id]);
  assert.deepEqual(h.profile.allergies, ['Penicillin']);
  assert.equal(h.patient.password_hash, undefined);
  assert.ok((await auditActions(db)).includes('patient.history.view'));

  // A partial update leaves other lists alone.
  const p = await clinical.updateClinicalProfile(db, patient.id, { current_medications: ['Amlodipine 5mg'] }, { doctor });
  assert.deepEqual(p.allergies, ['Penicillin']);
});

// ── HTTP: only the doctor gets in ───────────────────────────────────────

let server, baseUrl, httpDb;
before(async () => {
  httpDb = createFakeFirestore();
  const verifyIdToken = async t => ({
    'doctor-token': { uid: 'u-doc', email: 'doctor@clinic.co.za', doctor: true },
    'admin-token':  { uid: 'u-admin', email: 'reception@clinic.co.za', admin: true },
  }[t] || Promise.reject(new Error('bad')));
  const app = express();
  app.use(express.json());
  app.use('/api/v1/clinical', requireRole(['doctor'], { verifyIdToken, staticToken: 'machine-token' }), createClinicalRouter(httpDb));
  server = http.createServer(app);
  await new Promise(resolve => server.listen(0, resolve));
  baseUrl = `http://localhost:${server.address().port}`;
});
after(() => { server.closeAllConnections(); server.close(); });

const call = (method, path, token, body) => fetch(`${baseUrl}${path}`, {
  method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
  body: body ? JSON.stringify(body) : undefined,
});

test('clinical API: front desk and the machine token are refused; doctor runs a full consultation', async () => {
  const { apt } = await arrivedPatient(httpDb);
  assert.equal((await call('POST', '/api/v1/clinical/consultations', 'admin-token', { appointment_id: apt.id })).status, 403);
  assert.equal((await call('POST', '/api/v1/clinical/consultations', 'machine-token', { appointment_id: apt.id })).status, 401);

  const started = await (await call('POST', '/api/v1/clinical/consultations', 'doctor-token', { appointment_id: apt.id })).json();
  const id = started.data.id;
  assert.equal(started.data.doctor_name, 'doctor@clinic.co.za');

  const bad = await call('PATCH', `/api/v1/clinical/consultations/${id}`, 'doctor-token', { diagnoses: [{ code: 'NOPE' }] });
  assert.equal(bad.status, 400);

  await call('PATCH', `/api/v1/clinical/consultations/${id}`, 'doctor-token', { diagnoses: [{ code: 'J02.9', description: 'Acute pharyngitis' }] });
  assert.equal((await call('POST', `/api/v1/clinical/consultations/${id}/finalise`, 'doctor-token')).status, 200);
  assert.equal((await call('POST', `/api/v1/clinical/consultations/${id}/finalise`, 'doctor-token')).status, 409);
  assert.equal((await call('GET', '/api/v1/clinical/consultations/missing', 'doctor-token')).status, 404);
});
