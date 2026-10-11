'use strict';

// Clinical Module — consultation records (Phase B). Doctor-only: every
// route over this module sits behind requireDoctor, and the collections it
// owns are closed to the client SDK entirely in firestore.rules.
//
//   consultations/{id}             one per visit: vitals, notes, ICD-10
//                                  diagnoses, prescriptions, sick note,
//                                  follow-up. draft -> final; a final note
//                                  is never edited, only amended.
//   clinical_profiles/{patient_id} the patient's standing medical
//                                  background (allergies, chronic
//                                  conditions, current medication). Kept
//                                  off the `patients` doc on purpose, since
//                                  front desk reads that.
//   audit_log/{auto}               who viewed/changed which clinical
//                                  record, when (POPIA accountability).
//
// A consultation is always tied to an appointment, so the visit lifecycle
// stays in one place: starting one moves the appointment to
// in_consultation, finalising moves it to completed.

const identity = require('../identity');
const booking = require('../booking');

class ClinicalError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ClinicalError';
    this.code = code;
  }
}

const consultationsCol = db => db.collection('consultations');
const profilesCol = db => db.collection('clinical_profiles');

const MAX_TEXT = 5000;
const START_FROM = ['arrived', 'confirmed', 'pending_approval'];

function audit(db, { actor, action, patientId, resourceId, now }) {
  return db.collection('audit_log').add({
    at:          (now || new Date()).toISOString(),
    actor_uid:   actor?.uid || null,
    actor_name:  actor?.name || null,
    action,
    patient_id:  patientId || null,
    resource:    'consultation',
    resource_id: resourceId || null,
    practice_id: identity.PRACTICE_ID,
  });
}

// ── Input sanitising ────────────────────────────────────────────────────

function text(value) {
  if (value == null) return null;
  const s = String(value).trim();
  return s ? s.slice(0, MAX_TEXT) : null;
}

function num(value) {
  if (value === '' || value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function isoDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? value : null;
}

const VITALS = ['bp_systolic', 'bp_diastolic', 'pulse', 'temperature', 'resp_rate', 'spo2', 'weight_kg', 'height_cm', 'glucose'];

function cleanVitals(v = {}) {
  return Object.fromEntries(VITALS.map(k => [k, num(v[k])]));
}

// ICD-10 as used for SA billing: letter, two digits, optional .1-2 digits.
const ICD10 = /^[A-Z]\d{2}(\.\d{1,2})?$/;

function cleanDiagnoses(list) {
  if (!Array.isArray(list)) return [];
  const out = list.slice(0, 10).map(d => {
    const code = text(d?.code)?.toUpperCase().replace(/\s/g, '') || null;
    if (code && !ICD10.test(code)) {
      throw new ClinicalError('INVALID_INPUT', `"${code}" is not a valid ICD-10 code (e.g. J06.9)`);
    }
    return { code, description: text(d?.description), primary: d?.primary === true };
  }).filter(d => d.code || d.description);
  // Exactly one primary diagnosis whenever there are any.
  if (out.length && !out.some(d => d.primary)) out[0].primary = true;
  let seen = false;
  for (const d of out) { if (d.primary) { d.primary = !seen; seen = true; } }
  return out;
}

const RX_FIELDS = ['medicine', 'dose', 'frequency', 'duration', 'quantity', 'instructions'];

function cleanPrescriptions(list) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 20)
    .map(rx => Object.fromEntries(RX_FIELDS.map(k => [k, text(rx?.[k])])))
    .filter(rx => rx.medicine);
}

// Drafts autosave while the doctor types, so a half-filled sick note
// (one date so far) is accepted here; finaliseConsultation insists on both.
function cleanSickNote(sn) {
  if (!sn || (!sn.from && !sn.to && !text(sn.comment))) return null;
  if ((sn.from && !isoDate(sn.from)) || (sn.to && !isoDate(sn.to))) {
    throw new ClinicalError('INVALID_INPUT', 'Sick note dates must be YYYY-MM-DD');
  }
  const from = isoDate(sn.from), to = isoDate(sn.to);
  if (from && to && to < from) throw new ClinicalError('INVALID_INPUT', 'Sick note end date is before its start date');
  return { from, to, comment: text(sn.comment) };
}

function cleanFollowUp(fu) {
  if (!fu || (!fu.date && !text(fu.note))) return null;
  if (fu.date && !isoDate(fu.date)) throw new ClinicalError('INVALID_INPUT', 'Follow-up date must be YYYY-MM-DD');
  return { date: isoDate(fu.date), note: text(fu.note) };
}

// Only these keys are writable on a draft; anything else in the request
// body (status, patient_id, doctor, amendments…) is ignored.
const EDITABLE = {
  vitals:               cleanVitals,
  presenting_complaint: text,
  history:              text,
  examination:          text,
  diagnoses:            cleanDiagnoses,
  plan:                 text,
  prescriptions:        cleanPrescriptions,
  sick_note:            cleanSickNote,
  follow_up:            cleanFollowUp,
};

function cleanUpdate(fields = {}) {
  const out = {};
  for (const [key, clean] of Object.entries(EDITABLE)) {
    if (fields[key] !== undefined) out[key] = clean(fields[key]);
  }
  return out;
}

const cleanList = list => (Array.isArray(list) ? list.map(text).filter(Boolean).slice(0, 50) : []);

// ── Consultations ───────────────────────────────────────────────────────

async function getConsultation(db, id) {
  const snap = await consultationsCol(db).doc(id).get();
  if (!snap.exists) throw new ClinicalError('NOT_FOUND', 'Consultation not found');
  return { id: snap.id, ...snap.data() };
}

async function viewConsultation(db, id, { doctor, now } = {}) {
  const c = await getConsultation(db, id);
  await audit(db, { actor: doctor, action: 'consultation.view', patientId: c.patient_id, resourceId: id, now });
  return c;
}

// Starts (or resumes) the consultation for an appointment. Idempotent: if
// the appointment already has one, that one is returned instead of a
// second being created. Given a patientId instead (doctor seeing someone
// who never went through reception), a walk-in visit is created first.
async function startConsultation(db, { appointmentId, patientId, doctor, now }) {
  const at = (now || new Date()).toISOString();

  if (!appointmentId) {
    if (!patientId) throw new ClinicalError('INVALID_INPUT', 'appointment_id or patient_id is required');
    const patient = await identity.getPatientById(db, patientId);
    if (!patient) throw new ClinicalError('NOT_FOUND', 'Patient not found');
    if (!patient.name) throw new ClinicalError('INVALID_INPUT', 'Patient has no name on file');
    const walkIn = await booking.createWalkIn(db, {
      phone: patient.phone, patientId: patient.id, patientName: patient.name,
      paymentMethod: patient.medical_aid ? 'medical_aid' : 'cash',
      medicalAid: patient.medical_aid, medicalPlan: patient.medical_plan,
      membershipNumber: patient.membership_number, idNumber: patient.id_number,
      createdBy: doctor?.name, now,
    });
    appointmentId = walkIn.id;
  }

  const apptRef = db.collection('appointments').doc(appointmentId);
  const apptSnap = await apptRef.get();
  if (!apptSnap.exists) throw new ClinicalError('NOT_FOUND', 'Appointment not found');
  let apt = apptSnap.data();

  // Appointments from before canonical patient IDs existed may lack one;
  // resolve it now so the record lands on the right patient.
  if (!apt.patient_id) {
    const patient = await identity.getOrCreatePatientByPhone(db, apt.phone, { name: apt.patient_name, source: apt.source || 'whatsapp' });
    await apptRef.update({ patient_id: patient.id });
    apt = { ...apt, patient_id: patient.id };
  }

  const consultRef = consultationsCol(db).doc();
  const result = await db.runTransaction(async (txn) => {
    const fresh = (await txn.get(apptRef)).data();
    if (fresh.consultation_id) return { id: fresh.consultation_id, resumed: true };
    if (!START_FROM.includes(fresh.status)) {
      throw new ClinicalError('INVALID_STATE', `Cannot start a consultation for a ${fresh.status} appointment`);
    }

    const data = {
      patient_id:           apt.patient_id,
      patient_name:         fresh.patient_name,
      appointment_id:       appointmentId,
      practice_id:          identity.PRACTICE_ID,
      status:               'draft',
      doctor_uid:           doctor?.uid || null,
      doctor_name:          doctor?.name || null,
      started_at:           at,
      updated_at:           at,
      finalised_at:         null,
      reason_for_visit:     fresh.reason_for_visit || fresh.reason || null,
      vitals:               cleanVitals(),
      presenting_complaint: fresh.reason_for_visit || fresh.reason || null,
      history:              null,
      examination:          null,
      diagnoses:            [],
      plan:                 null,
      prescriptions:        [],
      sick_note:            null,
      follow_up:            null,
      amendments:           [],
    };
    txn.set(consultRef, data);
    txn.update(apptRef, {
      status:          'in_consultation',
      consultation_id: consultRef.id,
      status_history:  [...(fresh.status_history || []), { status: 'in_consultation', at, by: doctor?.name || 'Doctor' }],
    });
    return { id: consultRef.id, resumed: false };
  });

  const consultation = await getConsultation(db, result.id);
  if (!result.resumed) {
    await audit(db, { actor: doctor, action: 'consultation.start', patientId: consultation.patient_id, resourceId: result.id, now });
  }
  return { ...consultation, resumed: result.resumed };
}

// Draft autosave. Not audited per save (it fires every few seconds while
// typing); the start and finalise events bracket every edit.
async function updateConsultation(db, id, fields, { now } = {}) {
  const ref = consultationsCol(db).doc(id);
  const updates = cleanUpdate(fields);
  return db.runTransaction(async (txn) => {
    const snap = await txn.get(ref);
    if (!snap.exists) throw new ClinicalError('NOT_FOUND', 'Consultation not found');
    if (snap.data().status !== 'draft') {
      throw new ClinicalError('INVALID_STATE', 'This consultation is finalised — add an amendment instead');
    }
    const update = { ...updates, updated_at: (now || new Date()).toISOString() };
    txn.update(ref, update);
    return { id, ...snap.data(), ...update };
  });
}

async function finaliseConsultation(db, id, { doctor, now } = {}) {
  const at = (now || new Date()).toISOString();
  const ref = consultationsCol(db).doc(id);

  const result = await db.runTransaction(async (txn) => {
    const snap = await txn.get(ref);
    if (!snap.exists) throw new ClinicalError('NOT_FOUND', 'Consultation not found');
    const c = snap.data();
    if (c.status !== 'draft') throw new ClinicalError('INVALID_STATE', 'Consultation is already finalised');
    if (!c.diagnoses?.length) throw new ClinicalError('INVALID_INPUT', 'Add at least one diagnosis before finalising');
    if (c.sick_note && (!c.sick_note.from || !c.sick_note.to)) {
      throw new ClinicalError('INVALID_INPUT', 'Complete both sick note dates (or clear them) before finalising');
    }

    const apptRef = db.collection('appointments').doc(c.appointment_id);
    const apptSnap = await txn.get(apptRef);

    const update = { status: 'final', finalised_at: at, updated_at: at, finalised_by: doctor?.name || null };
    txn.update(ref, update);
    if (apptSnap.exists) {
      const apt = apptSnap.data();
      txn.update(apptRef, {
        status:         'completed',
        completed_at:   at,
        status_history: [...(apt.status_history || []), { status: 'completed', at, by: doctor?.name || 'Doctor' }],
      });
    }
    return { id, ...c, ...update };
  });

  await audit(db, { actor: doctor, action: 'consultation.finalise', patientId: result.patient_id, resourceId: id, now });
  return result;
}

// The only way to change a finalised note: an appended, timestamped,
// attributed correction. The original text is never altered.
async function addAmendment(db, id, amendmentText, { doctor, now } = {}) {
  const body = text(amendmentText);
  if (!body) throw new ClinicalError('INVALID_INPUT', 'Amendment text is required');
  const at = (now || new Date()).toISOString();
  const ref = consultationsCol(db).doc(id);

  const result = await db.runTransaction(async (txn) => {
    const snap = await txn.get(ref);
    if (!snap.exists) throw new ClinicalError('NOT_FOUND', 'Consultation not found');
    const c = snap.data();
    if (c.status !== 'final') throw new ClinicalError('INVALID_STATE', 'Drafts are edited directly, not amended');
    const amendments = [...(c.amendments || []), { at, by: doctor?.name || 'Doctor', text: body }];
    txn.update(ref, { amendments, updated_at: at });
    return { id, ...c, amendments, updated_at: at };
  });

  await audit(db, { actor: doctor, action: 'consultation.amend', patientId: result.patient_id, resourceId: id, now });
  return result;
}

// For a consultation started by mistake: deletes the draft and puts the
// patient back in the waiting room. Finalised notes can't be discarded.
async function discardConsultation(db, id, { doctor, now } = {}) {
  const at = (now || new Date()).toISOString();
  const ref = consultationsCol(db).doc(id);

  const patientId = await db.runTransaction(async (txn) => {
    const snap = await txn.get(ref);
    if (!snap.exists) throw new ClinicalError('NOT_FOUND', 'Consultation not found');
    const c = snap.data();
    if (c.status !== 'draft') throw new ClinicalError('INVALID_STATE', 'A finalised consultation cannot be discarded');

    const apptRef = db.collection('appointments').doc(c.appointment_id);
    const apptSnap = await txn.get(apptRef);
    txn.delete(ref);
    if (apptSnap.exists) {
      const apt = apptSnap.data();
      txn.update(apptRef, {
        status:          'arrived',
        consultation_id: null,
        status_history:  [...(apt.status_history || []), { status: 'arrived', at, by: doctor?.name || 'Doctor', reason: 'consultation discarded' }],
      });
    }
    return c.patient_id;
  });

  await audit(db, { actor: doctor, action: 'consultation.discard', patientId, resourceId: id, now });
}

// ── Patient clinical background ─────────────────────────────────────────

async function getPatientHistory(db, patientId, { doctor, now } = {}) {
  const patient = await identity.getPatientById(db, patientId);
  if (!patient) throw new ClinicalError('NOT_FOUND', 'Patient not found');
  const profileSnap = await profilesCol(db).doc(patientId).get();
  // Single-field filter + in-memory sort: no composite index needed, and a
  // single patient's consultation count is small.
  const consultSnap = await consultationsCol(db).where('patient_id', '==', patientId).get();
  const consultations = consultSnap.docs
    .map(d => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.started_at || '').localeCompare(a.started_at || ''));

  await audit(db, { actor: doctor, action: 'patient.history.view', patientId, now });

  const { password_hash, search_tokens, ...safePatient } = patient;
  return {
    patient: safePatient,
    profile: profileSnap.exists
      ? profileSnap.data()
      : { allergies: [], chronic_conditions: [], current_medications: [], notes: null },
    consultations,
  };
}

async function updateClinicalProfile(db, patientId, fields = {}, { doctor, now } = {}) {
  const patient = await identity.getPatientById(db, patientId);
  if (!patient) throw new ClinicalError('NOT_FOUND', 'Patient not found');
  const ref = profilesCol(db).doc(patientId);
  const existing = (await ref.get()).data() || {};
  const profile = {
    allergies:           fields.allergies !== undefined ? cleanList(fields.allergies) : (existing.allergies || []),
    chronic_conditions:  fields.chronic_conditions !== undefined ? cleanList(fields.chronic_conditions) : (existing.chronic_conditions || []),
    current_medications: fields.current_medications !== undefined ? cleanList(fields.current_medications) : (existing.current_medications || []),
    notes:               fields.notes !== undefined ? text(fields.notes) : (existing.notes || null),
    patient_id:          patientId,
    practice_id:         identity.PRACTICE_ID,
    updated_at:          (now || new Date()).toISOString(),
    updated_by:          doctor?.name || null,
  };
  await ref.set(profile);
  await audit(db, { actor: doctor, action: 'patient.profile.update', patientId, now });
  return profile;
}

module.exports = {
  ClinicalError,
  ICD10,
  cleanDiagnoses,
  startConsultation,
  getConsultation,
  viewConsultation,
  updateConsultation,
  finaliseConsultation,
  addAmendment,
  discardConsultation,
  getPatientHistory,
  updateClinicalProfile,
};
