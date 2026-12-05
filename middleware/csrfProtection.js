/**
 * middleware/csrfProtection.js
 *
 * CSRF defense for a JSON API where the frontend and backend are
 * served from the same origin (Express serves public/ itself — see server.js).
 *
 * Allows:
 *   1. Direct same-host requests (Origin/Referer matches req.headers.host)
 *   2. Local loopback: localhost, 127.0.0.1, ::1
 *   3. Local Area Network private IPs: 192.168.x.x, 10.x.x.x, 172.16-31.x.x
 *   4. Configured CLIENT_URL from .env
 *
 * Blocks cross-site malicious origins while allowing access from any device
 * connected to the same local network.
 */

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function isPrivateIp(hostname) {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    /^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
    /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
    /^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(hostname)
  );
}

function csrfProtection(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();

  let sourceOrigin = req.headers.origin || null;
  if (!sourceOrigin && req.headers.referer) {
    try {
      sourceOrigin = new URL(req.headers.referer).origin;
    } catch {
      sourceOrigin = null;
    }
  }

  // If there is no origin or referer (e.g. native tools/same-server calls)
  if (!sourceOrigin) {
    return next();
  }

  let sourceUrl;
  try {
    sourceUrl = new URL(sourceOrigin);
  } catch {
    return res.status(403).json({
      error: "Request blocked: invalid request origin.",
    });
  }

  const hostHeader = req.headers.host || "";
  const requestHostname = hostHeader.split(":")[0];

  // 1. Same-host request: the Origin matches the Host header of this server
  const isSameHost =
    sourceUrl.host === hostHeader ||
    sourceUrl.hostname === requestHostname;

  // 2. Private LAN IP / Localhost
  const isLocalNetwork = isPrivateIp(sourceUrl.hostname);

  // 3. Configured CLIENT_URL match
  let isConfiguredClient = false;
  if (process.env.CLIENT_URL) {
    try {
      const clientUrl = new URL(process.env.CLIENT_URL);
      isConfiguredClient = sourceUrl.origin === clientUrl.origin;
    } catch {
      isConfiguredClient = false;
    }
  }

  const isAllowed = isSameHost || isLocalNetwork || isConfiguredClient;

  if (!isAllowed) {
    return res.status(403).json({
      error: "Request blocked: cross-origin request rejected (CSRF protection).",
    });
  }

  next();
}

module.exports = { csrfProtection, isPrivateIp };
