'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createFakeFirestore } = require('./fakeFirestore');
const booking = require('../modules/booking');

async function seedSlot(db, date, time, status = 'available') {
  const ref = await db.collection('time_slots').add({ date, time, status, booked_by_phone: null, booked_at: null });
  return ref.id;
}

async function slotStatus(db, id) {
  return (await db.collection('time_slots').doc(id).get()).data().status;
}

const base = { phone: '+27821234567', patientId: 'P-000001', patientName: 'Sipho Mtika' };

test('clinicNow reports Africa/Johannesburg date and time, not UTC', () => {
  assert.deepEqual(booking.clinicNow(new Date('2026-10-11T23:30:00Z')), { date: '2026-10-12', time: '01:30' });
  assert.deepEqual(booking.clinicNow(new Date('2026-10-12T07:05:00Z')), { date: '2026-10-12', time: '09:05' });
});

test('createBooking defaults to pending_approval and marks the slot pending', async () => {
  const db = createFakeFirestore();
  const slotId = await seedSlot(db, '2026-10-13', '09:00');
  const apt = await booking.createBooking(db, { ...base, date: '2026-10-13', time: '09:00' });
  assert.equal(apt.status, 'pending_approval');
  assert.equal(apt.approved_by, null);
  assert.equal(await slotStatus(db, slotId), 'pending');
});

test('createBooking with status confirmed (front desk) confirms the slot and records who approved', async () => {
  const db = createFakeFirestore();
  const slotId = await seedSlot(db, '2026-10-13', '10:00');
  const apt = await booking.createBooking(db, {
    ...base, date: '2026-10-13', time: '10:00', source: 'front_desk', status: 'confirmed', approvedBy: 'reception@clinic.co.za',
  });
  assert.equal(apt.status, 'confirmed');
  assert.equal(apt.source, 'front_desk');
  assert.equal(apt.approved_by, 'reception@clinic.co.za');
  assert.equal(await slotStatus(db, slotId), 'confirmed');
});

test('createBooking rejects a slot that is already taken, and unknown statuses', async () => {
  const db = createFakeFirestore();
  await seedSlot(db, '2026-10-13', '11:00');
  await booking.createBooking(db, { ...base, date: '2026-10-13', time: '11:00', status: 'confirmed' });
  await assert.rejects(
    booking.createBooking(db, { ...base, date: '2026-10-13', time: '11:00' }),
    err => err.code === 'SLOT_UNAVAILABLE',
  );
  await seedSlot(db, '2026-10-13', '12:00');
  await assert.rejects(
    booking.createBooking(db, { ...base, date: '2026-10-13', time: '12:00', status: 'completed' }),
    err => err.code === 'INVALID_INPUT',
  );
});

test('createWalkIn queues the patient as arrived today without touching time_slots', async () => {
  const db = createFakeFirestore();
  const slotId = await seedSlot(db, '2026-10-12', '09:00');
  const apt = await booking.createWalkIn(db, {
    ...base, reasonForVisit: 'Headache', createdBy: 'reception', now: new Date('2026-10-12T07:00:00Z'),
  });
  assert.equal(apt.status, 'arrived');
  assert.equal(apt.walk_in, true);
  assert.equal(apt.source, 'walk_in');
  assert.equal(apt.date, '2026-10-12');
  assert.equal(apt.time, '09:00');
  assert.equal(apt.status_history.length, 1);
  assert.equal(await slotStatus(db, slotId), 'available');
});

test('setVisitStatus: checking in a pending booking approves it and confirms the slot', async () => {
  const db = createFakeFirestore();
  const slotId = await seedSlot(db, '2026-10-13', '09:00');
  const apt = await booking.createBooking(db, { ...base, date: '2026-10-13', time: '09:00' });
  const updated = await booking.setVisitStatus(db, apt.id, 'arrived', { by: 'reception' });
  assert.equal(updated.status, 'arrived');
  assert.equal(updated.approved_by, 'reception');
  assert.ok(updated.arrived_at);
  assert.equal(updated.status_history.at(-1).status, 'arrived');
  assert.equal(await slotStatus(db, slotId), 'confirmed');
});

test('setVisitStatus: cancelling frees the slot; no-show keeps it', async () => {
  const db = createFakeFirestore();
  const slotA = await seedSlot(db, '2026-10-13', '09:00');
  const slotB = await seedSlot(db, '2026-10-13', '10:00');
  const a = await booking.createBooking(db, { ...base, date: '2026-10-13', time: '09:00', status: 'confirmed' });
  const b = await booking.createBooking(db, { ...base, date: '2026-10-13', time: '10:00', status: 'confirmed' });

  const cancelled = await booking.setVisitStatus(db, a.id, 'cancelled', { reason: 'Patient phoned' });
  assert.equal(cancelled.cancel_reason, 'Patient phoned');
  assert.equal(await slotStatus(db, slotA), 'available');

  await booking.setVisitStatus(db, b.id, 'no_show');
  assert.equal(await slotStatus(db, slotB), 'confirmed');
});

test('setVisitStatus: cancelling a walk-in leaves an unrelated slot at the same time alone', async () => {
  const db = createFakeFirestore();
  const slotId = await seedSlot(db, '2026-10-12', '09:00', 'confirmed');
  const walkIn = await booking.createWalkIn(db, { ...base, now: new Date('2026-10-12T07:00:00Z') });
  await booking.setVisitStatus(db, walkIn.id, 'cancelled');
  assert.equal(await slotStatus(db, slotId), 'confirmed');
});

test('send to doctor: arrived -> ready -> back to waiting room keeps the arrival time', async () => {
  const db = createFakeFirestore();
  const walkIn = await booking.createWalkIn(db, { ...base, now: new Date('2026-10-12T07:00:00Z') });
  // A booked patient must be checked in (arrived) before being sent through.
  await seedSlot(db, '2026-10-13', '09:00');
  const booked = await booking.createBooking(db, { ...base, date: '2026-10-13', time: '09:00', status: 'confirmed' });
  await assert.rejects(booking.setVisitStatus(db, booked.id, 'ready'), err => err.code === 'INVALID_TRANSITION');
  const ready = await booking.setVisitStatus(db, walkIn.id, 'ready', { by: 'reception', now: new Date('2026-10-12T07:20:00Z') });
  assert.equal(ready.status, 'ready');
  assert.equal(ready.assigned_by, 'reception');
  assert.equal(ready.assigned_at, '2026-10-12T07:20:00.000Z');
  const back = await booking.setVisitStatus(db, walkIn.id, 'arrived');
  assert.equal(back.assigned_at, null);
  assert.equal(back.arrived_at, walkIn.arrived_at);
});

test('setVisitStatus rejects invalid transitions and unknown statuses', async () => {
  const db = createFakeFirestore();
  await seedSlot(db, '2026-10-13', '09:00');
  const apt = await booking.createBooking(db, { ...base, date: '2026-10-13', time: '09:00', status: 'confirmed' });
  await booking.setVisitStatus(db, apt.id, 'cancelled');
  await assert.rejects(booking.setVisitStatus(db, apt.id, 'arrived'), err => err.code === 'INVALID_TRANSITION');
  await assert.rejects(booking.setVisitStatus(db, apt.id, 'completed'), err => err.code === 'INVALID_INPUT');
  await assert.rejects(booking.setVisitStatus(db, 'nope', 'arrived'), err => err.code === 'NOT_FOUND');
});
