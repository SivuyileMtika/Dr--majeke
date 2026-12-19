#!/usr/bin/env node
'use strict';

// Local demo of the practice dashboard — no Firebase project, no WhatsApp,
// no production data. Runs the REAL staff/clinical routers and modules
// against the in-memory fake Firestore used by the tests, seeded with a
// sample day, and accepts two fixed tokens instead of Firebase logins:
//   Bearer demo-admin   -> front desk
//   Bearer demo-doctor  -> doctor
// Everything resets when the process stops.
//
// Usage (two terminals):
//   node server/scripts/demo-server.js                    # API on :4000
//   cd client && REACT_APP_DEMO=true REACT_APP_API_URL=http://localhost:4000 npm start

const express = require('express');
const cors = require('cors');
const { createFakeFirestore } = require('../test/fakeFirestore');
const { requireRole } = require('../middleware/auth');
const { createStaffRouter } = require('../modules/staff');
const { createClinicalRouter } = require('../modules/clinical/router');
const { seedMedicalAids } = require('../utils/seeding');
const identity = require('../modules/identity');
const booking = require('../modules/booking');
const clinical = require('../modules/clinical');

const PORT = process.env.DEMO_PORT || 4000;
const TOKENS = {
  'demo-admin':  { uid: 'demo-admin', email: 'reception@demo.practice', admin: true },
  'demo-doctor': { uid: 'demo-doctor', email: 'dr.majeke@demo.practice', doctor: true },
};
const verifyIdToken = async token => {
  if (!TOKENS[token]) throw new Error('unknown demo token');
  return TOKENS[token];
};

const pad = n => String(n).padStart(2, '0');
const dayOffset = n => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return booking.clinicNow(d).date;
};
const minutesAgo = m => new Date(Date.now() - m * 60000);

async function seed(db) {
  await seedMedicalAids(db);

  // Hourly slots 08:00-16:00, today and the next 10 days.
  for (let d = 0; d <= 10; d++) {
    for (let h = 8; h < 17; h++) {
      await db.collection('time_slots').add({ date: dayOffset(d), time: `${pad(h)}:00`, duration_minutes: 60, status: 'available', booked_by_phone: null, booked_at: null });
    }
  }

  const mk = async (phone, name, extra = {}) => {
    const p = await identity.getOrCreatePatientByPhone(db, phone, { name, source: 'front_desk' });
    return Object.keys(extra).length ? identity.updatePatientProfile(db, p.id, extra) : p;
  };
  const nomsa   = await mk('0721112222', 'Nomsa Gqoli', { id_number: '8803150123080', medical_aid: 'GEMS', medical_plan: 'Emerald', membership_number: 'G1234567' });
  const sipho   = await mk('0821234567', 'Sipho Mtika', { id_number: '7501015800089' });
  const thandi  = await mk('0831234567', 'Thandi Mbeki');
  const lwazi   = await mk('0841234567', 'Lwazi Ndlovu', { medical_aid: 'Discovery Health', medical_plan: 'Classic', membership_number: 'D998877' });
  const ayanda  = await mk('0851234567', 'Ayanda Zulu');
  await mk('0861234567', 'Bongani Sithole');
  const nameless = await identity.getOrCreatePatientByPhone(db, '0871234567', { source: 'whatsapp' });

  const visit = (p, date, time, extra = {}) => booking.createBooking(db, {
    phone: p.phone, patientId: p.id, patientName: p.name, date, time,
    paymentMethod: p.medical_aid ? 'medical_aid' : 'cash', medicalAid: p.medical_aid,
    medicalPlan: p.medical_plan, membershipNumber: p.membership_number, idNumber: p.id_number,
    ...extra,
  });

  // Sipho: a finalised consultation from three weeks ago, so the doctor
  // sees a history panel.
  await db.collection('time_slots').add({ date: dayOffset(-21), time: '10:00', duration_minutes: 60, status: 'available' });
  const past =await visit(sipho, dayOffset(-21), '10:00', { status: 'confirmed', source: 'whatsapp', reasonForVisit: 'High blood pressure check' });
  await booking.setVisitStatus(db, past.id, 'arrived', { by: 'reception@demo.practice' });
  await booking.setVisitStatus(db, past.id, 'ready', { by: 'reception@demo.practice' });
  const pc = await clinical.startConsultation(db, { appointmentId: past.id, doctor: { uid: 'demo-doctor', name: 'dr.majeke@demo.practice' }, now: new Date(Date.now() - 21 * 864e5) });
  await clinical.updateConsultation(db, pc.id, {
    vitals: { bp_systolic: 158, bp_diastolic: 96, pulse: 82, weight_kg: 91, height_cm: 176 },
    presenting_complaint: 'Routine BP check, occasional headaches',
    examination: 'Well. BP 158/96 repeated 152/94. Heart sounds normal.',
    diagnoses: [{ code: 'I10', description: 'Essential (primary) hypertension', primary: true }],
    plan: 'Start amlodipine. Lifestyle advice: salt, exercise. Review in 3 weeks.',
    prescriptions: [{ medicine: 'Amlodipine 5mg', dose: '1 tab', frequency: 'daily', duration: '30 days', quantity: '30' }],
    follow_up: { date: dayOffset(0), note: 'BP review' },
  });
  await clinical.finaliseConsultation(db, pc.id, { doctor: { uid: 'demo-doctor', name: 'dr.majeke@demo.practice' }, now: new Date(Date.now() - 21 * 864e5) });
  await clinical.updateClinicalProfile(db, sipho.id, { allergies: ['Penicillin'], chronic_conditions: ['Hypertension'], current_medications: ['Amlodipine 5mg daily'] }, { doctor: { name: 'dr.majeke@demo.practice' } });

  // Today
  const a1 = await visit(sipho, dayOffset(0), '09:00', { status: 'confirmed', source: 'whatsapp', reasonForVisit: 'BP review' });
  await booking.setVisitStatus(db, a1.id, 'arrived', { by: 'reception@demo.practice', now: minutesAgo(25) });
  // Reception has sent Sipho through, so the doctor sees him.
  await booking.setVisitStatus(db, a1.id, 'ready', { by: 'reception@demo.practice', now: minutesAgo(4) });
  await booking.createWalkIn(db, { phone: ayanda.phone, patientId: ayanda.id, patientName: ayanda.name, reasonForVisit: 'Sore throat and fever', createdBy: 'reception@demo.practice', now: minutesAgo(12) });
  await visit(nomsa, dayOffset(0), '11:00', { status: 'confirmed', source: 'front_desk', approvedBy: 'reception@demo.practice', reasonForVisit: 'Repeat script' });
  await visit(lwazi, dayOffset(0), '14:00', { status: 'confirmed', source: 'website', reasonForVisit: 'Lower back pain' });

  // Waiting for reception's approval (WhatsApp / website requests)
  await visit(thandi, dayOffset(1), '09:00', { source: 'whatsapp', reasonForVisit: 'Rash on arms' });
  await visit(nameless, dayOffset(2), '10:00', { source: 'whatsapp', patientName: 'Unknown (WhatsApp)' }).catch(() => {});
}

// Firestore sentinels (serverTimestamp) don't survive JSON; the dashboard
// only needs something date-like for created_at/approved_at.
function serialisable(apt) {
  const out = { ...apt };
  for (const k of ['created_at', 'approved_at']) {
    if (out[k] && typeof out[k] === 'object') out[k] = out._seeded_at;
  }
  delete out._seeded_at;
  return out;
}

async function main() {
  const db = createFakeFirestore();
  await seed(db);

  // Stamp a real time on every appointment so "Submitted" shows sensibly.
  const now = new Date().toISOString();
  for (const doc of (await db.collection('appointments').get()).docs) {
    await doc.ref.update({ _seeded_at: doc.data().arrived_at || now });
  }

  const app = express();
  app.use(cors({ origin: true }));
  app.use(express.json());

  const staff = requireRole(['doctor', 'admin'], { verifyIdToken });
  const frontDesk = requireRole(['admin', 'doctor'], { verifyIdToken });
  const doctor = requireRole(['doctor'], { verifyIdToken });

  app.use('/api/v1/staff', staff, createStaffRouter(db));
  app.use('/api/v1/clinical', doctor, createClinicalRouter(db));

  app.get('/medical-aids', async (req, res) => {
    const snap = await db.collection('medical_aids').orderBy('name').get();
    res.json({ success: true, data: snap.docs.map(d => ({ id: d.id, ...d.data() })) });
  });

  // Same contract as the real /confirm-appointment, minus WhatsApp/Calendar.
  app.post('/confirm-appointment', frontDesk, async (req, res) => {
    const { appointmentId, confirm, rejectionReason } = req.body || {};
    try {
      const fn = confirm ? booking.approveBooking : booking.rejectBooking;
      await fn(db, appointmentId, { doctorName: req.staff.name, rejectionReason });
      res.json({ success: true, status: confirm ? 'confirmed' : 'rejected' });
    } catch (err) {
      res.status(400).json({ success: false, error: err.message });
    }
  });

  // Stands in for the dashboard's Firestore listener (the client polls it).
  app.get('/demo/appointments', staff, async (req, res) => {
    let q = db.collection('appointments');
    if (req.query.date) q = q.where('date', '==', req.query.date);
    const snap = await q.get();
    const now = new Date().toISOString();
    const data = snap.docs.map(d => {
      const apt = { id: d.id, ...d.data() };
      if (!apt._seeded_at) apt._seeded_at = now; // created during the demo
      return serialisable(apt);
    }).sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
    res.json({ success: true, data });
  });

  app.listen(PORT, () => console.log(`Demo API on http://localhost:${PORT} (in-memory, resets on restart)`));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
