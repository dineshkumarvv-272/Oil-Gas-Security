/**
 * services/threat-intelligence.js
 *
 * Classifies live system state into known threat categories, using this
 * system's own blockchain validation, audit logs, and sensor status.
 *
 * Supports interactive threat verification and resolution so administrators
 * can verify legitimate activity or clear brute force/tamper alerts.
 */

const { db } = require("../config/firebase");
const { validateChain } = require("./blockchainEngine");
const bruteForceGuard = require("./bruteForceGuard");

// Reference threat catalog mapped to MITRE ATT&CK for ICS
const CATALOG = [
  {
    threat: "Brute Force Attempt",
    mitreId: "T0812",
    tactic: "Initial Access",
    severity: "High",
    description: "Repeated failed authentication attempts against an OT operator or administrator account in a short window.",
  },
  {
    threat: "Blockchain Tamper Attempt",
    mitreId: "T0816",
    tactic: "Impair Process Control",
    severity: "Critical",
    description: "A block's stored SHA-256 hash no longer matches its recomputed hash, or cryptographic link is severed.",
  },
  {
    threat: "Sensor Feed Anomaly",
    mitreId: "T0826",
    tactic: "Loss of Availability",
    severity: "Medium",
    description: "Telemetry generation is offline or stalled — process values (temp/pressure/flow) have no live visibility.",
  },
  {
    threat: "Unauthorized Access Attempt",
    mitreId: "T0886",
    tactic: "Privilege Escalation",
    severity: "High",
    description: "A request was rejected by role-based access control (insufficient RBAC permissions).",
  },
];

// Curated CISA ICS Advisories & Threat Feeds for Industrial Control Systems
const ICS_ADVISORIES = [
  {
    id: "ICSA-24-118-01",
    title: "Modbus/TCP Function Code Unauthorized Injection",
    severity: "High",
    affectedProtocols: "Modbus/TCP (Port 502)",
    remediation: "Enforce network segmentation between IT and OT networks; isolate PLC controllers behind OT firewall.",
  },
  {
    id: "ICSA-24-092-03",
    title: "DNP3 Outstation Buffer Overflow in Substation RTUs",
    severity: "Critical",
    affectedProtocols: "DNP3 (Port 20000)",
    remediation: "Restrict DNP3 traffic to authorized control-center IP addresses; upgrade RTU firmware.",
  },
  {
    id: "ICSA-23-340-02",
    title: "Clear-text Remote Administration Exposure",
    severity: "High",
    affectedProtocols: "Telnet (Port 23), FTP (Port 21)",
    remediation: "Disable legacy unencrypted management services; mandate SSH with key-based authentication.",
  },
];

// Looks up a user's uid by email so the frontend can offer direct actions
async function findUserByEmail(email) {
  if (!email || email === "unknown") return null;
  try {
    const snapshot = await db.collection("users").where("email", "==", email).limit(1).get();
    if (snapshot.empty) return null;
    const data = snapshot.docs[0].data();
    return { uid: data.uid, role: data.role, isActive: data.isActive };
  } catch {
    return null;
  }
}

// Loads verified/resolved threats from Firestore
async function getResolvedThreats() {
  const map = new Map();
  const list = [];
  try {
    const snapshot = await db
      .collection("threatResolutions")
      .orderBy("resolvedAt", "desc")
      .limit(20)
      .get();

    snapshot.docs.forEach((doc) => {
      const data = doc.data();
      map.set(doc.id, data);
      list.push(data);
    });
  } catch (err) {
    console.error("Threat intel: failed to read threatResolutions:", err.message);
  }
  return { map, list };
}

// Resolves and clears a detected threat (e.g., verifying brute-force attack)
async function resolveThreat(threatType, target, resolvedBy, actionTaken = "VERIFIED_LEGITIMATE") {
  const safeTarget = String(target || "system").trim().toLowerCase();
  const safeType = String(threatType || "Generic").trim();
  const docId = `${safeType}_${safeTarget}`.replace(/[^a-zA-Z0-9_-]/g, "_").toLowerCase();

  const resolutionData = {
    id: docId,
    threat: safeType,
    target: safeTarget,
    resolvedBy: resolvedBy || "System Admin",
    resolvedAt: new Date().toISOString(),
    actionTaken,
    status: "Resolved",
  };

  // 1. Save resolution to Firestore so it persists across restarts
  await db.collection("threatResolutions").doc(docId).set(resolutionData);

  // 2. If Brute Force, clear in-memory lockout in bruteForceGuard
  if (safeType === "Brute Force Attempt" && target) {
    bruteForceGuard.clearAttempts(target);
  }

  // 3. Record an audit log entry for compliance
  await db.collection("auditLogs").add({
    type: "THREAT_RESOLVED",
    actor: resolvedBy || "System Admin",
    threat: safeType,
    target: safeTarget,
    actionTaken,
    timestamp: new Date().toISOString(),
  });

  return resolutionData;
}

// Simulates an attack detection for testing & demonstration
async function simulateThreat(threatType, target = "miniprojectot272@gmail.com") {
  if (threatType === "Brute Force Attempt") {
    // Write 5 failed login logs into auditLogs
    for (let i = 0; i < 5; i++) {
      await db.collection("auditLogs").add({
        type: "LOGIN_FAILED",
        email: target,
        reason: "Simulated brute-force detection test",
        timestamp: new Date().toISOString(),
      });
      bruteForceGuard.recordFailure(target);
    }
    // Delete any prior resolution for this target so it shows up fresh
    const docId = `brute_force_attempt_${target}`.replace(/[^a-zA-Z0-9_-]/g, "_").toLowerCase();
    try {
      await db.collection("threatResolutions").doc(docId).delete();
    } catch {}
    return { success: true, message: `Simulated brute force attack on ${target}` };
  } else if (threatType === "Unauthorized Access Attempt") {
    await db.collection("auditLogs").add({
      type: "ACCESS_DENIED",
      email: target,
      route: "/api/blockchain/tamper",
      reason: "Simulated unauthorized privilege escalation",
      timestamp: new Date().toISOString(),
    });
    return { success: true, message: `Simulated unauthorized access attempt by ${target}` };
  }

  throw new Error("Unsupported threat simulation type.");
}

async function detectBruteForce(resolvedMap) {
  const detections = [];
  try {
    const snapshot = await db
      .collection("auditLogs")
      .where("type", "==", "LOGIN_FAILED")
      .orderBy("timestamp", "desc")
      .limit(50)
      .get();

    const attemptsByUser = {};
    snapshot.docs.forEach((doc) => {
      const d = doc.data();
      const key = (d.email || d.userId || "unknown").toLowerCase();
      attemptsByUser[key] = attemptsByUser[key] || [];
      attemptsByUser[key].push(d);
    });

    for (const [user, attempts] of Object.entries(attemptsByUser)) {
      const docId = `brute_force_attempt_${user}`.replace(/[^a-zA-Z0-9_-]/g, "_").toLowerCase();
      const resolution = resolvedMap.get(docId);

      // Only count attempts that occurred AFTER the last resolution (if any)
      const relevantAttempts = resolution
        ? attempts.filter((a) => new Date(a.timestamp).getTime() > new Date(resolution.resolvedAt).getTime())
        : attempts;

      if (relevantAttempts.length >= 5) {
        const matchedUser = await findUserByEmail(user);

        detections.push({
          id: docId,
          threat: "Brute Force Attempt",
          mitreId: "T0812",
          mitreTactic: "Initial Access",
          severity: "High",
          detail: `${relevantAttempts.length} failed login attempts detected for ${user}.`,
          recommendedAction: "Verify legitimate user activity and clear lockout, or reset account credentials.",
          source: "auditLogs",
          timestamp: relevantAttempts[0].timestamp,
          targetUid: matchedUser ? matchedUser.uid : null,
          targetEmail: user,
          targetAlreadyInactive: matchedUser ? !matchedUser.isActive : null,
          canVerify: true,
        });
      }
    }
  } catch (err) {
    console.error("Threat intel: brute force check failed:", err.message);
  }
  return detections;
}

async function detectChainTamper() {
  const detections = [];
  try {
    const result = await validateChain();
    if (!result.valid) {
      detections.push({
        id: "blockchain_tamper_attempt",
        threat: "Blockchain Tamper Attempt",
        mitreId: "T0816",
        mitreTactic: "Impair Process Control",
        severity: "Critical",
        detail: `Chain validation failed: ${result.issues.length} issue(s) detected in the SHA-256 ledger.`,
        recommendedAction: "Investigate affected blocks immediately and restore ledger from backup.",
        source: "blockchainEngine",
        timestamp: new Date().toISOString(),
        canRestoreChain: true,
      });
    }
  } catch (err) {
    console.error("Threat intel: chain validation check failed:", err.message);
  }
  return detections;
}

async function detectUnauthorizedAccess(resolvedMap) {
  const detections = [];
  try {
    const snapshot = await db
      .collection("auditLogs")
      .where("type", "==", "ACCESS_DENIED")
      .orderBy("timestamp", "desc")
      .limit(10)
      .get();

    for (const doc of snapshot.docs) {
      const d = doc.data();
      const user = (d.email || d.userId || "Unknown user").toLowerCase();
      const docId = `unauthorized_access_attempt_${user}`.replace(/[^a-zA-Z0-9_-]/g, "_").toLowerCase();
      const resolution = resolvedMap.get(docId);

      if (resolution && new Date(d.timestamp).getTime() <= new Date(resolution.resolvedAt).getTime()) {
        continue;
      }

      detections.push({
        id: docId,
        threat: "Unauthorized Access Attempt",
        mitreId: "T0886",
        mitreTactic: "Privilege Escalation",
        severity: "High",
        detail: `${user} attempted to access ${d.route || "a restricted route"} without permission.`,
        recommendedAction: "Review role assignment in User Management or dismiss if audited.",
        source: "auditLogs",
        timestamp: d.timestamp,
        targetEmail: user,
        canVerify: true,
      });
    }
  } catch (err) {
    console.error("Threat intel: access check failed:", err.message);
  }
  return detections;
}

function detectSensorAnomaly(isRunning, resolvedMap) {
  if (!isRunning) {
    const docId = "sensor_feed_anomaly_sensorsimulator";
    const resolution = resolvedMap.get(docId);

    // If dismissed within the past 30 minutes, suppress
    if (resolution && Date.now() - new Date(resolution.resolvedAt).getTime() < 30 * 60 * 1000) {
      return [];
    }

    return [
      {
        id: docId,
        threat: "Sensor Feed Anomaly",
        mitreId: "T0826",
        mitreTactic: "Loss of Availability",
        severity: "Medium",
        detail: "Sensor simulator is currently stopped — no live readings are being recorded.",
        recommendedAction: "Start the sensor pipeline if continuous monitoring is required.",
        source: "sensorSimulator",
        timestamp: new Date().toISOString(),
        canStartSensors: true,
        canVerify: true,
      },
    ];
  }
  return [];
}

/**
 * @param {boolean} isRunning - whether the sensor simulator is currently active
 * @returns {Promise<{ detections: object[], catalog: object[], advisories: object[], resolvedHistory: object[] }>}
 */
async function getThreatIntelligence(isRunning) {
  const { map: resolvedMap, list: resolvedHistory } = await getResolvedThreats();

  const [bruteForce, chainTamper, unauthorizedAccess] = await Promise.all([
    detectBruteForce(resolvedMap),
    detectChainTamper(),
    detectUnauthorizedAccess(resolvedMap),
  ]);
  const sensorAnomaly = detectSensorAnomaly(isRunning, resolvedMap);

  const detections = [
    ...chainTamper,
    ...bruteForce,
    ...unauthorizedAccess,
    ...sensorAnomaly,
  ].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

  return {
    detections,
    catalog: CATALOG,
    advisories: ICS_ADVISORIES,
    resolvedHistory,
  };
}

module.exports = {
  getThreatIntelligence,
  resolveThreat,
  simulateThreat,
};
