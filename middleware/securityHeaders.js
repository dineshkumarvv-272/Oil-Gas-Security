/**
 * middleware/securityHeaders.js
 *
 * Sets baseline security response headers by hand.
 *
 * Mitigates:
 *   - MIME-sniffing attacks           -> X-Content-Type-Options
 *   - Clickjacking                    -> X-Frame-Options, CSP frame-ancestors
 *   - XSS blast radius                -> Content-Security-Policy
 *   - Referrer leakage                -> Referrer-Policy
 *   - Unwanted browser feature access -> Permissions-Policy
 */

function securityHeaders(req, res, next) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Permissions-Policy", "geolocation=(), microphone=(), camera=()");

  // Only send HSTS in production on real public domain names, NEVER for local LAN / IP addresses
  const host = req.headers.host || "";
  if (
    process.env.NODE_ENV === "production" &&
    !host.includes("localhost") &&
    !host.includes("127.0.0.1") &&
    !/^192\.168\./.test(host) &&
    !/^10\./.test(host)
  ) {
    res.setHeader("Strict-Transport-Security", "max-age=63072000; includeSubDomains");
  }

  // Allows: this app's own scripts, Firebase's client SDK (gstatic),
  // Google Fonts, and Firebase/Firestore's auth + API endpoints for XHR/fetch over both http and https.
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https://www.gstatic.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data:",
      "connect-src 'self' http: https: https://*.googleapis.com https://*.firebaseio.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; ")
  );

  next();
}

module.exports = { securityHeaders };
