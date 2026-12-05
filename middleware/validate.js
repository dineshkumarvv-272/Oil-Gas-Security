/**
 * middleware/validate.js
 *
 * Small, dependency-free input validation/sanitization helpers
 * (`express-validator` isn't installed in this project). Used by any
 * route that accepts user-supplied strings — especially unauthenticated
 * ones like /api/auth/login-failed, which is the one endpoint an
 * attacker can post to without ever logging in.
 */

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isValidEmail(email) {
  return typeof email === "string" && email.length > 0 && email.length <= 254 && EMAIL_REGEX.test(email);
}

function isValidPassword(password) {
  return typeof password === "string" && password.length >= 6 && password.length <= 128;
}

// Strips characters that have no business in a log/email field and
// enforces a max length, so a malicious or malformed value can't be
// used for stored-XSS or to bloat Firestore documents.
function sanitizeText(value, maxLength = 200) {
  if (typeof value !== "string") return "";
  return value.replace(/[<>]/g, "").trim().slice(0, maxLength);
}

module.exports = { isValidEmail, isValidPassword, sanitizeText };