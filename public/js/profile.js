// public/js/profile.js

const loadingMsg = document.getElementById("loadingMsg");
const content = document.getElementById("content");
const userEmail = document.getElementById("userEmail");
const roleBadge = document.getElementById("roleBadge");
const logoutBtn = document.getElementById("logoutBtn");

const roleDisplay = document.getElementById("roleDisplay");
const nameInput = document.getElementById("name");
const emailInput = document.getElementById("email");
const profileForm = document.getElementById("profileForm");
const profileStatusMsg = document.getElementById("profileStatusMsg");

const passwordForm = document.getElementById("passwordForm");
const newPasswordInput = document.getElementById("newPassword");
const confirmPasswordInput = document.getElementById("confirmPassword");
const passwordStatusMsg = document.getElementById("passwordStatusMsg");

const ROLE_LABELS = {
  admin: "Admin",
  operator: "Operator",
  security_analyst: "Security Analyst",
  auditor: "Auditor",
};

function setMsg(el, message, type) {
  el.textContent = message;
  el.className = `status-msg ${type || ""}`;
}

async function apiFetch(path, options = {}) {
  const response = await fetch(`${BACKEND_URL}${path}`, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  return response.json();
}

async function init() {
  const user = await guardPage();
  if (!user) return;

  if (userEmail) userEmail.textContent = user.email;
  if (roleBadge) roleBadge.textContent = user.role.replace("_", " ");
  if (roleDisplay) roleDisplay.textContent = ROLE_LABELS[user.role] || user.role;
  if (nameInput) nameInput.value = user.name || "";
  if (emailInput) emailInput.value = user.email || "";

  if (loadingMsg) loadingMsg.style.display = "none";
  if (content) content.style.display = "block";
}

if (profileForm) {
  profileForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    setMsg(profileStatusMsg, "Saving...", "");

    const result = await apiFetch("/api/auth/me", {
      method: "PATCH",
      body: JSON.stringify({
        name: nameInput.value.trim(),
        email: emailInput.value.trim(),
      }),
    });

    if (result.error) {
      setMsg(profileStatusMsg, result.error, "error");
    } else {
      setMsg(profileStatusMsg, "Profile updated. If you changed your email, use it next time you log in.", "success");
      if (userEmail) userEmail.textContent = emailInput.value.trim();
    }
  });
}

if (passwordForm) {
  passwordForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    if (newPasswordInput.value !== confirmPasswordInput.value) {
      setMsg(passwordStatusMsg, "Passwords do not match.", "error");
      return;
    }

    setMsg(passwordStatusMsg, "Updating...", "");

    const result = await apiFetch("/api/auth/me/password", {
      method: "PATCH",
      body: JSON.stringify({ newPassword: newPasswordInput.value }),
    });

    if (result.error) {
      setMsg(passwordStatusMsg, result.error, "error");
    } else {
      setMsg(passwordStatusMsg, "Password updated successfully.", "success");
      passwordForm.reset();
    }
  });
}

if (logoutBtn) {
  logoutBtn.addEventListener("click", async () => {
    await apiFetch("/api/auth/logout", { method: "POST" });
    window.location.href = "login.html";
  });
}

init();
