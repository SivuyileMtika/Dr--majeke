// Client-side copies of the WhatsApp booking flow's checks
// (server/services/messageRouter.js), so staff see the problem before
// submitting. The server applies the same rules regardless.

// 13 digits: YYMMDD + sequence + citizenship + check digit (Luhn variant).
export function isValidSAID(id) {
  if (!/^\d{13}$/.test(id)) return false;
  const mm = parseInt(id.slice(2, 4), 10);
  const dd = parseInt(id.slice(4, 6), 10);
  if (mm < 1 || mm > 12) return false;
  const yy = parseInt(id.slice(0, 2), 10);
  if (dd < 1 || dd > new Date(2000 + yy, mm, 0).getDate()) return false;
  const digits = id.split('').map(Number);
  let oddSum = 0;
  for (let i = 0; i < 12; i += 2) oddSum += digits[i];
  let evenDigits = '';
  for (let i = 1; i < 12; i += 2) evenDigits += digits[i];
  const evenSum = String(parseInt(evenDigits, 10) * 2).split('').reduce((sum, ch) => sum + Number(ch), 0);
  return (10 - ((oddSum + evenSum) % 10)) % 10 === digits[12];
}

export const isValidPassport = text => /^[A-Za-z0-9]{6,9}$/.test(text);

export const isValidMembershipNumber = text => /^[A-Za-z0-9-]{4,15}$/.test(text) && /\d/.test(text);

// Returns an error message, or null if the value is a valid SA ID or passport.
export function idNumberError(value) {
  const v = (value || '').replace(/\s/g, '');
  if (!v) return 'Enter the SA ID or passport number';
  if (/^\d+$/.test(v)) return isValidSAID(v) ? null : "That doesn't look like a valid SA ID number";
  return isValidPassport(v) ? null : 'Passport numbers are 6-9 letters/numbers';
}
