// public/js/hub.js

const BACKEND_URL = window.location.origin;

const loadingMsg = document.getElementById("loadingMsg");
const content = document.getElementById("content");
const userEmail = document.getElementById("userEmail");
const roleBadge = document.getElementById("roleBadge");
const welcomeHeading = document.getElementById("welcomeHeading");
const deniedMsg = document.getElementById("deniedMsg");
const pageGrid = document.getElementById("pageGrid");
const logoutBtn = document.getElementById("logoutBtn");

const ROLE_LABELS = {
  admin: "Admin",
  operator: "Operator",
  security_analyst: "Security Analyst",
  auditor: "Auditor",
};

async function loadHub() {
  try {
    const response = await fetch(`${BACKEND_URL}/api/auth/me`, {
      credentials: "include",
    });

    if (response.status === 401) {
      window.location.href = "login.html";
      return;
    }

    const { user } = await response.json();

    if (typeof initNavbar === "function") {
      initNavbar(user);
    }

    if (userEmail) userEmail.textContent = user.email;
    if (roleBadge) roleBadge.textContent = (user.role || "").replace("_", " ");
    if (welcomeHeading) welcomeHeading.textContent = `Welcome, ${ROLE_LABELS[user.role] || user.role}`;

    // Show a message if we were bounced back here from a page we can't access
    const params = new URLSearchParams(window.location.search);
    if (params.get("denied") && deniedMsg) {
      deniedMsg.style.display = "block";
    }

    // Only render cards for pages this role is allowed to open
    const allowedPages = typeof getPagesForRole === "function" ? getPagesForRole(user.role) : [];

    if (pageGrid) {
      pageGrid.innerHTML = allowedPages
        .map(
          (page) => `
        <a class="page-card" href="${page.href}">
          <div class="card-top">
            <div class="icon-wrapper">${page.icon}</div>
            <svg class="arrow-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
          </div>
          <div>
            <h3>${page.title}</h3>
            <p>${page.description}</p>
          </div>
        </a>
      `
        )
        .join("");
    }

    if (loadingMsg) loadingMsg.style.display = "none";
    if (content) content.style.display = "block";
  } catch (err) {
    console.error("Failed to load hub:", err);
    window.location.href = "login.html";
  }
}

if (logoutBtn) {
  logoutBtn.addEventListener("click", async () => {
    try {
      await fetch(`${BACKEND_URL}/api/auth/logout`, {
        method: "POST",
        credentials: "include",
      });
    } catch (e) {
      console.error("Logout failed:", e);
    }
    window.location.href = "login.html";
  });
}

loadHub();
