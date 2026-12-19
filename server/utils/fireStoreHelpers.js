const admin = require('firebase-admin');

async function getOrCreateConversation(db, phone) {
  const ref  = db.collection('patient_conversations').doc(phone);
  const snap = await ref.get();
  if (snap.exists) return { id: snap.id, ...snap.data() };

  const data = {
    phone,
    current_state:   'initial',
    collected_data:  {},
    last_message_at: admin.firestore.FieldValue.serverTimestamp(),
  };
  await ref.set(data);
  const fresh = await ref.get();
  return { id: fresh.id, ...fresh.data() };
}

async function updateConversationState(db, phone, state, collectedData = null) {
  const updates = {
    current_state:   state,
    last_message_at: admin.firestore.FieldValue.serverTimestamp(),
  };
  if (collectedData) updates.collected_data = collectedData;
  await db.collection('patient_conversations').doc(phone).update(updates);
}

async function createAppointment(db, { phone, patient_id, patient_name, date, time, payment_method, medical_aid, medical_plan, membership_number, id_number, reason_for_visit, service_id }) {
  const ref = await db.collection('appointments').add({
    phone,
    patient_id:        patient_id || null, // canonical identity (Phase 0 §3) — phone stays too, unchanged, for backward compat
    patient_name,
    date,
    time,
    status:            'pending_approval',
    payment_method,
    medical_aid:       medical_aid || null,
    medical_plan:      medical_plan || null,
    membership_number: membership_number || null,
    id_number:         id_number || null,
    reason_for_visit:  reason_for_visit || null,
    service_id:        service_id || null,
    created_at:        admin.firestore.FieldValue.serverTimestamp(),
    approved_by:       null,
    approved_at:       null,
  });
  return { id: ref.id };
}

async function getAvailableSlots(db, date) {
  const snap = await db.collection('time_slots')
    .where('date', '==', date)
    .where('status', '==', 'available')
    .orderBy('time', 'asc')
    .get();
  return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
}

async function getAvailableDates(db) {
  const todayStr = new Date().toISOString().split('T')[0];

  const snap = await db.collection('time_slots')
    .where('status', '==', 'available')
    .get();

  const dateSet = new Set();
  snap.docs.forEach(doc => {
    const { date } = doc.data();
    if (date > todayStr) dateSet.add(date);
  });

  return [...dateSet]
    .sort()
    .filter(d => {
      const day = new Date(d + 'T00:00:00').getDay();
      return day !== 0 && day !== 6; // weekdays only
    })
    .slice(0, 7);
}

async function getBookedSlots(db) {
  const snap = await db.collection('appointments')
    // Kept in step with ACTIVE_STATUSES in modules/booking — a booking stays
    // "taken" after check-in, not just while pending/confirmed.
    .where('status', 'in', ['pending_approval', 'confirmed', 'arrived', 'ready', 'in_consultation', 'completed'])
    .get();

  const result = {};
  snap.docs.forEach(doc => {
    const { date, time, walk_in } = doc.data();
    // Walk-ins carry their arrival time, not a slot — a walk-in at 10:00
    // mustn't grey out the bookable 10:00 slot on the website.
    if (date && time && !walk_in) {
      if (!result[date]) result[date] = [];
      if (!result[date].includes(time)) result[date].push(time);
    }
  });
  return result;
}

async function markSlotPending(db, slotId, phone) {
  await db.collection('time_slots').doc(slotId).update({
    status:          'pending',
    booked_by_phone: phone,
    booked_at:       admin.firestore.FieldValue.serverTimestamp(),
  });
}

async function markSlotConfirmed(db, slotId) {
  await db.collection('time_slots').doc(slotId).update({ status: 'confirmed' });
}

async function markSlotAvailable(db, slotId) {
  await db.collection('time_slots').doc(slotId).update({
    status:          'available',
    booked_by_phone: null,
    booked_at:       null,
  });
}

async function getServices(db) {
  const snap = await db.collection('services').orderBy('name', 'asc').get();
  return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
}

async function getMedicalAids(db) {
  const snap = await db.collection('medical_aids').orderBy('name', 'asc').get();
  return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
}

function getNextSevenDays() {
  const today = new Date();
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    return d.toISOString().split('T')[0];
  });
}

async function getTodayAppointments(db) {
  const today = new Date().toISOString().split('T')[0];
  const snap = await db.collection('appointments')
    .where('date', '==', today)
    .where('status', 'in', ['confirmed', 'pending_approval'])
    .orderBy('time', 'asc')
    .get();
  return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
}

async function getTomorrowAppointments(db) {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const tomorrow = d.toISOString().split('T')[0];
  const snap = await db.collection('appointments')
    .where('date', '==', tomorrow)
    .where('status', '==', 'confirmed')
    .orderBy('time', 'asc')
    .get();
  return snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
}

module.exports = {
  getOrCreateConversation,
  updateConversationState,
  createAppointment,
  getAvailableSlots,
  getAvailableDates,
  getBookedSlots,
  markSlotPending,
  markSlotConfirmed,
  markSlotAvailable,
  getServices,
  getMedicalAids,
  getNextSevenDays,
  getTodayAppointments,
  getTomorrowAppointments,
};
