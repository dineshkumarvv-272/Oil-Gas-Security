/**
 * public/js/risk-assessment.js
 *
 * Evaluates operational risk across process safety, cryptographic integrity,
 * and cyber security posture. Provides 1-click remediation actions.
 *
 * Uses event delegation for 100% button reliability and strict CSP compliance.
 */

"use strict";

const loadingMsg = document.getElementById("loadingMsg");
const content = document.getElementById("content");
const userEmail = document.getElementById("userEmail");
const roleBadge = document.getElementById("roleBadge");
const logoutBtn = document.getElementById("logoutBtn");
const riskHero = document.getElementById("riskHero");
const factorList = document.getElementById("factorList");
const sensorGauges = document.getElementById("sensorGauges");
const refreshRiskBtn = document.getElementById("refreshRiskBtn");
const toast = document.getElementById("toast");

const SAFE_RANGES = {
  temperature: { min: 60, max: 90, unit: "°C" },
  pressure: { min: 100, max: 140, unit: "PSI" },
  flowRate: { min: 400, max: 600, unit: "L/min" },
};

function showToast(message, type = "success") {
  if (!toast) return;
  toast.textContent = message;
  toast.style.background = type === "error" ? "var(--danger)" : "var(--success)";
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

function evaluateRisk(dashboardData, threatData) {
  const factors = [];
  let score = 0; // Higher = riskier (0 = nominal, 100 = critical)

  // 1. Blockchain Integrity (Weight: 40)
  if (!dashboardData.blockchain?.valid) {
    const issues = dashboardData.blockchain?.issueCount || 1;
    factors.push({
      label: "Blockchain integrity",
      status: "warn",
      detail: `${issues} tampering issue(s) detected in the SHA-256 chain!`,
      action: "verifyChain",
      actionText: "Investigate Chain",
    });
    score += 40;
  } else {
    factors.push({
      label: "Blockchain integrity",
      status: "ok",
      detail: "Chain valid, zero unauthorized tampering detected",
    });
  }

  // 2. Sensor Monitoring Status (Weight: 20)
  if (!dashboardData.sensorsRunning) {
    factors.push({
      label: "Sensor monitoring",
      status: "warn",
      detail: "Feed is stopped — no live visibility into industrial process",
      action: "startSensors",
      actionText: "Start Feed & Clear Risk",
    });
    score += 20;
  } else {
    factors.push({
      label: "Sensor monitoring",
      status: "ok",
      detail: "Live sensor feed active and recording readings",
    });
  }

  // 3. Process Sensor Values (Weight: 10 each, 30 max)
  const r = dashboardData.latestReading;
  if (r) {
    const checks = [
      ["Temperature", r.temperature, SAFE_RANGES.temperature],
      ["Pressure", r.pressure, SAFE_RANGES.pressure],
      ["Flow Rate", r.flowRate, SAFE_RANGES.flowRate],
    ];

    checks.forEach(([label, value, range]) => {
      if (value < range.min || value > range.max) {
        factors.push({
          label,
          status: "warn",
          detail: `${value} ${range.unit} is outside safe operating range (${range.min}–${range.max} ${range.unit})`,
        });
        score += 10;
      } else {
        factors.push({
          label,
          status: "ok",
          detail: `${value} ${range.unit} — within safe operating envelope`,
        });
      }
    });
  } else {
    factors.push({
      label: "Process sensor data",
      status: "warn",
      detail: "No sensor data recorded in current session",
    });
    score += 15;
  }

  // 4. Cyber & Identity Threat Check (Weight: 10)
  const activeThreats = threatData?.detections || [];
  const bruteForceAlerts = activeThreats.filter((d) => d.threat === "Brute Force Attempt");
  if (bruteForceAlerts.length > 0) {
    factors.push({
      label: "Authentication Security",
      status: "warn",
      detail: `${bruteForceAlerts.length} active brute-force attack alert(s) detected`,
      action: "viewThreats",
      actionText: "Verify in Threat Intel →",
    });
    score += 10;
  } else {
    factors.push({
      label: "Authentication Security",
      status: "ok",
      detail: "No active brute-force attempts or account lockouts",
    });
  }

  score = Math.min(score, 100);
  const safetyScore = 100 - score;

  let level = "low";
  if (safetyScore < 60) level = "high";
  else if (safetyScore < 90) level = "medium";

  return { level, safetyScore, factors, reading: r };
}

function renderRisk({ level, safetyScore, factors, reading }) {
  const heroContent = {
    low: { title: "Low Risk — System Clean", desc: "All operational systems running within nominal safety bounds.", badge: "NOMINAL POSTURE" },
    medium: { title: "Moderate Risk — Action Advised", desc: "One or more operational factors require investigation.", badge: "ATTENTION REQUIRED" },
    high: { title: "Elevated Risk — Immediate Action", desc: "Critical process deviation or security alert detected.", badge: "ELEVATED RISK" },
  }[level];

  riskHero.innerHTML = `
    <div class="risk-hero-card ${level}">
      <div style="flex: 1;">
        <span class="status-pill ${level === "low" ? "nominal" : level === "medium" ? "warning" : "critical"}" style="margin-bottom: 10px; display: inline-flex;">
          <span class="status-dot"></span>
          ${heroContent.badge}
        </span>
        <h2 style="font-size: 22px; font-weight: 700; margin-bottom: 6px;">${heroContent.title}</h2>
        <p style="font-size: 13.5px; color: var(--slate-500); max-width: 680px; margin: 0;">${heroContent.desc}</p>
      </div>

      <div class="risk-score-badge">
        <div class="score-dial">
          <span>${safetyScore}</span>
          <span class="sub">SAFETY</span>
        </div>
      </div>
    </div>
  `;

  factorList.innerHTML = factors
    .map((f) => {
      let actionBtn = "";
      if (f.action === "startSensors") {
        actionBtn = `
          <button class="btn btn-primary" style="padding:6px 14px; font-size:12px;" data-action="startSensors">
            ${escapeHtml(f.actionText)}
          </button>`;
      } else if (f.action === "verifyChain") {
        actionBtn = `
          <button class="btn btn-primary" style="padding:6px 14px; font-size:12px;" data-action="verifyChain">
            ${escapeHtml(f.actionText)}
          </button>`;
      } else if (f.action === "viewThreats") {
        actionBtn = `
          <button class="btn btn-secondary" style="padding:6px 14px; font-size:12px;" data-action="viewThreats">
            ${escapeHtml(f.actionText)}
          </button>`;
      }

      const isWarn = f.status !== "ok";

      return `
        <div class="factor-item ${isWarn ? "warn" : ""}">
          <div class="factor-header">
            <div>
              <span class="factor-title">${escapeHtml(f.label)}</span>
              <p class="factor-detail">${escapeHtml(f.detail)}</p>
            </div>
            <span class="factor-badge ${f.status === "ok" ? "pass" : "warn"}">
              ${f.status === "ok" ? "Nominal" : "Action Needed"}
            </span>
          </div>
          ${
            actionBtn
              ? `<div class="factor-actions">
                  <span style="font-size:11.5px; color:var(--slate-400);">Recommended Remediation:</span>
                  ${actionBtn}
                </div>`
              : ""
          }
        </div>`;
    })
    .join("");

  // Render Sensor Gauges
  if (sensorGauges && reading) {
    const gauges = [
      { label: "Boiler Temperature", val: reading.temperature, range: SAFE_RANGES.temperature },
      { label: "Line Pressure", val: reading.pressure, range: SAFE_RANGES.pressure },
      { label: "Cooling Flow Rate", val: reading.flowRate, range: SAFE_RANGES.flowRate },
    ];

    sensorGauges.innerHTML = gauges
      .map(({ label, val, range }) => {
        const isWarn = val < range.min || val > range.max;
        const pct = Math.max(0, Math.min(100, Math.round(((val - range.min) / (range.max - range.min)) * 100)));

        return `
          <div class="gauge-card">
            <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: var(--slate-400);">${escapeHtml(label)}</div>
            <div class="gauge-val">${val} <span style="font-size: 14px; font-weight: 500; color: var(--slate-400);">${range.unit}</span></div>
            <div class="gauge-bar-bg">
              <div class="gauge-bar-fill ${isWarn ? "warn" : ""}" style="width: ${pct}%"></div>
            </div>
            <div class="gauge-labels">
              <span>Min: ${range.min}</span>
              <span>Safe Envelope</span>
              <span>Max: ${range.max}</span>
            </div>
          </div>`;
      })
      .join("");
  }
}

// 1-Click Action to start sensor pipeline and re-evaluate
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

    showToast("Sensor feed activated. Safety index updated.");
    await evaluateAndRender();
  } catch (err) {
    console.error("Start sensor error:", err);
    showToast(err.message, "error");
  }
}

// Event delegation for all buttons inside factorList
factorList.addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-action]");
  if (!btn) return;

  const action = btn.dataset.action;
  btn.disabled = true;
  btn.style.opacity = "0.6";

  if (action === "startSensors") {
    await startSensorPipeline();
  } else if (action === "verifyChain") {
    window.location.href = "integrity-verification.html";
  } else if (action === "viewThreats") {
    window.location.href = "threat-intelligence.html";
  }
});

async function evaluateAndRender() {
  try {
    const [dashRes, threatRes] = await Promise.all([
      fetch(`${BACKEND_URL}/api/dashboard`, { credentials: "include" }),
      fetch(`${BACKEND_URL}/api/threat-intelligence`, { credentials: "include" }),
    ]);

    const dashData = await dashRes.json();
    const threatData = await threatRes.json();

    const result = evaluateRisk(dashData, threatData);
    renderRisk(result);
  } catch (err) {
    console.error("Failed to evaluate risk:", err);
    showToast("Failed to refresh risk evaluation.", "error");
  }
}

async function init() {
  const user = await guardPage();
  if (!user) return;

  if (userEmail) userEmail.textContent = user.email;
  if (roleBadge) roleBadge.textContent = user.role.replace(/_/g, " ");

  await evaluateAndRender();

  if (loadingMsg) loadingMsg.style.display = "none";
  if (content) content.style.display = "block";
}

if (logoutBtn) {
  logoutBtn.addEventListener("click", async () => {
    await fetch(`${BACKEND_URL}/api/auth/logout`, { method: "POST", credentials: "include" });
    window.location.href = "login.html";
  });
}

if (refreshRiskBtn) {
  refreshRiskBtn.addEventListener("click", async () => {
    showToast("Recalculating operational risk...");
    await evaluateAndRender();
  });
}

init();