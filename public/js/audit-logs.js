// public/js/audit-logs.js

const loadingMsg = document.getElementById("loadingMsg");
const content = document.getElementById("content");
const userEmail = document.getElementById("userEmail");
const roleBadge = document.getElementById("roleBadge");
const logoutBtn = document.getElementById("logoutBtn");

const metricTotal = document.getElementById("metricTotal");
const metricSecurity = document.getElementById("metricSecurity");
const metricAdmin = document.getElementById("metricAdmin");
const metricActors = document.getElementById("metricActors");

const auditSearchInput = document.getElementById("auditSearchInput");
const categoryFilters = document.getElementById("categoryFilters");
const exportCsvBtn = document.getElementById("exportCsvBtn");
const tbody = document.getElementById("logsTableBody");
const summaryText = document.getElementById("summaryText");

let allLogs = [];
let activeCategory = "all";

function categorizeLog(type) {
  if (type === "LOGIN" || type === "LOGIN_FAILED" || type === "ACCOUNT_LOCKED") {
    return { cat: "auth", badgeCls: "badge-auth", label: "Authentication" };
  }
  if (type.startsWith("USER_") || type.startsWith("PASSWORD_") || type === "PROFILE_UPDATED") {
    return { cat: "user", badgeCls: "badge-user", label: "Identity & Access" };
  }
  if (type.startsWith("REPORT_")) {
    return { cat: "report", badgeCls: "badge-report", label: "Audit Report" };
  }
  return { cat: "security", badgeCls: "badge-security", label: "System Security" };
}

function describeLogDetailed(log) {
  switch (log.type) {
    case "LOGIN":
      return `User <strong>${escapeHtml(log.email || "—")}</strong> authenticated successfully as <em>${escapeHtml((log.role || "").replace("_", " "))}</em>.`;
    case "LOGIN_FAILED":
      return `Authentication failed for <strong>${escapeHtml(log.email || "—")}</strong> (Reason: ${escapeHtml(log.reason || "invalid credentials")}).`;
    case "ACCOUNT_LOCKED":
      return `Account <strong>${escapeHtml(log.email || "—")}</strong> temporarily locked due to repeated authentication failures.`;
    case "USER_CREATED":
      return `Created new <strong>${escapeHtml((log.targetRole || "").replace("_", " "))}</strong> account for <code>${escapeHtml(log.targetEmail || "—")}</code>.`;
    case "USER_ACTIVATED":
      return `Reactivated user account for <code>${escapeHtml(log.targetEmail || "—")}</code>.`;
    case "USER_DEACTIVATED":
      return `Deactivated user account for <code>${escapeHtml(log.targetEmail || "—")}</code>.`;
    case "PASSWORD_RESET_BY_ADMIN":
      return `Administrative password reset performed for <code>${escapeHtml(log.targetEmail || "—")}</code> (${escapeHtml(log.targetRole || "user")}).`;
    case "PASSWORD_CHANGED":
      return `User updated their account password.`;
    case "PROFILE_UPDATED":
      return `Profile attributes modified: ${(log.changes || []).map(c => `<code>${escapeHtml(c)}</code>`).join(", ") || "name/email"}.`;
    case "REPORT_GENERATED":
      return `Security audit report generated for period <strong>${escapeHtml(log.from)}</strong> to <strong>${escapeHtml(log.to)}</strong> (${log.blockCount || 0} blocks analyzed).`;
    case "REPORT_DOWNLOADED":
      return `Downloaded compliance report (${escapeHtml((log.format || "pdf").toUpperCase())}) covering ${escapeHtml(log.from)} to ${escapeHtml(log.to)}.`;
    case "ATTACK_SIMULATION_SCAN_RUN":
      return `Port/service security scan executed against target <code>${escapeHtml(log.target)}</code> (${log.portsScanned || 0} ports scanned, ${log.openPorts || 0} open, ${log.riskyPorts || 0} risky).`;
    case "BLOCK_RESTORED":
      return `Restored Block #${log.blockIndex} from write-once backup to repair chain integrity.`;
    case "EMERGENCY_LOCKDOWN_ACTIVATED":
      return `Emergency lockdown enforced on roles: [${(log.rolesLocked || []).join(", ")}] — ${log.accountsLocked || 0} account(s) deactivated.`;
    case "EMERGENCY_LOCKDOWN_LIFTED":
      return `Emergency lockdown lifted — ${log.accountsRestored || 0} account(s) reactivated.`;
    default:
      return escapeHtml(log.type.replace(/_/g, " "));
  }
}

window.togglePayload = function(btn) {
  const box = btn.nextElementSibling;
  if (!box) return;
  if (box.style.display === "block") {
    box.style.display = "none";
    btn.textContent = "View Raw Payload";
  } else {
    box.style.display = "block";
    btn.textContent = "Hide Payload";
  }
};

function renderAuditTable() {
  const query = (auditSearchInput.value || "").trim().toLowerCase();

  const filtered = allLogs.filter((log) => {
    const meta = categorizeLog(log.type);
    if (activeCategory !== "all" && meta.cat !== activeCategory) {
      return false;
    }

    if (!query) return true;

    const actor = (log.actor || log.email || "").toLowerCase();
    const type = (log.type || "").toLowerCase();
    const target = (log.targetEmail || log.target || "").toLowerCase();
    const desc = describeLogDetailed(log).toLowerCase();

    return actor.includes(query) || type.includes(query) || target.includes(query) || desc.includes(query);
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; padding:36px; color:var(--slate-500);">No audit records match the selected filters.</td></tr>`;
    summaryText.textContent = `Showing 0 of ${allLogs.length} total events.`;
    return;
  }

  tbody.innerHTML = filtered
    .map((log) => {
      const meta = categorizeLog(log.type);
      const dateStr = new Date(log.timestamp).toLocaleString();
      const actorName = log.actor || log.email || "System";
      const actorRole = log.actorRole || log.role;
      const rawJson = JSON.stringify(log, null, 2);

      return `
        <tr>
          <td style="font-size:12.5px; color:var(--slate-500); white-space:nowrap; vertical-align:top; font-family:var(--font-mono);">
            ${dateStr}
          </td>
          <td style="vertical-align:top;">
            <span class="audit-type-badge ${meta.badgeCls}">${meta.label}</span>
            <div style="font-size:11px; font-weight:600; color:var(--slate-500); margin-top:4px; font-family:var(--font-mono);">${escapeHtml(log.type)}</div>
          </td>
          <td style="vertical-align:top;">
            <div class="actor-pill">
              <strong>${escapeHtml(actorName)}</strong>
            </div>
            ${actorRole ? `<div style="margin-top:4px;"><span class="actor-role-chip">${escapeHtml(actorRole.replace("_", " "))}</span></div>` : ""}
          </td>
          <td style="vertical-align:top;">
            <div class="audit-details-text">${describeLogDetailed(log)}</div>
            <button class="audit-raw-btn" onclick="togglePayload(this)">View Raw Payload</button>
            <div class="audit-raw-box">${escapeHtml(rawJson)}</div>
          </td>
        </tr>
      `;
    })
    .join("");

  summaryText.textContent = `Displaying ${filtered.length} of ${allLogs.length} audit trail event(s).`;
}

function updateMetrics() {
  metricTotal.textContent = allLogs.length;

  const securityTypes = new Set([
    "LOGIN_FAILED", "ACCOUNT_LOCKED", "BLOCK_RESTORED",
    "ATTACK_SIMULATION_SCAN_RUN", "EMERGENCY_LOCKDOWN_ACTIVATED"
  ]);
  const securityCount = allLogs.filter((l) => securityTypes.has(l.type)).length;
  metricSecurity.textContent = securityCount;

  const adminTypes = new Set([
    "USER_CREATED", "USER_ACTIVATED", "USER_DEACTIVATED",
    "PASSWORD_RESET_BY_ADMIN", "EMERGENCY_LOCKDOWN_LIFTED"
  ]);
  const adminCount = allLogs.filter((l) => adminTypes.has(l.type)).length;
  metricAdmin.textContent = adminCount;

  const uniqueActors = new Set(allLogs.map((l) => l.actor || l.email).filter(Boolean));
  metricActors.textContent = uniqueActors.size;
}

function exportCsv() {
  if (allLogs.length === 0) {
    alert("No audit logs available to export.");
    return;
  }

  const headers = ["Timestamp", "Type", "Category", "Actor", "Actor_Role", "Target", "Summary"];
  const rows = allLogs.map((l) => {
    const meta = categorizeLog(l.type);
    const summary = describeLogDetailed(l).replace(/<[^>]+>/g, ""); // strip HTML tags
    return [
      `"${l.timestamp || ""}"`,
      `"${l.type || ""}"`,
      `"${meta.label}"`,
      `"${l.actor || l.email || "System"}"`,
      `"${l.actorRole || l.role || ""}"`,
      `"${l.targetEmail || l.target || ""}"`,
      `"${summary.replace(/"/g, '""')}"`,
    ];
  });

  const csvContent = [headers.join(","), ...rows.map((r) => r.join(","))].join("\r\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `OTSecurity-Audit-Trail_${new Date().toISOString().split("T")[0]}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

categoryFilters.addEventListener("click", (e) => {
  const btn = e.target.closest(".audit-filter-chip");
  if (!btn) return;
  categoryFilters.querySelectorAll(".audit-filter-chip").forEach((b) => b.classList.remove("active"));
  btn.classList.add("active");
  activeCategory = btn.dataset.cat;
  renderAuditTable();
});

auditSearchInput.addEventListener("input", renderAuditTable);
exportCsvBtn.addEventListener("click", exportCsv);

async function loadAuditLogs() {
  const response = await fetch(`${BACKEND_URL}/api/audit-logs`, { credentials: "include" });
  const data = await response.json();

  if (!data.logs) {
    summaryText.textContent = "Could not load audit logs.";
    return;
  }

  allLogs = data.logs;
  updateMetrics();
  renderAuditTable();
}

async function init() {
  const user = await guardPage();
  if (!user) return;

  await loadAuditLogs();

  loadingMsg.style.display = "none";
  content.style.display = "block";
}

init();
