/**
 * What an email and a password must look like before they reach the database.
 *
 * Emails used to be stored exactly as typed, so Alice@Example.com and
 * alice@example.com were two accounts and the second one could not log in. The
 * password rules are the ones bcrypt actually has: it refuses nothing under 72
 * bytes, and it silently ignores anything past that.
 */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normaliseEmail(raw) {
  return String(raw || "").trim().toLowerCase();
}

export function emailProblem(email) {
  if (!email) return "Email and password are required";
  if (email.length > 254) return "That does not look like an email address.";
  if (!EMAIL_PATTERN.test(email)) return "That does not look like an email address.";
  return null;
}

export function passwordProblem(password, { forRegistration = true } = {}) {
  if (!password) return "Email and password are required";
  if (!forRegistration) return null;
  if (password.length < 8) return "Use at least 8 characters for the password.";
  if (Buffer.byteLength(password, "utf8") > 72) {
    return "Use a password of at most 72 characters.";
  }
  return null;
}
