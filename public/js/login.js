// public/js/login.js

const BACKEND_URL = window.location.origin;

const form = document.getElementById("loginForm");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const toggleCheckbox = document.getElementById("togglePw");
const loginBtn = document.getElementById("loginBtn");
const statusMsg = document.getElementById("statusMsg");

toggleCheckbox.addEventListener("change", () => {
  passwordInput.type = toggleCheckbox.checked ? "text" : "password";
});

function setStatus(message, type) {
  statusMsg.textContent = message;
  statusMsg.className = `status-msg ${type || ""}`;
}

// Locks the form for `seconds`, showing a live countdown, then re-enables it.
function lockForm(seconds, message) {
  let remaining = Math.max(1, Math.ceil(seconds));
  loginBtn.disabled = true;
  emailInput.disabled = true;
  passwordInput.disabled = true;

  const tick = () => {
    setStatus(`${message} Try again in ${Math.ceil(remaining / 60)} minute(s).`, "error");
    remaining -= 1;
    if (remaining <= 0) {
      clearInterval(intervalId);
      loginBtn.disabled = false;
      emailInput.disabled = false;
      passwordInput.disabled = false;
      setStatus("You can try signing in again now.", "");
    }
  };

  tick();
  const intervalId = setInterval(tick, 1000);
}

// Basic client-side input validation, mirrored by server-side checks —
// this only saves a round trip and gives the person faster feedback.
function validateLoginForm(email, password) {
  const emailError = validateEmail(email);
  if (emailError) return emailError;

  const passwordError = validatePassword(password);
  if (passwordError) return passwordError;

  return null;
}

async function checkLockStatus(email) {
  try {
    const response = await fetch(
      `${BACKEND_URL}/api/auth/lock-status?email=${encodeURIComponent(email)}`
    );
    return await response.json();
  } catch {
    return { locked: false };
  }
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();

  const email = emailInput.value.trim();
  const password = passwordInput.value;

  // 1. Client-side input validation.
  const validationError = validateLoginForm(email, password);
  if (validationError) {
    setStatus(validationError, "error");
    return;
  }

  loginBtn.disabled = true;
  setStatus("Signing in...", "");

  let justLocked = false;

  // 2. Pre-check brute-force lockout before ever contacting Firebase.
  const lockStatus = await checkLockStatus(email);
  if (lockStatus.locked) {
    lockForm(lockStatus.retryAfterSeconds, "Too many failed login attempts.");
    return;
  }

  try {
    // 3. Firebase verifies the email/password itself.
    const credential = await firebase
      .auth()
      .signInWithEmailAndPassword(email, password);

    const idToken = await credential.user.getIdToken();

    // 4. Exchange that verified token for our backend's session cookie,
    //    which carries the user's role for RBAC checks.
    const response = await fetch(`${BACKEND_URL}/api/auth/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include", // required so the httpOnly cookie gets set
      body: JSON.stringify({ idToken }),
    });

    const result = await response.json();

    if (response.status === 423) {
      // Locked out server-side (e.g. a second tab tripped the lock first).
      justLocked = true;
      lockForm(result.retryAfterSeconds || 600, "Too many failed login attempts.");
      return;
    }

    if (!response.ok) {
      throw new Error(result.error || "Login failed.");
    }

    justLocked = true; // keep the button disabled through the redirect
    setStatus(`Welcome, ${result.user.role.replace("_", " ")}. Redirecting...`, "success");

    setTimeout(() => {
      window.location.href = "dashboard.html";
    }, 800);
  } catch (err) {
    console.error(err);
    let message = "Login failed. Please check your email and password.";
    if (err.code === "auth/invalid-credential" || err.code === "auth/wrong-password") {
      message = "Incorrect email or password.";
    } else if (err.code === "auth/user-not-found") {
      message = "No account found with that email.";
    } else if (err.name === "TypeError" && String(err.message || "").toLowerCase().includes("fetch")) {
      message = "Network connection failed. If using a mobile device, try http://" + window.location.host + " or verify network connectivity.";
    } else if (err.message) {
      message = err.message;
    }
    setStatus(message, "error");

    // Report the failed attempt so the brute-force guard and Threat
    // Intelligence can both see it. Not fire-and-forget any more —
    // we need the response to know if this attempt just tripped a lock.
    try {
      const failResponse = await fetch(`${BACKEND_URL}/api/auth/login-failed`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, reason: err.code || "unknown" }),
      });
      const failResult = await failResponse.json();
      if (failResult.locked) {
        justLocked = true;
        lockForm(failResult.retryAfterSeconds, "Too many failed login attempts.");
      }
    } catch {
      // Never block the UI over a logging failure.
    }
  } finally {
    if (!justLocked) loginBtn.disabled = false;
  }
});

// Check if redirected due to an expired or missing session
(function checkSessionExpiredPrompt() {
  const params = new URLSearchParams(window.location.search);
  if (params.get("expired")) {
    setStatus("Your session has expired. Please sign in again to continue.", "info");
  }
})();