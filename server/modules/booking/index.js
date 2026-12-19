'use strict';

// Booking Module — owns appointment business logic (Phase 0 §7/§8):
// availability, creation, approval, rejection, conflict prevention.
// WhatsApp and the website are channels; both call createBooking() here
// instead of each doing their own (previously inconsistent) reservation
// logic — see createBooking's doc comment for the bug this fixes.

const admin = require('firebase-admin');
const {
  getAvailableDates,
  getAvailableSlots,
  getBookedSlots,
} = require('../../utils/fireStoreHelpers');

// Practice-local date/time. The server runs in UTC on Railway, so
// new Date().toISOString() would put a walk-in arriving at 01:30 SAST on
// the previous day; walk-ins are stamped with the clinic's own clock.
const CLINIC_TZ = 'Africa/Johannesburg';

function clinicNow(now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: CLINIC_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(now).map(p => [p.type, p.value])
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

// Visit lifecycle, shared by every channel:
//   pending_approval -> confirmed -> arrived -> ready -> in_consultation -> completed
// plus the terminal side-exits rejected / cancelled / no_show. Walk-ins
// start at `arrived` (in the waiting room). `ready` means reception has
// sent the patient to the doctor — the doctor only ever sees and starts
// `ready` patients. in_consultation/completed belong to the doctor's
// consultation flow; front desk only moves visits between the statuses
// below (ready -> arrived takes a patient back to the waiting room).
const FRONT_DESK_TRANSITIONS = {
  arrived:   ['pending_approval', 'confirmed', 'ready'],
  ready:     ['arrived'],
  no_show:   ['pending_approval', 'confirmed'],
  cancelled: ['pending_approval', 'confirmed', 'arrived', 'ready'],
};

// Appointment statuses that still occupy their time slot.
const ACTIVE_STATUSES = ['pending_approval', 'confirmed', 'arrived', 'ready', 'in_consultation', 'completed'];

class BookingError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'BookingError';
    this.code = code;
  }
}

// Reserves a specific date/time slot and creates the appointment in one
// transaction. Previously, the website's /book endpoint never touched
// time_slots at all (only checked for a *confirmed* appointment at the
// same time), while WhatsApp relied on a slot ID captured possibly minutes
// earlier at time-selection, never re-verified at booking time — so a
// website booking and a WhatsApp booking for the same slot weren't safely
// mutually exclusive. This looks up the slot fresh and locks it inside the
// transaction, so whichever caller's transaction commits first wins and
// the other gets SLOT_UNAVAILABLE, regardless of channel or timing.
async function createBooking(db, {
  phone, patientId, patientName, email, date, time,
  paymentMethod, medicalAid, medicalPlan, membershipNumber,
  idNumber, reasonForVisit, source,
  status = 'pending_approval', approvedBy,
}) {
  if (!phone || !patientName || !date || !time) {
    throw new BookingError('INVALID_INPUT', 'phone, patientName, date and time are required');
  }
  // Patient-initiated channels (WhatsApp/website) wait for approval; staff
  // booking on a patient's behalf at the front desk are the approval.
  if (status !== 'pending_approval' && status !== 'confirmed') {
    throw new BookingError('INVALID_INPUT', `Cannot create a booking with status "${status}"`);
  }
  const confirmed = status === 'confirmed';

  const slotsCol = db.collection('time_slots');
  const appointmentsCol = db.collection('appointments');

  return db.runTransaction(async (txn) => {
    // Firestore transactions can only read specific documents (via
    // ref.get()), not run a fresh query - so find the candidate slot with
    // a normal query first, then lock *that exact document* inside the
    // transaction. If someone else claimed it between the query and here,
    // the status check below (which the transaction serializes against
    // any concurrent writer) catches it.
    const candidateSnap = await slotsCol.where('date', '==', date).where('time', '==', time).limit(1).get();
    if (candidateSnap.empty) {
      throw new BookingError('SLOT_UNAVAILABLE', `No slot exists for ${date} ${time}`);
    }
    const slotRef = candidateSnap.docs[0].ref;
    const slotSnap = await txn.get(slotRef);
    if (!slotSnap.exists || slotSnap.data().status !== 'available') {
      throw new BookingError('SLOT_UNAVAILABLE', `The ${time} slot on ${date} is no longer available`);
    }

    const appointmentRef = appointmentsCol.doc();
    const appointmentData = {
      phone,
      patient_id:        patientId || null,
      patient_name:      patientName,
      email:              email || null,
      date,
      time,
      status,
      payment_method:    paymentMethod || 'cash',
      medical_aid:       medicalAid || null,
      medical_plan:      medicalPlan || null,
      membership_number: membershipNumber || null,
      id_number:         idNumber || null,
      reason_for_visit:  reasonForVisit || null,
      source:            source || 'whatsapp',
      created_at:        admin.firestore.FieldValue.serverTimestamp(),
      approved_by:       confirmed ? (approvedBy || 'Front desk') : null,
      approved_at:       confirmed ? admin.firestore.FieldValue.serverTimestamp() : null,
    };

    txn.update(slotRef, {
      status:          confirmed ? 'confirmed' : 'pending',
      booked_by_phone: phone,
      booked_at:       admin.firestore.FieldValue.serverTimestamp(),
    });
    txn.set(appointmentRef, appointmentData);

    return { id: appointmentRef.id, ...appointmentData };
  });
}

// Shared by approve/reject — updates the appointment's status and releases
// or confirms the underlying time_slots doc to match.
async function setBookingStatus(db, appointmentId, { confirm, doctorName, rejectionReason }) {
  const apptRef = db.collection('appointments').doc(appointmentId);
  const snap = await apptRef.get();
  if (!snap.exists) throw new BookingError('NOT_FOUND', 'Appointment not found');
  const apt = snap.data();

  const status = confirm ? 'confirmed' : 'rejected';
  const update = {
    status,
    approved_by: doctorName || 'Doctor',
    approved_at: admin.firestore.FieldValue.serverTimestamp(),
  };
  if (!confirm && rejectionReason && rejectionReason.trim()) {
    update.rejection_reason = rejectionReason.trim();
  }
  await apptRef.update(update);

  const slotSnap = await db.collection('time_slots')
    .where('date', '==', apt.date)
    .where('time', '==', apt.time)
    .limit(1).get();
  if (!slotSnap.empty) {
    if (confirm) {
      await slotSnap.docs[0].ref.update({ status: 'confirmed' });
    } else {
      await slotSnap.docs[0].ref.update({ status: 'available', booked_by_phone: null, booked_at: null });
    }
  }

  return { id: appointmentId, ...apt, ...update, status };
}

function approveBooking(db, appointmentId, opts = {}) {
  return setBookingStatus(db, appointmentId, { ...opts, confirm: true });
}

function rejectBooking(db, appointmentId, opts = {}) {
  return setBookingStatus(db, appointmentId, { ...opts, confirm: false });
}

// A patient who turns up without a booking. Goes straight into today's
// queue as `arrived`; never touches time_slots, since a walk-in waits in
// the queue rather than taking a bookable slot away from someone else.
// `time` is the arrival time so the queue sorts naturally alongside
// booked patients.
async function createWalkIn(db, {
  phone, patientId, patientName, reasonForVisit,
  paymentMethod, medicalAid, medicalPlan, membershipNumber, idNumber,
  createdBy, now,
}) {
  if (!phone || !patientName) {
    throw new BookingError('INVALID_INPUT', 'phone and patientName are required');
  }
  const { date, time } = clinicNow(now);
  const at = (now || new Date()).toISOString();
  const by = createdBy || 'Front desk';

  const ref = db.collection('appointments').doc();
  const data = {
    phone,
    patient_id:        patientId || null,
    patient_name:      patientName,
    email:             null,
    date,
    time,
    status:            'arrived',
    walk_in:           true,
    payment_method:    paymentMethod || 'cash',
    medical_aid:       medicalAid || null,
    medical_plan:      medicalPlan || null,
    membership_number: membershipNumber || null,
    id_number:         idNumber || null,
    reason_for_visit:  reasonForVisit || null,
    source:            'walk_in',
    created_at:        admin.firestore.FieldValue.serverTimestamp(),
    approved_by:       by,
    approved_at:       admin.firestore.FieldValue.serverTimestamp(),
    arrived_at:        at,
    status_history:    [{ status: 'arrived', at, by }],
  };
  await ref.set(data);
  return { id: ref.id, ...data };
}

// Front-desk status changes: check a booked patient in, mark a no-show, or
// cancel. Cancelling a slot-backed booking frees the slot for rebooking;
// a no-show keeps it (the time has passed, there's nothing to give back).
async function setVisitStatus(db, appointmentId, status, { by, reason, now } = {}) {
  const allowedFrom = FRONT_DESK_TRANSITIONS[status];
  if (!allowedFrom) throw new BookingError('INVALID_INPUT', `Unknown status "${status}"`);

  const apptRef = db.collection('appointments').doc(appointmentId);
  const at = (now || new Date()).toISOString();
  const actor = by || 'Front desk';

  return db.runTransaction(async (txn) => {
    const snap = await txn.get(apptRef);
    if (!snap.exists) throw new BookingError('NOT_FOUND', 'Appointment not found');
    const apt = snap.data();
    if (!allowedFrom.includes(apt.status)) {
      throw new BookingError('INVALID_TRANSITION', `Cannot mark a ${apt.status} appointment as ${status}`);
    }

    // Same query-then-lock pattern as createBooking.
    let slotRef = null;
    if (!apt.walk_in) {
      const slotSnap = await db.collection('time_slots')
        .where('date', '==', apt.date).where('time', '==', apt.time).limit(1).get();
      if (!slotSnap.empty) {
        slotRef = slotSnap.docs[0].ref;
        await txn.get(slotRef);
      }
    }

    const update = {
      status,
      status_history: [...(apt.status_history || []), { status, at, by: actor, ...(reason ? { reason } : {}) }],
    };
    if (status === 'ready') {
      update.assigned_at = at;
      update.assigned_by = actor;
    }
    if (status === 'arrived' && apt.status === 'ready') {
      update.assigned_at = null; // sent back to the waiting room; keeps original arrived_at
    } else if (status === 'arrived') {
      update.arrived_at = at;
      // Checking in a still-pending request implicitly approves it.
      if (apt.status === 'pending_approval') {
        update.approved_by = actor;
        update.approved_at = admin.firestore.FieldValue.serverTimestamp();
      }
    }
    if (status === 'cancelled' && reason) update.cancel_reason = reason;

    txn.update(apptRef, update);
    if (slotRef) {
      if (status === 'cancelled') {
        txn.update(slotRef, { status: 'available', booked_by_phone: null, booked_at: null });
      } else if (status === 'arrived') {
        txn.update(slotRef, { status: 'confirmed' });
      }
    }

    return { id: appointmentId, ...apt, ...update };
  });
}

module.exports = {
  CLINIC_TZ,
  ACTIVE_STATUSES,
  clinicNow,
  BookingError,
  getAvailableDates,
  getAvailableSlots,
  getBookedSlots,
  createBooking,
  approveBooking,
  rejectBooking,
  createWalkIn,
  setVisitStatus,
};
