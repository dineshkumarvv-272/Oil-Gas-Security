/**
 * server.js
 *
 * Entry point for the backend. Sets up Express, middleware,
 * and confirms the Firestore connection on startup.
 */

require("dotenv").config();

const express = require("express");
const net = require("net");
const https = require("https");
const http = require("http");
const fs = require("fs");
const path = require("path");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const { db } = require("./config/firebase");
const { startSimulator, getSensorSourceInfo } = require("./services/sensorSimulator");
const { addSensorReadingToChain, validateChain, getLatestBlock, getAllBlocks, restoreBlockFromBackup, simulateTampering } = require("./services/blockchainEngine");
const { isAllowedTarget, scanTarget, resolvePortList, MAX_CUSTOM_PORTS, PROFILES } = require("./services/portScanner");
const { authenticate } = require("./middleware/authMiddleware");
const { requirePermission } = require("./middleware/rbacMiddleware");
const { PERMISSIONS } = require("./config/roles");
const { getThreatIntelligence, resolveThreat, simulateThreat } = require("./services/threat-intelligence");
const { buildReportData, renderPdf, renderDocx } = require("./services/reportGenerator");
const { securityHeaders } = require("./middleware/securityHeaders");
const { createRateLimiter } = require("./middleware/rateLimiter");
const { csrfProtection } = require("./middleware/csrfProtection");

const app = express();
const PORT = process.env.PORT || 5000;

// Info disclosure: stop announcing "Express" on every response.
app.disable("x-powered-by");
app.set("trust proxy", 1);

// --- Security headers on every response ---
app.use(securityHeaders);

// Request logger for troubleshooting LAN / client access
app.use((req, res, next) => {
  const start = Date.now();

  res.on("finish", () => {
    if (
      !req.originalUrl.startsWith("/css/") &&
      !req.originalUrl.startsWith("/js/") &&
      !req.originalUrl.endsWith(".ico")
    ) {
      console.log(
        `[HTTP] ${req.method} ${req.originalUrl} - ${res.statusCode} (Host: ${req.headers.host || "none"}, Origin: ${req.headers.origin || "none"}, IP: ${req.ip}) [${Date.now() - start}ms]`
      );
    }
  });

  next();
});

// --- Rate limiting ---
const generalLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 600,
});

app.use(generalLimiter);

// Authentication rate limiter
const authLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 15,
  message: "Too many authentication requests. Please slow down.",
});

// --- Core middleware ---
app.use(express.json({ limit: "50kb" }));
app.use(cookieParser());

const { isPrivateIp } = require("./middleware/csrfProtection");

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);

      try {
        const url = new URL(origin);

        if (isPrivateIp(url.hostname)) {
          return callback(null, true);
        }

        if (
          process.env.CLIENT_URL &&
          new URL(process.env.CLIENT_URL).origin === url.origin
        ) {
          return callback(null, true);
        }
      } catch (err) {
        return callback(null, false);
      }

      return callback(null, false);
    },
    credentials: true,
  })
);

// --- CSRF protection ---
app.use(csrfProtection);

// --- Serve frontend (public/) as static files ---
app.use(
  express.static(path.join(__dirname, "public"), {
    dotfiles: "deny",
  })
);

// --- Auth routes ---
app.use("/api/auth", authLimiter, require("./routes/auth.routes"));

// --- User management routes ---
app.use("/api/users", require("./routes/users.routes"));

// --- Redirect website root to login page ---
app.get("/", (req, res) => {
  res.redirect("/login.html");
});

// --- Manually trigger a full chain integrity check ---
app.get(
  "/api/blockchain/verify",
  authenticate,
  requirePermission(PERMISSIONS.VIEW_BLOCKCHAIN),
  async (req, res) => {
    try {
      const result = await validateChain();
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

// --- Restore a single block from its write-once backup ---
app.post(
  "/api/blockchain/blocks/:index/restore",
  authenticate,
  requirePermission(PERMISSIONS.INVESTIGATE_TAMPERING),
  async (req, res) => {
    const index = Number(req.params.index);

    if (Number.isNaN(index)) {
      return res.status(400).json({ error: "Invalid block index." });
    }

    try {
      const result = await restoreBlockFromBackup(index);

      if (!result.restored) {
        const statusByCode = {
          NO_BACKUP: 404,
          BACKUP_CORRUPT: 422,
          ALREADY_INTACT: 409,
          WRITE_NOT_CONFIRMED: 500,
        };

        return res.status(statusByCode[result.code] || 400).json({
          error: result.reason,
          code: result.code,
        });
      }

      await db.collection("auditLogs").add({
        type: "BLOCK_RESTORED",
        actor: req.user.email,
        actorRole: req.user.role,
        blockIndex: index,
        action: result.action,
        timestamp: new Date().toISOString(),
      });

      const chainStatus = await validateChain();

      res.json({
        message: `Block ${index} ${result.action === "recreated" ? "recreated" : "restored"} from backup.`,
        action: result.action,
        block: result.block,
        chainStatus,
      });
    } catch (err) {
      console.error("Block restore failed:", err.message);
      res.status(500).json({ error: err.message });
    }
  }
);

// --- Simulate Blockchain Tampering ---
app.post(
  "/api/blockchain/simulate-tamper",
  authenticate,
  requirePermission(PERMISSIONS.INVESTIGATE_TAMPERING),
  async (req, res) => {
    try {
      const result = await simulateTampering();

      await db.collection("auditLogs").add({
        type: "BLOCK_TAMPER_SIMULATED",
        actor: req.user.email,
        actorRole: req.user.role,
        blockIndex: result.blockIndex,
        timestamp: new Date().toISOString(),
      });

      res.json({
        success: true,
        message: `Block #${result.blockIndex} intentionally tampered for demonstration.`,
        blockIndex: result.blockIndex,
      });
    } catch (err) {
      console.error("Tamper simulation failed:", err.message);
      res.status(500).json({ error: err.message });
    }
  }
);

// --- Attack Simulation: scan profiles ---
app.get(
  "/api/attack-simulation/profiles",
  authenticate,
  requirePermission(PERMISSIONS.TRIGGER_ATTACK_SIMULATION),
  (req, res) => {
    try {
      const profiles = Object.entries(PROFILES).map(([id, p]) => ({
        id,
        label: p.label,
        description: p.description,
      }));

      res.json({
        profiles,
        custom: {
          id: "custom",
          label: "Custom Ports",
          description: `Specify up to ${MAX_CUSTOM_PORTS} custom TCP ports (comma-separated).`,
        },
      });
    } catch (err) {
      console.error("Failed to retrieve scan profiles:", err.message);
      res.status(500).json({ error: "Failed to retrieve scan profiles." });
    }
  }
);

// --- Attack Simulation: authorized TCP port/service scan ---
app.post(
  "/api/attack-simulation/scan",
  authenticate,
  requirePermission(PERMISSIONS.TRIGGER_ATTACK_SIMULATION),
  async (req, res) => {
    const { target, mode, customPorts } = req.body;

    if (!target) {
      return res.status(400).json({ error: "A target host is required." });
    }

    if (!isAllowedTarget(target)) {
      return res.status(400).json({
        error:
          "Scanning is restricted to localhost and private network ranges (127.0.0.1, 192.168.x.x, 10.x.x.x, 172.16-31.x.x). Public/external hosts are not permitted.",
      });
    }

    if (mode === "custom") {
      if (!Array.isArray(customPorts) || customPorts.length === 0) {
        return res.status(400).json({ error: "Provide at least one custom port." });
      }

      if (customPorts.length > MAX_CUSTOM_PORTS) {
        return res.status(400).json({
          error: `A maximum of ${MAX_CUSTOM_PORTS} custom ports per scan is allowed.`,
        });
      }
    }

    try {
      const result = await scanTarget(target, mode || "quick", customPorts);

      await db.collection("auditLogs").add({
        type: "ATTACK_SIMULATION_SCAN_RUN",
        actor: req.user.email,
        actorRole: req.user.role,
        target,
        mode: mode || "quick",
        portsScanned: result.portsRequested || 0,
        openPorts: (result.open || []).length,
        riskyPorts: (result.open || []).filter((r) => r.risk).length,
        timestamp: new Date().toISOString(),
      });

      res.json(result);
    } catch (err) {
      console.error("Attack simulation scan failed:", err.message);
      res.status(500).json({ error: err.message });
    }
  }
);

// --- List every block ---
app.get(
  "/api/blockchain/blocks",
  authenticate,
  requirePermission(PERMISSIONS.VIEW_BLOCKCHAIN),
  async (req, res) => {
    try {
      const blocks = await getAllBlocks();
      res.json({ blocks });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

// --- Latest sensor reading ---
app.get(
  "/api/sensors/latest",
  authenticate,
  requirePermission(PERMISSIONS.VIEW_LIVE_SENSORS),
  async (req, res) => {
    try {
      const block = await getLatestBlock();

      res.json({
        reading: block ? block.data : null,
        blockIndex: block ? block.index : null,
        running: isRunning,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

// --- Audit logs ---
app.get(
  "/api/audit-logs",
  authenticate,
  requirePermission(PERMISSIONS.VIEW_AUDIT_LOGS),
  async (req, res) => {
    try {
      const snapshot = await db
        .collection("auditLogs")
        .orderBy("timestamp", "desc")
        .limit(100)
        .get();

      const logs = snapshot.docs.map((doc) => doc.data());
      res.json({ logs });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

// --- Timeline ---
app.get(
  "/api/timeline",
  authenticate,
  requirePermission(PERMISSIONS.VIEW_AUDIT_LOGS),
  async (req, res) => {
    try {
      const [logsSnapshot, blocks] = await Promise.all([
        db.collection("auditLogs").orderBy("timestamp", "desc").limit(100).get(),
        getAllBlocks(),
      ]);

      const logEvents = logsSnapshot.docs.map((doc) => {
        const d = doc.data();
        return { source: "log", timestamp: d.timestamp, ...d };
      });

      const blockEvents = blocks
        .slice(-50)
        .map((block) => ({
          source: "block",
          type: "BLOCK_CREATED",
          timestamp: block.timestamp,
          blockIndex: block.index,
          hash: block.hash,
        }));

      const merged = [...logEvents, ...blockEvents].sort(
        (a, b) => new Date(b.timestamp) - new Date(a.timestamp)
      );

      res.json({ events: merged.slice(0, 150) });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

app.get(
  "/api/dashboard",
  authenticate,
  requirePermission(PERMISSIONS.VIEW_DASHBOARD),
  async (req, res) => {
    try {
      const [latestBlock, chainStatus] = await Promise.all([
        getLatestBlock(),
        validateChain(),
      ]);

      res.json({
        role: req.user.role,
        sensorsRunning: isRunning,
        latestReading: latestBlock ? latestBlock.data : null,
        latestBlockIndex: latestBlock ? latestBlock.index : null,
        blockchain: {
          valid: chainStatus.valid,
          totalBlocks: chainStatus.totalBlocks,
          issueCount: chainStatus.issues.length,
        },
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

// --- Threat Intelligence ---
app.get(
  "/api/threat-intelligence",
  authenticate,
  requirePermission(PERMISSIONS.VIEW_ALERTS),
  async (req, res) => {
    try {
      const result = await getThreatIntelligence(isRunning);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

// --- Threat Intelligence: verify & resolve a detected threat ---
app.post(
  "/api/threat-intelligence/resolve",
  authenticate,
  requirePermission(PERMISSIONS.VIEW_ALERTS),
  async (req, res) => {
    const { threatType, target, actionTaken } = req.body;

    if (!threatType) {
      return res.status(400).json({ error: "threatType is required." });
    }

    try {
      const resolution = await resolveThreat(
        threatType,
        target,
        req.user.email,
        actionTaken || "VERIFIED_LEGITIMATE"
      );

      res.json({
        success: true,
        message: `${threatType} verified and resolved. Alert removed from live detections.`,
        resolution,
      });
    } catch (err) {
      console.error("Failed to resolve threat:", err.message);
      res.status(500).json({ error: err.message });
    }
  }
);

// --- Threat Intelligence: simulate an attack ---
app.post(
  "/api/threat-intelligence/simulate",
  authenticate,
  requirePermission(PERMISSIONS.TRIGGER_ATTACK_SIMULATION),
  async (req, res) => {
    const { threatType, target } = req.body;

    try {
      const result = await simulateThreat(
        threatType || "Brute Force Attempt",
        target || req.user.email
      );

      res.json(result);
    } catch (err) {
      console.error("Failed to simulate threat:", err.message);
      res.status(500).json({ error: err.message });
    }
  }
);

// --- Alerts ---
const ACTIVITY_ALERT_TYPES = {
  USER_CREATED: { title: "User Created", severity: "Info" },
  USER_ACTIVATED: { title: "User Activated", severity: "Info" },
  USER_DEACTIVATED: { title: "User Deactivated", severity: "Medium" },
  PASSWORD_RESET_BY_ADMIN: { title: "Password Reset by Admin", severity: "Medium" },
  PASSWORD_CHANGED: { title: "Password Changed", severity: "Info" },
  PROFILE_UPDATED: { title: "Profile Updated", severity: "Info" },
  REPORT_GENERATED: { title: "Report Generated", severity: "Info" },
  REPORT_DOWNLOADED: { title: "Report Downloaded", severity: "Info" },
  LOGIN: { title: "User Logged In", severity: "Info" },
  LOGIN_FAILED: { title: "Failed Login Attempt", severity: "Low" },
  ATTACK_SIMULATION_SCAN_RUN: { title: "Attack Simulation Scan Run", severity: "Info" },
  BLOCK_RESTORED: { title: "Block Restored from Backup", severity: "Medium" },
  EMERGENCY_LOCKDOWN_ACTIVATED: { title: "Emergency Lockdown Activated", severity: "High" },
  EMERGENCY_LOCKDOWN_LIFTED: { title: "Emergency Lockdown Lifted", severity: "Info" },
};

function describeActivityLog(log) {
  switch (log.type) {
    case "USER_CREATED":
      return `${log.actor} created a ${(log.targetRole || "").replace("_", " ")} account for ${log.targetEmail}`;
    case "USER_ACTIVATED":
      return `${log.actor} activated account ${log.targetEmail}`;
    case "USER_DEACTIVATED":
      return `${log.actor} deactivated account ${log.targetEmail}`;
    case "PASSWORD_RESET_BY_ADMIN":
      return `${log.actor} reset the password for ${log.targetEmail}`;
    case "PASSWORD_CHANGED":
      return `${log.actor} changed their own password`;
    case "PROFILE_UPDATED":
      return `${log.actor} updated their profile (${(log.changes || []).join(", ")})`;
    case "REPORT_GENERATED":
      return `${log.actor} generated a report (${log.from} to ${log.to}, ${log.blockCount} block(s))`;
    case "REPORT_DOWNLOADED":
      return `${log.actor} downloaded a report as ${(log.format || "").toUpperCase()} (${log.from} to ${log.to})`;
    case "LOGIN":
      return `${log.email} logged in as ${(log.role || "").replace("_", " ")}`;
    case "LOGIN_FAILED":
      return `Failed login attempt for ${log.email}`;
    case "ATTACK_SIMULATION_SCAN_RUN":
      return `${log.actor} scanned ${log.target} (${log.portsScanned} ports, ${log.openPorts} open, ${log.riskyPorts} flagged as risky)`;
    case "BLOCK_RESTORED":
      return `${log.actor} restored Block ${log.blockIndex} from backup`;
    case "EMERGENCY_LOCKDOWN_ACTIVATED":
      return `${log.actor} locked down ${(log.rolesLocked || []).join(", ")} — ${log.accountsLocked} account(s) deactivated`;
    case "EMERGENCY_LOCKDOWN_LIFTED":
      return `${log.actor} lifted the lockdown — ${log.accountsRestored} account(s) reactivated`;
    default:
      return log.type;
  }
}

app.get(
  "/api/alerts",
  authenticate,
  requirePermission(PERMISSIONS.VIEW_ALERTS),
  async (req, res) => {
    try {
      const [threatResult, logsSnapshot] = await Promise.all([
        getThreatIntelligence(isRunning),
        db.collection("auditLogs").orderBy("timestamp", "desc").limit(100).get(),
      ]);

      const securityAlerts = threatResult.detections.map((d) => ({
        category: "security",
        type: d.threat,
        severity: d.severity,
        title: d.threat,
        description: d.detail,
        recommendedAction: d.recommendedAction,
        timestamp: d.timestamp,
        targetUid: d.targetUid || null,
        targetEmail: d.targetEmail || null,
        targetAlreadyInactive: d.targetAlreadyInactive ?? null,
      }));

      const activityAlerts = logsSnapshot.docs
        .map((doc) => doc.data())
        .filter((log) => ACTIVITY_ALERT_TYPES[log.type])
        .map((log) => ({
          category: "activity",
          type: log.type,
          severity: ACTIVITY_ALERT_TYPES[log.type].severity,
          title: ACTIVITY_ALERT_TYPES[log.type].title,
          description: describeActivityLog(log),
          recommendedAction: null,
          timestamp: log.timestamp,
        }));

      const alerts = [...securityAlerts, ...activityAlerts].sort(
        (a, b) => new Date(b.timestamp) - new Date(a.timestamp)
      );

      res.json({ alerts });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

// --- Report data ---
app.get(
  "/api/reports",
  authenticate,
  requirePermission(PERMISSIONS.VIEW_REPORTS),
  async (req, res) => {
    const { from, to } = req.query;

    if (!from || !to) {
      return res.status(400).json({
        error: "Both 'from' and 'to' dates are required.",
      });
    }

    try {
      const report = await buildReportData(from, to, {
        email: req.user.email,
        role: req.user.role,
      });

      await db.collection("auditLogs").add({
        type: "REPORT_GENERATED",
        actor: req.user.email,
        actorRole: req.user.role,
        from,
        to,
        blockCount: report.summary.totalBlocks,
        timestamp: new Date().toISOString(),
      });

      res.json(report);
    } catch (err) {
      console.error("Report generation failed:", err.message);
      res.status(500).json({ error: err.message });
    }
  }
);

// --- Report download as PDF or DOCX ---
app.get(
  "/api/reports/download",
  authenticate,
  requirePermission(PERMISSIONS.VIEW_REPORTS),
  async (req, res) => {
    const { from, to, format } = req.query;

    if (!from || !to) {
      return res.status(400).json({
        error: "Both 'from' and 'to' dates are required.",
      });
    }

    try {
      const report = await buildReportData(from, to, {
        email: req.user.email,
        role: req.user.role,
      });

      const filenameBase = `OT-Security-Report_${from}_to_${to}`;

      await db.collection("auditLogs").add({
        type: "REPORT_DOWNLOADED",
        actor: req.user.email,
        actorRole: req.user.role,
        from,
        to,
        format: format === "docx" ? "docx" : "pdf",
        timestamp: new Date().toISOString(),
      });

      if (format === "docx") {
        const buffer = await renderDocx(report);

        res.setHeader(
          "Content-Type",
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        );

        res.setHeader(
          "Content-Disposition",
          `attachment; filename="${filenameBase}.docx"`
        );

        return res.send(buffer);
      }

      const buffer = await renderPdf(report);

      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${filenameBase}.pdf"`
      );

      res.send(buffer);
    } catch (err) {
      console.error("Report download failed:", err.message);
      res.status(500).json({ error: err.message });
    }
  }
);

// --- Confirms Firestore is reachable on startup ---
async function testFirestoreConnection() {
  try {
    await db.collection("_healthcheck").limit(1).get();
    console.log("[INFO] [DATABASE] Firestore connection verified successfully.");
  } catch (err) {
    console.error("[ERROR] [DATABASE] Firestore connection failed:", err.message);
  }
}

// --- Sensor pipeline: OFF by default ---
let stopSimulatorFn = null;
let isRunning = false;

function runSensorPipeline() {
  stopSimulatorFn = startSimulator(async (reading) => {
    try {
      const block = await addSensorReadingToChain(reading);

      console.log(
        `[INFO] [BLOCKCHAIN] Block #${block.index} minted | Hash: ${block.hash.slice(0, 16)}...`
      );
    } catch (err) {
      console.error("[ERROR] [BLOCKCHAIN] Failed to add block:", err.message);
    }
  }, 5000);

  isRunning = true;
}

// POST /api/sensors/start
app.post(
  "/api/sensors/start",
  authenticate,
  requirePermission(PERMISSIONS.VIEW_LIVE_SENSORS),
  (req, res) => {
    if (isRunning) {
      return res.json({
        message: "Sensor simulator is already running.",
        running: true,
      });
    }

    runSensorPipeline();

    res.json({
      message: "Sensor simulator started.",
      running: true,
    });
  }
);

// POST /api/sensors/stop
app.post(
  "/api/sensors/stop",
  authenticate,
  requirePermission(PERMISSIONS.VIEW_LIVE_SENSORS),
  (req, res) => {
    if (!isRunning || !stopSimulatorFn) {
      return res.status(400).json({
        error: "Sensor simulator is not running.",
      });
    }

    stopSimulatorFn();
    stopSimulatorFn = null;
    isRunning = false;

    res.json({
      message: "Sensor simulator stopped.",
      running: false,
    });
  }
);

// GET /api/sensors/status
app.get("/api/sensors/status", authenticate, (req, res) => {
  res.json({ running: isRunning });
});

// GET /api/sensors/profile
app.get(
  "/api/sensors/profile",
  authenticate,
  requirePermission(PERMISSIONS.VIEW_DASHBOARD),
  (req, res) => {
    res.json(getSensorSourceInfo());
  }
);

const isHttpsEnabled = process.env.HTTPS !== "false";

const sslKeyPath = path.resolve(
  process.env.SSL_KEY_PATH || path.join(__dirname, "certs", "server.key")
);

const sslCertPath = path.resolve(
  process.env.SSL_CERT_PATH || path.join(__dirname, "certs", "server.crt")
);

const httpServer = http.createServer(app);
let httpsServer = null;

if (
  isHttpsEnabled &&
  fs.existsSync(sslKeyPath) &&
  fs.existsSync(sslCertPath)
) {
  try {
    const sslOptions = {
      key: fs.readFileSync(sslKeyPath),
      cert: fs.readFileSync(sslCertPath),
    };

    httpsServer = https.createServer(sslOptions, app);
  } catch (err) {
    console.error(
      "[WARN] [TLS] Failed to initialize HTTPS with provided certs:",
      err.message
    );
  }
}

// Multiplex port for HTTPS and HTTP requests
const server = net.createServer((socket) => {
  socket.once("data", (buffer) => {
    socket.pause();
    socket.unshift(buffer);

    if (buffer[0] === 22 && httpsServer) {
      httpsServer.emit("connection", socket);
    } else {
      httpServer.emit("connection", socket);
    }

    process.nextTick(() => socket.resume());
  });

  socket.on("error", (err) => {
    const msg = String(err.message || "");

    if (
      err.code !== "ECONNRESET" &&
      err.code !== "EPIPE" &&
      err.code !== "HPE_INVALID_METHOD" &&
      !msg.includes("Parse Error")
    ) {
      console.warn("[WARN] Socket error:", err.message);
    }
  });
});

// Start server
server.listen(PORT, "0.0.0.0", async () => {
  console.log(`[INFO] [SERVER] OT Security Platform running on port ${PORT}`);

  if (httpsServer) {
    console.log(
      `[INFO] [TLS] HTTPS active: https://localhost:${PORT}`
    );
  }

  console.log(
    `[INFO] [HTTP] HTTP active:  http://localhost:${PORT}`
  );

  await testFirestoreConnection();

  console.log(
    "[INFO] [SENSORS] Sensor telemetry pipeline ready in standby (Start via POST /api/sensors/start)"
  );
});