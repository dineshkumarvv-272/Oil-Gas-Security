/**
 * public/js/navbar.js
 *
 * Clean, elegant navigation bar for all authenticated pages in OT Security.
 * Shows:
 *  - Brand: OT Security (links to Dashboard)
 *  - Active page breadcrumb indicator
 *  - Light / Dark theme switcher (Defaults to Light; Dark uses soft light greyish-black)
 *  - Profile link
 *  - User info & Sign Out
 */

const THEME_STORAGE_KEY = "ot_security_theme";

const SUN_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>`;

const MOON_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;

function getSavedTheme() {
  return localStorage.getItem(THEME_STORAGE_KEY) || "light";
}

function applyTheme(theme) {
  const isDark = theme === "dark";
  document.documentElement.classList.toggle("dark-theme", isDark);
  document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
  if (document.body) {
    document.body.classList.toggle("dark-theme", isDark);
  }

  const btn = document.getElementById("themeToggleBtn");
  if (btn) {
    btn.innerHTML = isDark ? SUN_ICON : MOON_ICON;
    btn.title = isDark ? "Switch to Light Theme" : "Switch to Dark Theme";
  }
}

// Apply saved theme immediately on script load
applyTheme(getSavedTheme());

// Re-apply immediately when user presses Back / Forward in browser (handles bfcache)
window.addEventListener("pageshow", function () {
  applyTheme(getSavedTheme());
});

// Sync theme across open tabs
window.addEventListener("storage", function (e) {
  if (e.key === THEME_STORAGE_KEY) {
    applyTheme(e.newValue || "light");
  }
});

function initNavbar(user) {
  if (!user) return;

  const currentPath = window.location.pathname.split("/").pop().replace(".html", "") || "dashboard";
  const activePageId = window.PAGE_ID || currentPath;

  // Find or create header
  let header = document.getElementById("appNavbar") || document.querySelector("header.app-navbar") || document.querySelector("header");
  if (!header) {
    header = document.createElement("header");
    header.id = "appNavbar";
    document.body.insertBefore(header, document.body.firstChild);
  }

  header.className = "app-navbar";

  // Determine active page title
  let activeTitle = "Dashboard";
  if (typeof PAGES !== "undefined" && Array.isArray(PAGES)) {
    const match = PAGES.find((p) => p.id === activePageId);
    if (match) activeTitle = match.title;
  }
  if (activePageId === "profile") activeTitle = "Account Profile";
  if (activePageId === "dashboard") activeTitle = "Dashboard";

  const isDashboard = activePageId === "dashboard";
  const roleLabel = (user.role || "").replace("_", " ").toUpperCase();
  const userInitial = (user.name ? user.name[0] : user.email ? user.email[0] : "U").toUpperCase();

  const breadcrumbHtml = isDashboard
    ? `<span class="nav-active-pill">Dashboard</span>`
    : `<a href="dashboard.html" class="nav-breadcrumb-link">Dashboard</a>
       <span class="nav-breadcrumb-sep">/</span>
       <span class="nav-active-pill">${activeTitle}</span>`;

  header.innerHTML = `
    <div class="nav-container">
      <div class="nav-brand-section">
        <a href="dashboard.html" class="nav-brand" title="OT Security Dashboard">
          <svg class="brand-shield-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
            <path d="m9 12 2 2 4-4"/>
          </svg>
          <div class="brand-titles">
            <span class="brand-name">OT <strong>Security</strong></span>
            <span class="brand-sub">CYBERSECURITY PLATFORM</span>
          </div>
        </a>

        <div class="nav-breadcrumb-trail">
          ${breadcrumbHtml}
        </div>
      </div>

      <div class="nav-right-section">
        <!-- Light / Dark Theme Switcher -->
        <button id="themeToggleBtn" class="theme-toggle-btn" title="Toggle Light / Dark Theme" aria-label="Toggle theme">
          ${getSavedTheme() === "dark" ? SUN_ICON : MOON_ICON}
        </button>

        <a href="profile.html" class="nav-profile-chip ${activePageId === "profile" ? "active" : ""}" title="My Profile">
          <span class="user-avatar-circle">${userInitial}</span>
          <div class="user-meta-text">
            <span class="user-email-text">${user.email || ""}</span>
            <span class="role-badge-text">${roleLabel}</span>
          </div>
        </a>

        <button id="logoutBtn" class="btn-signout" title="Sign Out">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
            <polyline points="16 17 21 12 16 7"/>
            <line x1="21" y1="12" x2="9" y2="12"/>
          </svg>
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  `;

  // Bind theme toggle listener
  const themeBtn = document.getElementById("themeToggleBtn");
  if (themeBtn) {
    themeBtn.addEventListener("click", () => {
      const currentTheme = getSavedTheme();
      const newTheme = currentTheme === "dark" ? "light" : "dark";
      localStorage.setItem(THEME_STORAGE_KEY, newTheme);
      applyTheme(newTheme);
    });
  }

  // Bind logout listener
  const logoutBtn = document.getElementById("logoutBtn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", async () => {
      try {
        await fetch(`${window.location.origin}/api/auth/logout`, {
          method: "POST",
          credentials: "include",
        });
      } catch (err) {
        console.error("Logout request failed:", err);
      }
      window.location.href = "login.html";
    });
  }

  // Ensure theme is applied to current document body
  applyTheme(getSavedTheme());
}

// Make globally accessible
window.initNavbar = initNavbar;
window.applyTheme = applyTheme;
