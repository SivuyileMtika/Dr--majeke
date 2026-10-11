'use strict';

// Clinical API — the doctor's consultation page. Mounted under
// /api/v1/clinical behind requireDoctor: front desk (admin) and the static
// machine token get 403/401 here, by design.

const express = require('express');
const clinical = require('./index');

function sendError(res, err, label) {
  if (err instanceof clinical.ClinicalError) {
    const status = { NOT_FOUND: 404, INVALID_STATE: 409 }[err.code] || 400;
    return res.status(status).json({ success: false, error: err.message, code: err.code });
  }
  console.error(`${label} error:`, err);
  return res.status(500).json({ success: false, error: 'Server error' });
}

function createClinicalRouter(db) {
  const router = express.Router();
  const ctx = req => ({ doctor: req.staff });

  // { appointment_id } to start from the queue, or { patient_id } for a
  // patient who never went through reception.
  router.post('/consultations', async (req, res) => {
    try {
      const { appointment_id, patient_id } = req.body || {};
      const c = await clinical.startConsultation(db, { appointmentId: appointment_id, patientId: patient_id, ...ctx(req) });
      res.json({ success: true, data: c });
    } catch (err) {
      sendError(res, err, 'start consultation');
    }
  });

  router.get('/consultations/:id', async (req, res) => {
    try {
      res.json({ success: true, data: await clinical.viewConsultation(db, req.params.id, ctx(req)) });
    } catch (err) {
      sendError(res, err, 'get consultation');
    }
  });

  router.patch('/consultations/:id', async (req, res) => {
    try {
      res.json({ success: true, data: await clinical.updateConsultation(db, req.params.id, req.body || {}) });
    } catch (err) {
      sendError(res, err, 'update consultation');
    }
  });

  router.post('/consultations/:id/finalise', async (req, res) => {
    try {
      res.json({ success: true, data: await clinical.finaliseConsultation(db, req.params.id, ctx(req)) });
    } catch (err) {
      sendError(res, err, 'finalise consultation');
    }
  });

  router.post('/consultations/:id/amendments', async (req, res) => {
    try {
      const c = await clinical.addAmendment(db, req.params.id, req.body?.text, ctx(req));
      res.json({ success: true, data: c });
    } catch (err) {
      sendError(res, err, 'amend consultation');
    }
  });

  router.delete('/consultations/:id', async (req, res) => {
    try {
      await clinical.discardConsultation(db, req.params.id, ctx(req));
      res.json({ success: true });
    } catch (err) {
      sendError(res, err, 'discard consultation');
    }
  });

  router.get('/patients/:id/history', async (req, res) => {
    try {
      res.json({ success: true, data: await clinical.getPatientHistory(db, req.params.id, ctx(req)) });
    } catch (err) {
      sendError(res, err, 'patient history');
    }
  });

  router.put('/patients/:id/profile', async (req, res) => {
    try {
      res.json({ success: true, data: await clinical.updateClinicalProfile(db, req.params.id, req.body || {}, ctx(req)) });
    } catch (err) {
      sendError(res, err, 'clinical profile');
    }
  });

  return router;
}

module.exports = { createClinicalRouter };
