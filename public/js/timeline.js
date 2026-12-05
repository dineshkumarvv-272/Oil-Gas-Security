// public/js/timeline.js

const loadingMsg = document.getElementById("loadingMsg");
const content = document.getElementById("content");
const userEmail = document.getElementById("userEmail");
const roleBadge = document.getElementById("roleBadge");
const logoutBtn = document.getElementById("logoutBtn");

const eventCountDisplay = document.getElementById("eventCountDisplay");
const timelineFilters = document.getElementById("timelineFilters");
const timelineContainer = document.getElementById("timelineContainer");
const summaryText = document.getElementById("summaryText");

let allEvents = [];
let activeFilter = "all";

function getEventCategory(type) {
  if (type === "BLOCK_CREATED") return "block";
  if (
    type === "ATTACK_SIMULATION_SCAN_RUN" ||
    type === "BLOCK_RESTORED" ||
    type.startsWith("EMERGENCY_LOCKDOWN") ||
    type === "ACCOUNT_LOCKED"
  ) {
    return "security";
  }
  if (type === "LOGIN" || type === "LOGIN_FAILED" || type === "PASSWORD_CHANGED") {
    return "auth";
  }
  return "user";
}

function getRelativeTime(timestamp) {
  const now = new Date();
  const past = new Date(timestamp);
  const diffSec = Math.floor((now - past) / 1000);

  if (diffSec < 45) return "just now";
  if (diffSec < 90) return "1 min ago";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}h ago`;
  const diffDays = Math.floor(diffHour / 24);
  if (diffDays === 1) return "yesterday";
  return `${diffDays}d ago`;
}

function getDateGroupLabel(date) {
  const now = new Date();
  const d = new Date(date);

  const isToday =
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear();

  if (isToday) return "Today";

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    d.getDate() === yesterday.getDate() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getFullYear() === yesterday.getFullYear();

  if (isYesterday) return "Yesterday";

  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });
}

function getStoryCardMeta(ev) {
  switch (ev.type) {
    case "BLOCK_CREATED":
      return {
        title: `Sensor Data Block #${ev.blockIndex} Minted`,
        desc: `Sensor reading cryptographically sealed and appended to blockchain with SHA-256 link.`,
        extra: `
          <span class="story-badge">Hash: ${(ev.hash || "").slice(0, 16)}...</span>
          <a href="blockchain-explorer.html" class="story-link">Inspect in Ledger →</a>
        `,
      };
    case "LOGIN":
      return {
        title: `User Authentication Session`,
        desc: `<strong>${escapeHtml(ev.email || "User")}</strong> authenticated successfully as ${(ev.role || "").replace("_", " ")}.`,
        extra: `<span class="story-badge">Session Verified</span>`,
      };
    case "LOGIN_FAILED":
      return {
        title: `Failed Authentication Attempt`,
        desc: `Unsuccessful sign-in attempt recorded for <strong>${escapeHtml(ev.email || "Unknown")}</strong>.`,
        extra: `<span class="story-badge" style="color:var(--danger)">Security Alert</span>`,
      };
    case "ACCOUNT_LOCKED":
      return {
        title: `Brute Force Lockout Activated`,
        desc: `Account <strong>${escapeHtml(ev.email || "")}</strong> locked out after repeated unauthorized password attempts.`,
        extra: `<span class="story-badge" style="color:var(--danger)">Threshold Exceeded</span>`,
      };
    case "USER_CREATED":
      return {
        title: `User Account Provisioned`,
        desc: `${escapeHtml(ev.actor || "Admin")} provisioned a new ${(ev.targetRole || "").replace("_", " ")} account for <code>${escapeHtml(ev.targetEmail || "")}</code>.`,
        extra: `<span class="story-badge">Role: ${(ev.targetRole || "").toUpperCase()}</span>`,
      };
    case "USER_ACTIVATED":
      return {
        title: `User Access Reactivated`,
        desc: `Access reactivated for account <code>${escapeHtml(ev.targetEmail || "")}</code> by ${escapeHtml(ev.actor || "Admin")}.`,
        extra: "",
      };
    case "USER_DEACTIVATED":
      return {
        title: `User Access Deactivated`,
        desc: `Access revoked for account <code>${escapeHtml(ev.targetEmail || "")}</code> by ${escapeHtml(ev.actor || "Admin")}.`,
        extra: `<span class="story-badge" style="color:var(--danger)">Access Revoked</span>`,
      };
    case "ATTACK_SIMULATION_SCAN_RUN":
      return {
        title: `Network Security Scan Executed`,
        desc: `${escapeHtml(ev.actor || "Analyst")} executed port scanner against target <code>${escapeHtml(ev.target || "localhost")}</code>.`,
        extra: `<span class="story-badge">${ev.openPorts || 0} open / ${ev.riskyPorts || 0} flagged</span>`,
      };
    case "BLOCK_RESTORED":
      return {
        title: `Blockchain Tampering Remediated`,
        desc: `Block #${ev.blockIndex} restored from write-once immutable Firestore backup by ${escapeHtml(ev.actor || "Analyst")}.`,
        extra: `<span class="story-badge" style="color:var(--success)">Integrity Restored</span>`,
      };
    case "EMERGENCY_LOCKDOWN_ACTIVATED":
      return {
        title: `Emergency Facility Lockdown Triggered`,
        desc: `${escapeHtml(ev.actor || "Admin")} locked down [${(ev.rolesLocked || []).join(", ")}] — ${ev.accountsLocked || 0} accounts suspended.`,
        extra: `<span class="story-badge" style="color:var(--danger)">System Lockdown</span>`,
      };
    case "EMERGENCY_LOCKDOWN_LIFTED":
      return {
        title: `Emergency Lockdown Lifted`,
        desc: `${escapeHtml(ev.actor || "Admin")} lifted the lockdown — ${ev.accountsRestored || 0} accounts restored to active duty.`,
        extra: `<span class="story-badge" style="color:var(--success)">Normal Operations</span>`,
      };
    case "PASSWORD_CHANGED":
    case "PASSWORD_RESET_BY_ADMIN":
      return {
        title: `Credential Update`,
        desc: ev.type === "PASSWORD_CHANGED" ? `${escapeHtml(ev.actor || "User")} updated their own password.` : `Admin reset password for ${escapeHtml(ev.targetEmail || "User")}.`,
        extra: "",
      };
    case "REPORT_GENERATED":
    case "REPORT_DOWNLOADED":
      return {
        title: `Compliance Audit Report`,
        desc: `${escapeHtml(ev.actor || "Auditor")} accessed security report for interval ${escapeHtml(ev.from)} to ${escapeHtml(ev.to)}.`,
        extra: `<span class="story-badge">${ev.format ? ev.format.toUpperCase() : "AUDIT"}</span>`,
      };
    default:
      return {
        title: escapeHtml(ev.type.replace(/_/g, " ")),
        desc: escapeHtml(ev.actor ? `${ev.actor} triggered ${ev.type}` : ev.type),
        extra: "",
      };
  }
}

function escapeHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function renderTimeline() {
  const filtered = allEvents.filter((ev) => {
    if (activeFilter === "all") return true;
    return getEventCategory(ev.type) === activeFilter;
  });

  if (filtered.length === 0) {
    timelineContainer.innerHTML = `
      <div style="background:white; border-radius:var(--radius-lg); padding:40px; text-align:center; color:var(--slate-500); border:1px solid var(--slate-200);">
        No events found for this filter.
      </div>
    `;
    summaryText.textContent = `Showing 0 of ${allEvents.length} events.`;
    return;
  }

  // Group by date
  const groups = new Map();
  filtered.forEach((ev) => {
    const label = getDateGroupLabel(ev.timestamp);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(ev);
  });

  let html = "";
  groups.forEach((events, dateLabel) => {
    html += `
      <div class="timeline-date-group">
        <div class="timeline-date-header">${dateLabel} (${events.length})</div>
        <div class="storyline-stream">
    `;

    events.forEach((ev) => {
      const cat = getEventCategory(ev.type);
      const cardMeta = getStoryCardMeta(ev);
      const exactTime = new Date(ev.timestamp).toLocaleTimeString();
      const relTime = getRelativeTime(ev.timestamp);

      html += `
        <div class="story-card ${cat}">
          <div class="story-node"></div>
          <div class="story-header">
            <span class="story-title">${cardMeta.title}</span>
            <div class="story-time-meta">
              <span class="story-rel-time">${relTime}</span>
              <span style="font-family:var(--font-mono);">${exactTime}</span>
            </div>
          </div>
          <div class="story-body">${cardMeta.desc}</div>
          ${cardMeta.extra ? `<div class="story-extra">${cardMeta.extra}</div>` : ""}
        </div>
      `;
    });

    html += `
        </div>
      </div>
    `;
  });

  timelineContainer.innerHTML = html;
  summaryText.textContent = `Displaying ${filtered.length} of ${allEvents.length} timeline event(s).`;
}

timelineFilters.addEventListener("click", (e) => {
  const btn = e.target.closest(".timeline-filter-btn");
  if (!btn) return;
  timelineFilters.querySelectorAll(".timeline-filter-btn").forEach((b) => b.classList.remove("active"));
  btn.classList.add("active");
  activeFilter = btn.dataset.filter;
  renderTimeline();
});

async function loadTimeline() {
  const response = await fetch(`${BACKEND_URL}/api/timeline`, { credentials: "include" });
  const data = await response.json();

  if (!data.events) {
    summaryText.textContent = "Could not load timeline events.";
    return;
  }

  allEvents = data.events;
  eventCountDisplay.textContent = allEvents.length;
  renderTimeline();
}

async function init() {
  const user = await guardPage();
  if (!user) return;

  await loadTimeline();

  loadingMsg.style.display = "none";
  content.style.display = "block";

  // Auto-refresh every 12 seconds so new blocks show up automatically
  setInterval(loadTimeline, 12000);
}

init();
