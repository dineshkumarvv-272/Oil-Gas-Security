/**
 * middleware/rateLimiter.js
 *
 * Minimal fixed-window rate limiter, keyed by client IP. No external
 * package (`express-rate-limit` isn't installed) — this covers the
 * same basic need: cap how many requests a single client can make in
 * a time window, mitigating brute-force and basic DoS/flooding.
 *
 * In-memory only: resets on server restart and doesn't share state
 * across multiple server instances. Fine for a single-process
 * mini-project deployment; a real production deployment behind a
 * load balancer would want Redis-backed limits instead.
 */

function createRateLimiter({ windowMs, max, message }) {
  const hits = new Map(); // key -> { count, windowStart }

  // Periodically drop stale entries so this Map doesn't grow forever.
  setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits.entries()) {
      if (now - entry.windowStart > windowMs) hits.delete(key);
    }
  }, windowMs).unref();

  return function rateLimiter(req, res, next) {
    const key = req.ip || req.connection?.remoteAddress || "unknown";
    const now = Date.now();

    let entry = hits.get(key);
    if (!entry || now - entry.windowStart > windowMs) {
      entry = { count: 0, windowStart: now };
    }
    entry.count += 1;
    hits.set(key, entry);

    if (entry.count > max) {
      const retryAfterSeconds = Math.ceil((entry.windowStart + windowMs - now) / 1000);
      res.setHeader("Retry-After", String(retryAfterSeconds));
      return res.status(429).json({
        error: message || "Too many requests. Please try again later.",
        retryAfterSeconds,
      });
    }

    next();
  };
}

module.exports = { createRateLimiter };