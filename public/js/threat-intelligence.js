/**
 * public/js/threat-intelligence.js
 *
 * Real-time threat classification and interactive verification center.
 * Uses event delegation for all button actions to ensure 100% reliability
 * and strict CSP compliance (no inline onclick).
 */

"use strict";

const loadingMsg = document.getElementById("loadingMsg");
const content = document.getElementById("content");
const detectionsList = document.getElementById("detectionsList");
const advisoriesList = document.getElementById("advisoriesList");
const catalogBody = document.getElementById("catalogBody");
const resolvedList = document.getElementById("resolvedList");
const activeCountEl = document.getElementById("activeCount");
const resolvedCountEl = document.getElementById("resolvedCount");
const userEmailEl = document.getElementById("userEmail");
const roleBadgeEl = document.getElementById("roleBadge");
const logoutBtn = document.getElementById("logoutBtn");
const refreshBtn = document.getElementById("refreshBtn");
const simulateBtn = document.getElementById("simulateBruteForceBtn");
const tabRow = document.getElementById("tabRow");
const toast = document.getElementById("toast");

function showToast(message, type = "success") {
  if (!toast) return;
  toast.textContent = message;
  toast.style.background = type === "error" ? "var(--danger)" : "var(--navy)";
  toast.style.display = "block";
  setTimeout(() => {
    toast.style.display = "none";
  }, 3500);
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]);
}

function severityClass(severity) {
  const s = (severity || "").toLowerCase();
  if (s === "critical") return "critical";
  if (s === "high") return "high";
  if (s === "medium") return "medium";
  return "low";
}

function formatTimestamp(ts) {
  if (!ts) return "Just now";
  try {
    const date = typeof ts.toDate === "function" ? ts.toDate() : new Date(ts);
    if (isNaN(date.getTime())) return "Recent";
    return date.toLocaleString();
  } catch {
    return "Recent";
  }
}

// Renders live threat detections with data-action attributes for event delegation
function renderDetections(detections) {
  if (activeCountEl) activeCountEl.textContent = detections ? detections.length : 0;

  if (!detections || detections.length === 0) {
    detectionsList.innerHTML = `
      <div class="clean-state-box">
        <h3 style="font-size:16px; margin-bottom:6px; font-weight:700;">No Active Threats Detected</h3>
        <p>All OT endpoints, authentication sessions, and blockchain ledgers are nominal.</p>
      </div>`;
    return;
  }

  detectionsList.innerHTML = detections
    .map((d) => {
      const sevClass = severityClass(d.severity);
      const isBruteForce = d.threat === "Brute Force Attempt";
      const isSensorAnomaly = d.threat === "Sensor Feed Anomaly";
      const isChainTamper = d.threat === "Blockchain Tamper Attempt";

      let buttonsHtml = "";
      if (isBruteForce) {
        buttonsHtml = `
          <button class="btn btn-primary" style="padding:6px 14px; font-size:12px;" data-action="verify" data-threat="${escapeHtml(d.threat)}" data-target="${escapeHtml(d.targetEmail || "")}">
            Verify & Resolve Alert
          </button>
          <button class="btn btn-outline" style="padding:6px 14px; font-size:12px;" data-action="dismiss" data-threat="${escapeHtml(d.threat)}" data-target="${escapeHtml(d.targetEmail || "")}">
            Dismiss
          </button>`;
      } else if (isSensorAnomaly) {
        buttonsHtml = `
          <button class="btn btn-primary" style="padding:6px 14px; font-size:12px;" data-action="startSensors">
            Start Sensor Pipeline
          </button>
          <button class="btn btn-outline" style="padding:6px 14px; font-size:12px;" data-action="dismiss" data-threat="${escapeHtml(d.threat)}" data-target="sensorSimulator">
            Acknowledge Offline
          </button>`;
      } else if (isChainTamper) {
        buttonsHtml = `
          <button class="btn btn-primary" style="padding:6px 14px; font-size:12px;" data-action="verifyChain">
            Investigate Chain Verification
          </button>`;
      } else {
        buttonsHtml = `
          <button class="btn btn-primary" style="padding:6px 14px; font-size:12px;" data-action="verify" data-threat="${escapeHtml(d.threat)}" data-target="${escapeHtml(d.targetEmail || "system")}">
            Verify & Acknowledge
          </button>
          <button class="btn btn-outline" style="padding:6px 14px; font-size:12px;" data-action="dismiss" data-threat="${escapeHtml(d.threat)}" data-target="${escapeHtml(d.targetEmail || "system")}">
            Dismiss
          </button>`;
      }

      return `
        <div class="alert-card ${sevClass}">
          <div class="alert-main">
            <div class="alert-top">
              <span class="alert-title">${escapeHtml(d.threat)}</span>
              <span class="severity-tag ${sevClass}">${escapeHtml(d.severity)}</span>
              ${d.mitreId ? `<span class="category-tag">MITRE ${escapeHtml(d.mitreId)}</span>` : ""}
            </div>
            <div class="alert-desc">${escapeHtml(d.detail || "")}</div>
            ${d.recommendedAction ? `<div class="alert-action">→ Action: ${escapeHtml(d.recommendedAction)}</div>` : ""}
            <div class="alert-meta">
              ${d.source ? `Source: <strong>${escapeHtml(d.source)}</strong> · ` : ""}
              Detected: ${formatTimestamp(d.timestamp)}
            </div>
          </div>
          <div class="alert-btn-row">
            ${buttonsHtml}
          </div>
        </div>`;
    })
    .join("");
}

// Renders CISA ICS advisories
function renderAdvisories(advisories) {
  if (!advisoriesList) return;
  if (!advisories || advisories.length === 0) {
    advisoriesList.innerHTML = `<p class="empty-note">No external advisories recorded.</p>`;
    return;
  }

  advisoriesList.innerHTML = advisories
    .map(
      (a) => `
      <div class="advisory-card ${severityClass(a.severity)}">
        <div class="advisory-top">
          <span class="advisory-title">${escapeHtml(a.id)}: ${escapeHtml(a.title)}</span>
          <span class="severity-tag ${severityClass(a.severity)}">${escapeHtml(a.severity)}</span>
        </div>
        <div style="font-size:12px;color:var(--navy);font-weight:600;margin-top:2px;">Target Protocol: ${escapeHtml(a.affectedProtocols)}</div>
        <div class="advisory-desc"><strong>Hardening Guidance:</strong> ${escapeHtml(a.remediation)}</div>
      </div>`
    )
    .join("");
}

// Renders MITRE ICS Catalog
function renderCatalog(catalog) {
  if (!catalogBody) return;
  if (!catalog || catalog.length === 0) {
    catalogBody.innerHTML = `<tr><td colspan="4">No catalog entries available.</td></tr>`;
    return;
  }

  catalogBody.innerHTML = catalog
    .map(
      (c) => `
      <tr>
        <td><strong>${escapeHtml(c.threat)}</strong></td>
        <td><span class="category-tag">${escapeHtml(c.mitreId || "ICS")}: ${escapeHtml(c.tactic || "General")}</span></td>
        <td><span class="severity-tag ${severityClass(c.severity)}">${escapeHtml(c.severity)}</span></td>
        <td>${escapeHtml(c.description)}</td>
      </tr>`
    )
    .join("");
}

// Renders Resolved History
function renderResolved(resolvedHistory) {
  if (resolvedCountEl) resolvedCountEl.textContent = resolvedHistory ? resolvedHistory.length : 0;
  if (!resolvedList) return;

  if (!resolvedHistory || resolvedHistory.length === 0) {
    resolvedList.innerHTML = `<div class="empty-note"><p>No resolved incidents recorded yet.</p></div>`;
    return;
  }

  resolvedList.innerHTML = `
    <table class="data-table">
      <thead>
        <tr>
          <th>Threat Category</th>
          <th>Affected Target</th>
          <th>Action Taken</th>
          <th>Verified By</th>
          <th>Resolved Date</th>
        </tr>
      </thead>
      <tbody>
        ${resolvedHistory
          .map(
            (r) => `
            <tr>
              <td><strong>${escapeHtml(r.threat)}</strong></td>
              <td><code>${escapeHtml(r.target)}</code></td>
              <td><span style="color:var(--success);font-weight:600;">${escapeHtml(r.actionTaken || "Verified")}</span></td>
              <td>${escapeHtml(r.resolvedBy || "System")}</td>
              <td>${formatTimestamp(r.resolvedAt)}</td>
            </tr>`
          )
          .join("")}
      </tbody>
    </table>`;
}

// Core action: verifies and clears a threat
async function verifyAndResolveThreat(threatType, target, actionTaken = "VERIFIED_LEGITIMATE") {
  try {
    const res = await fetch(`${BACKEND_URL}/api/threat-intelligence/resolve`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ threatType, target, actionTaken }),
    });

    const data = await res.json();
    if (!res.ok || data.error) {
      throw new Error(data.error || "Failed to resolve threat.");
    }

    showToast(`${threatType} verified and cleared.`);
    await loadData();
  } catch (err) {
    console.error("Resolution error:", err);
    showToast(err.message, "error");
  }
}

// Core action: starts the sensor pipeline
async function startSensorPipeline() {
  try {
    const res = await fetch(`${BACKEND_URL}/api/sensors/start`, {
      method: "POST",
      credentials: "include",
    });

    const data = await res.json();
    if (!res.ok && res.status !== 200) {
      throw new Error(data.error || "Failed to start sensor simulator.");
    }

    showToast("Sensor pipeline started. Live readings active.");
    await loadData();
  } catch (err) {
    console.error("Sensor start error:", err);
    showToast(err.message, "error");
  }
}

// Event delegation for all action buttons inside detectionsList
detectionsList.addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-action]");
  if (!btn) return;

  const action = btn.dataset.action;
  const threat = btn.dataset.threat;
  const target = btn.dataset.target;

  btn.disabled = true;
  btn.style.opacity = "0.6";

  if (action === "verify") {
    await verifyAndResolveThreat(threat, target, "VERIFIED_LEGITIMATE");
  } else if (action === "dismiss") {
    await verifyAndResolveThreat(threat, target, "DISMISSED_BY_ADMIN");
  } else if (action === "startSensors") {
    await startSensorPipeline();
  } else if (action === "verifyChain") {
    window.location.href = "integrity-verification.html";
  }
});

// Tab switching logic matching alerts.html
if (tabRow) {
  tabRow.addEventListener("click", (e) => {
    const btn = e.target.closest(".tab-btn");
    if (!btn) return;

    tabRow.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");

    const tab = btn.dataset.tab;
    document.querySelectorAll(".tab-content").forEach((tc) => {
      tc.style.display = tc.id === `tab-${tab}` ? "block" : "none";
    });
  });
}

async function loadData() {
  try {
    const res = await fetch(`${BACKEND_URL}/api/threat-intelligence`, {
      method: "GET",
      credentials: "include",
    });

    if (!res.ok) {
      throw new Error(`Failed to load threat intelligence (${res.status})`);
    }

    const data = await res.json();
    renderDetections(data.detections || []);
    renderAdvisories(data.advisories || []);
    renderCatalog(data.catalog || []);
    renderResolved(data.resolvedHistory || []);
  } catch (err) {
    console.error("Failed to load threat intelligence:", err);
    showToast("Failed to fetch threat intelligence data.", "error");
  }
}

async function init() {
  const user = await guardPage();
  if (!user) return;

  if (userEmailEl) userEmailEl.textContent = user.email;
  if (roleBadgeEl) roleBadgeEl.textContent = user.role.replace(/_/g, " ");

  await loadData();

  if (loadingMsg) loadingMsg.style.display = "none";
  if (content) content.style.display = "block";
}

if (logoutBtn) {
  logoutBtn.addEventListener("click", async () => {
    await fetch(`${BACKEND_URL}/api/auth/logout`, { method: "POST", credentials: "include" });
    window.location.href = "login.html";
  });
}

if (refreshBtn) {
  refreshBtn.addEventListener("click", async () => {
    showToast("Refreshing threat intelligence feed...");
    await loadData();
  });
}

if (simulateBtn) {
  simulateBtn.addEventListener("click", async () => {
    try {
      simulateBtn.disabled = true;
      simulateBtn.textContent = "Simulating...";
      const res = await fetch(`${BACKEND_URL}/api/threat-intelligence/simulate`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ threatType: "Brute Force Attempt" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Simulation failed");
      showToast("Simulated brute force attack initiated. Check Live Detections.");
      await loadData();
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      simulateBtn.disabled = false;
      simulateBtn.textContent = "Simulate Attack";
    }
  });
}

init();
