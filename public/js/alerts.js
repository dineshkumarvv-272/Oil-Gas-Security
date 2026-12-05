// public/js/alerts.js
//
// Fetches the merged alerts feed (/api/alerts) and renders it as a
// notification-style list. Dismissing an alert is client-side only
// (stored in localStorage per browser) — it doesn't delete the
// underlying audit log or threat detection, just hides it from view.
//
// Brute Force alerts tied to a real account (targetUid present) get a
// "Deactivate Account" action — visible only to Admin/Operator, who are
// the only roles allowed to manage accounts.

const loadingMsg = document.getElementById("loadingMsg");
const content = document.getElementById("content");
const userEmail = document.getElementById("userEmail");
const roleBadge = document.getElementById("roleBadge");
const logoutBtn = document.getElementById("logoutBtn");
const tabRow = document.getElementById("tabRow");
const alertsList = document.getElementById("alertsList");

let allAlerts = [];
let currentFilter = "all";
let currentUserRole = null;

const DISMISSED_KEY = "ot_security_dismissed_alerts";
const CAN_MANAGE_USERS_ROLES = ["admin", "operator"];

function getDismissedIds() {
  try {
    return new Set(JSON.parse(localStorage.getItem(DISMISSED_KEY) || "[]"));
  } catch {
    return new Set();
  }
}

function saveDismissedIds(set) {
  localStorage.setItem(DISMISSED_KEY, JSON.stringify([...set]));
}

function alertId(alert) {
  return `${alert.type}__${alert.timestamp}`;
}

function severityClass(severity) {
  return (severity || "").toLowerCase();
}

function renderAlerts() {
  const dismissed = getDismissedIds();
  const canManageUsers = CAN_MANAGE_USERS_ROLES.includes(currentUserRole);

  const filtered = allAlerts.filter((a) => currentFilter === "all" || a.category === currentFilter);

  if (filtered.length === 0) {
    alertsList.innerHTML = `<div class="empty-note">No alerts in this view.</div>`;
    return;
  }

  alertsList.innerHTML = filtered
    .map((a) => {
      const id = alertId(a);
      const isDismissed = dismissed.has(id);
      const sevClass = severityClass(a.severity);

      // "Deactivate Account" action: only on alerts with a real targetUid,
      // only for roles that can manage users, and only if not already inactive.
      const showDeactivate =
        canManageUsers && a.targetUid && a.targetAlreadyInactive === false;

      return `
        <div class="alert-card ${sevClass} ${isDismissed ? "dismissed" : ""}" data-id="${id}">
          <div class="alert-main">
            <div class="alert-top">
              <span class="alert-title">${a.title}</span>
              <span class="severity-tag ${sevClass}">${a.severity}</span>
              <span class="category-tag">${a.category}</span>
            </div>
            <div class="alert-desc">${a.description}</div>
            ${a.recommendedAction ? `<div class="alert-action">→ ${a.recommendedAction}</div>` : ""}
            <div class="alert-meta">${new Date(a.timestamp).toLocaleString()}</div>
            ${
              showDeactivate
                ? `<button class="action btn-primary deactivate-btn" style="margin-top:10px; padding:6px 14px; font-size:12.5px;" data-uid="${a.targetUid}" data-email="${a.targetEmail}">
                     Deactivate Account (${a.targetEmail})
                   </button>`
                : a.targetUid && a.targetAlreadyInactive
                ? `<div class="alert-meta" style="color:var(--success); margin-top:8px;">Account already deactivated</div>`
                : ""
            }
          </div>
          <button class="dismiss-btn" data-id="${id}">${isDismissed ? "Undo" : "Dismiss"}</button>
        </div>
      `;
    })
    .join("");

  alertsList.querySelectorAll(".dismiss-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.id;
      const dismissedSet = getDismissedIds();
      if (dismissedSet.has(id)) {
        dismissedSet.delete(id);
      } else {
        dismissedSet.add(id);
      }
      saveDismissedIds(dismissedSet);
      renderAlerts();
    });
  });

  alertsList.querySelectorAll(".deactivate-btn").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const uid = btn.dataset.uid;
      const email = btn.dataset.email;

      const confirmed = confirm(`Deactivate ${email}? They will not be able to log in until reactivated.`);
      if (!confirmed) return;

      btn.disabled = true;
      btn.textContent = "Deactivating...";

      try {
        const response = await fetch(`${BACKEND_URL}/api/users/${uid}/toggle-active`, {
          method: "PATCH",
          credentials: "include",
        });
        const result = await response.json();

        if (result.error) {
          alert(result.error);
          btn.disabled = false;
          btn.textContent = `Deactivate Account (${email})`;
        } else {
          alert(`${email} has been deactivated.`);
          await loadAlerts(); // refresh so the button updates to "already deactivated"
        }
      } catch (err) {
        console.error(err);
        alert("Failed to deactivate account.");
        btn.disabled = false;
        btn.textContent = `Deactivate Account (${email})`;
      }
    });
  });
}

function updateTabCounts() {
  const counts = {
    all: allAlerts.length,
    security: allAlerts.filter((a) => a.category === "security").length,
    activity: allAlerts.filter((a) => a.category === "activity").length,
  };

  tabRow.querySelectorAll(".tab-btn").forEach((btn) => {
    const filter = btn.dataset.filter;
    btn.innerHTML = `${btn.textContent.split(" (")[0]} <span class="count">(${counts[filter]})</span>`;
  });
}

tabRow.addEventListener("click", (e) => {
  const btn = e.target.closest(".tab-btn");
  if (!btn) return;

  tabRow.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
  btn.classList.add("active");
  currentFilter = btn.dataset.filter;
  renderAlerts();
});

async function loadAlerts() {
  const response = await fetch(`${BACKEND_URL}/api/alerts`, { credentials: "include" });
  const data = await response.json();

  if (!data.alerts) {
    alertsList.innerHTML = `<div class="empty-note">Could not load alerts.</div>`;
    return;
  }

  allAlerts = data.alerts;
  updateTabCounts();
  renderAlerts();
}

async function init() {
  const user = await guardPage();
  if (!user) return;

  currentUserRole = user.role;
  if (userEmail) userEmail.textContent = user.email;
  if (roleBadge) roleBadge.textContent = user.role.replace("_", " ");

  await loadAlerts();

  if (loadingMsg) loadingMsg.style.display = "none";
  if (content) content.style.display = "block";

  setInterval(loadAlerts, 15000);
}

if (logoutBtn) {
  logoutBtn.addEventListener("click", async () => {
    await fetch(`${BACKEND_URL}/api/auth/logout`, { method: "POST", credentials: "include" });
    window.location.href = "login.html";
  });
}

init();
