// public/js/pageGuard.js
//
// Include this on every protected page, AFTER including pagesConfig.js.
//
// It checks who's logged in, and if their role isn't allowed on this
// page, redirects them back to the dashboard — so someone can never
// reach a page by typing/bookmarking its URL directly, even if they
// know it exists.

const BACKEND_URL = window.location.origin;

// Global fetch interceptor to catch 401 Unauthorized across all asynchronous API calls
// If a user's session expires or authentication is required, redirect directly to login.html
(function installAuthInterceptor() {
  if (window.__authInterceptorInstalled) return;
  window.__authInterceptorInstalled = true;

  const originalFetch = window.fetch;
  window.fetch = async function(...args) {
    try {
      const response = await originalFetch.apply(this, args);

      // If any API request returns 401 Unauthorized
      if (response && response.status === 401) {
        const url = typeof args[0] === "string" ? args[0] : (args[0] && args[0].url) || "";
        // Do not redirect if it's the login attempt itself
        if (!url.includes("/api/auth/login") && !url.includes("/api/auth/session") && !url.includes("/api/auth/lock-status")) {
          console.warn("401 Unauthorized received. Session expired or missing. Redirecting to login.html...");
          window.location.href = "login.html?expired=1";
          return response;
        }
      }

      return response;
    } catch (err) {
      throw err;
    }
  };
})();

function getPageId() {
  if (window.PAGE_ID) return window.PAGE_ID;
  const filename = window.location.pathname.split("/").pop();
  return filename.replace(/\.html$/, "");
}

async function guardPage() {
  try {
    const response = await fetch(`${BACKEND_URL}/api/auth/me`, {
      credentials: "include",
    });

    if (response.status === 401) {
      window.location.href = "login.html?expired=1";
      return null;
    }

    const { user } = await response.json();

    const pageId = getPageId();
    const pageConfig = PAGES.find((p) => p.id === pageId);
    const allowed = pageConfig ? pageConfig.roles.includes(user.role) : false;

    if (!allowed) {
      window.location.href = "dashboard.html?denied=" + pageId;
      return null;
    }

    if (typeof initNavbar === "function") {
      initNavbar(user);
    }

    return user;
  } catch (err) {
    console.error("Page guard failed:", err);
    window.location.href = "login.html";
    return null;
  }
}
