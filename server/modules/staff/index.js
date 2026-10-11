'use strict';

// Front-desk API — what reception (and the doctor) use at the practice:
// find or register a patient, book on their behalf, add a walk-in, and
// move today's visits through check-in / no-show / cancel. Mounted under
// /api/v1/staff behind requireStaff (doctor or admin claim).
//
// Thin HTTP layer only: patient records go through the Identity module and
// all appointment/slot logic through the Booking module, same as every
// other channel.

const express = require('express');
const identity = require('../identity');
const booking = require('../booking');

// Staff-facing patient shape — never the password hash or search index.
function staffPatient(patient) {
  if (!patient) return null;
  const { password_hash, search_tokens, ...rest } = patient;
  return rest;
}

function sendError(res, err, label) {
  if (err instanceof booking.BookingError || err instanceof identity.IdentityError) {
    const status = {
      NOT_FOUND: 404,
      SLOT_UNAVAILABLE: 409,
      INVALID_TRANSITION: 409,
    }[err.code] || 400;
    return res.status(status).json({ success: false, error: err.message, code: err.code });
  }
  console.error(`${label} error:`, err);
  return res.status(500).json({ success: false, error: 'Server error' });
}

// Loads the patient for a booking/walk-in, applying any details staff
// supplied with it. A name is required — WhatsApp-first patients can have
// none on file yet, so staff fill it in here. Medical aid details given at
// booking time overwrite the stored ones (they're the most recent).
async function resolvePatientForVisit(db, body) {
  if (!body.patient_id) throw new identity.IdentityError('INVALID_INPUT', 'patient_id is required');
  let patient = await identity.getPatientById(db, body.patient_id);
  if (!patient) throw new identity.IdentityError('NOT_FOUND', 'Patient not found');

  const updates = {};
  if (body.patient_name && body.patient_name.trim() && body.patient_name.trim() !== patient.name) {
    updates.name = body.patient_name;
  }
  if (body.payment_method === 'medical_aid') {
    for (const key of ['medical_aid', 'medical_plan', 'membership_number']) {
      if (body[key]) updates[key] = body[key];
    }
  }
  if (Object.keys(updates).length > 0) {
    patient = await identity.updatePatientProfile(db, patient.id, updates);
  }
  if (!patient.name) throw new identity.IdentityError('INVALID_NAME', "This patient has no name on file — enter the patient's name");
  return patient;
}

function visitFields(body, patient) {
  const medicalAid = body.payment_method === 'medical_aid';
  return {
    phone:            patient.phone,
    patientId:        patient.id,
    patientName:      patient.name,
    reasonForVisit:   body.reason_for_visit || null,
    paymentMethod:    medicalAid ? 'medical_aid' : 'cash',
    medicalAid:       medicalAid ? (body.medical_aid || patient.medical_aid || null) : null,
    medicalPlan:      medicalAid ? (body.medical_plan || patient.medical_plan || null) : null,
    membershipNumber: medicalAid ? (body.membership_number || patient.membership_number || null) : null,
    idNumber:         patient.id_number || null,
  };
}

function createStaffRouter(db) {
  const router = express.Router();

  router.get('/patients', async (req, res) => {
    try {
      const results = await identity.searchPatients(db, req.query.q);
      res.json({ success: true, data: results.map(staffPatient) });
    } catch (err) {
      sendError(res, err, 'staff patient search');
    }
  });

  // Registers a patient at the desk. If the phone number already belongs
  // to a patient, returns that patient (existing: true) rather than
  // failing — staff then just pick them — and only fills in details that
  // were blank, never overwriting what's on file.
  router.post('/patients', async (req, res) => {
    try {
      const { name, phone } = req.body || {};
      if (!name || !name.trim() || !phone) {
        return res.status(400).json({ success: false, error: 'name and phone are required' });
      }
      const existingPatient = await identity.findPatientByPhone(db, phone);
      let patient = existingPatient
        || await identity.getOrCreatePatientByPhone(db, phone, { name: name.trim(), source: 'front_desk' });

      const fill = {};
      for (const key of ['name', 'id_number', 'date_of_birth', 'medical_aid', 'medical_plan', 'membership_number']) {
        if (req.body[key] && !patient[key]) fill[key] = req.body[key];
      }
      if (Object.keys(fill).length > 0) patient = await identity.updatePatientProfile(db, patient.id, fill);

      res.json({ success: true, existing: !!existingPatient, data: staffPatient(patient) });
    } catch (err) {
      sendError(res, err, 'staff create patient');
    }
  });

  router.patch('/patients/:id', async (req, res) => {
    try {
      const patient = await identity.updatePatientProfile(db, req.params.id, req.body || {});
      res.json({ success: true, data: staffPatient(patient) });
    } catch (err) {
      sendError(res, err, 'staff update patient');
    }
  });

  // Free slots for a date. Unlike the patient channels this includes
  // today, so reception can fill a gap for someone phoning in.
  router.get('/slots', async (req, res) => {
    try {
      const { date } = req.query;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) {
        return res.status(400).json({ success: false, error: 'date (YYYY-MM-DD) is required' });
      }
      const slots = await booking.getAvailableSlots(db, date);
      res.json({ success: true, data: slots.map(s => s.time) });
    } catch (err) {
      sendError(res, err, 'staff slots');
    }
  });

  // A booking made by staff is confirmed immediately — no approval step.
  router.post('/bookings', async (req, res) => {
    try {
      const body = req.body || {};
      if (!body.date || !body.time) {
        return res.status(400).json({ success: false, error: 'date and time are required' });
      }
      const patient = await resolvePatientForVisit(db, body);
      const apt = await booking.createBooking(db, {
        ...visitFields(body, patient),
        date:       body.date,
        time:       body.time,
        source:     'front_desk',
        status:     'confirmed',
        approvedBy: req.staff.name,
      });
      res.json({ success: true, data: apt });
    } catch (err) {
      sendError(res, err, 'staff booking');
    }
  });

  router.post('/walk-ins', async (req, res) => {
    try {
      const body = req.body || {};
      const patient = await resolvePatientForVisit(db, body);
      const apt = await booking.createWalkIn(db, { ...visitFields(body, patient), createdBy: req.staff.name });
      res.json({ success: true, data: apt });
    } catch (err) {
      sendError(res, err, 'staff walk-in');
    }
  });

  // { status: 'arrived' | 'no_show' | 'cancelled', reason? }
  router.post('/appointments/:id/status', async (req, res) => {
    try {
      const { status, reason } = req.body || {};
      const apt = await booking.setVisitStatus(db, req.params.id, status, {
        by: req.staff.name,
        reason: reason && reason.trim() ? reason.trim() : undefined,
      });
      res.json({ success: true, data: apt });
    } catch (err) {
      sendError(res, err, 'staff visit status');
    }
  });

  return router;
}

module.exports = { createStaffRouter };
