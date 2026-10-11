const admin  = require('firebase-admin');
const { markSlotConfirmed, markSlotAvailable } = require('../utils/fireStoreHelpers');
const { sendWhatsAppMessage } = require('../utils/whatsappButtons');
const { createAppointmentEvent } = require('../utils/googleCalendar');
const { normalizePhone: toE164 } = require('../modules/identity');

async function confirmAppointmentHandler(db, req, res) {
  const { appointmentId, confirm, doctorName, rejectionReason } = req.body || {};
  if (!appointmentId || typeof confirm !== 'boolean') {
    return res.status(400).json({ success: false, error: 'Invalid input' });
  }

  try {
    const ref  = db.collection('appointments').doc(appointmentId);
    const snap = await ref.get();
    if (!snap.exists) {
      return res.status(404).json({ success: false, error: 'Appointment not found' });
    }

    const apt    = snap.data();
    const status = confirm ? 'confirmed' : 'rejected';
    const clinic = doctorName || 'Dr. SG Majeke';

    // `clinic` signs the WhatsApp message; approved_by records who actually
    // clicked (the signed-in front-desk user).
    const update = {
      status,
      approved_by: req.staff?.name || clinic,
      approved_at: admin.firestore.FieldValue.serverTimestamp(),
    };
    if (!confirm && rejectionReason && rejectionReason.trim()) {
      update.rejection_reason = rejectionReason.trim();
    }

    await ref.update(update);

    const slots = await db.collection('time_slots')
      .where('date', '==', apt.date)
      .where('time', '==', apt.time)
      .limit(1).get();
    if (!slots.empty) {
      if (confirm) await markSlotConfirmed(db, slots.docs[0].id);
      else          await markSlotAvailable(db, slots.docs[0].id);
    }

    if (confirm) {
      createAppointmentEvent(apt.patient_name, apt.date, apt.time).catch(() => {});
    }

    const date        = new Date(`${apt.date}T${apt.time}`);
    const dateDisplay = date.toLocaleDateString('en-ZA', { weekday: 'long', month: 'long', day: 'numeric' });

    const message = confirm
      ? `Hello ${apt.patient_name}, your appointment on ${dateDisplay} at ${apt.time} has been CONFIRMED. Please arrive 10 minutes early. - ${clinic}`
      : `Hello ${apt.patient_name}, your appointment request for ${dateDisplay} at ${apt.time} has been declined.${rejectionReason && rejectionReason.trim() ? ` Reason: ${rejectionReason.trim()}.` : ''} Please call us to reschedule. - ${clinic}`;

    const phone = toE164(apt.phone);
    try {
      await sendWhatsAppMessage(phone, message);
    } catch (waErr) {
      console.error('WhatsApp notification failed:', waErr.message);
    }

    return res.json({ success: true, status });
  } catch (err) {
    console.error('confirmAppointmentHandler error', err);
    return res.status(500).json({ success: false, error: 'Server error' });
  }
}

module.exports = { confirmAppointmentHandler };
