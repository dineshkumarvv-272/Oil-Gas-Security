/**
 * services/bruteForceGuard.js
 *
 * Detects brute-force login attempts and locks the account for a
 * cooldown period, independent of whether the *next* password guess
 * is actually correct.
 *
 * Rule: 3+ failed login attempts for the same email within a 3-minute
 * window -> that email is locked out for 3 minutes, even if a
 * subsequent attempt supplies the correct password.
 *
 * In-memory only (a Map, keyed by lowercased email) — resets on
 * server restart and doesn't share state across multiple server
 * instances. Fine for a single-process mini-project; a production
 * deployment would back this with Redis or Firestore instead.
 */

const MAX_ATTEMPTS = 3;

const LOCK_DURATION_MS = 3 * 60 * 1000; // 3 minutes

const ATTEMPT_WINDOW_MS = 3 * 60 * 1000;
// Failed attempts older than 3 minutes don't count.

const attempts = new Map();
// email -> { count, firstAttemptAt, lockedUntil }

function normalizeKey(email) {
  return String(email || "").trim().toLowerCase();
}

function isLocked(email) {
  const key = normalizeKey(email);
  const record = attempts.get(key);

  if (!record || !record.lockedUntil) {
    return {
      locked: false,
    };
  }

  if (Date.now() >= record.lockedUntil) {
    attempts.delete(key);

    return {
      locked: false,
    };
  }

  return {
    locked: true,
    retryAfterSeconds: Math.ceil(
      (record.lockedUntil - Date.now()) / 1000
    ),
  };
}

function recordFailure(email) {
  const key = normalizeKey(email);
  const now = Date.now();

  let record = attempts.get(key);

  /*
   * Start a fresh three-minute failure window if:
   * - this is the first attempt, or
   * - the previous window has expired.
   */
  if (
    !record ||
    now - record.firstAttemptAt > ATTEMPT_WINDOW_MS
  ) {
    record = {
      count: 0,
      firstAttemptAt: now,
      lockedUntil: null,
    };
  }

  record.count += 1;

  let justLocked = false;

  if (
    record.count >= MAX_ATTEMPTS &&
    !record.lockedUntil
  ) {
    record.lockedUntil = now + LOCK_DURATION_MS;
    justLocked = true;
  }

  attempts.set(key, record);

  return {
    count: record.count,
    locked: !!record.lockedUntil,
    justLocked,
    retryAfterSeconds: record.lockedUntil
      ? Math.ceil(
          (record.lockedUntil - now) / 1000
        )
      : null,
  };
}

function clearAttempts(email) {
  attempts.delete(normalizeKey(email));
}

function getActiveLockouts() {
  const now = Date.now();
  const active = [];

  for (const [email, record] of attempts.entries()) {
    if (!record.lockedUntil) {
      continue;
    }

    if (now >= record.lockedUntil) {
      attempts.delete(email);
      continue;
    }

    active.push({
      email,
      count: record.count,
      lockedUntil: record.lockedUntil,
      retryAfterSeconds: Math.ceil(
        (record.lockedUntil - now) / 1000
      ),
    });
  }

  return active;
}

module.exports = {
  isLocked,
  recordFailure,
  clearAttempts,
  getActiveLockouts,
  MAX_ATTEMPTS,
  LOCK_DURATION_MS,
};