// public/js/security.js
//
// Shared client-side security helpers used across pages:
//   - escapeHtml(): defense-in-depth against stored/reflected XSS when
//     rendering any text that ultimately originated from user input
//     (e.g. a failed-login email logged by an unauthenticated endpoint)
//     via innerHTML.
//   - validateEmail() / validatePassword(): basic input validation for
//     forms, mirroring the checks the backend also enforces.

function escapeHtml(value) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateEmail(email) {
  if (!email || typeof email !== "string") return "Email is required.";
  if (email.length > 254) return "Email is too long.";
  if (!EMAIL_PATTERN.test(email)) return "Please enter a valid email address.";
  return null; // valid
}

function validatePassword(password) {
  if (!password) return "Password is required.";
  if (password.length < 6) return "Password must be at least 6 characters.";
  if (password.length > 128) return "Password is too long.";
  return null; // valid
}