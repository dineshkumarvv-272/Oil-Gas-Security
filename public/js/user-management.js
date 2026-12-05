// public/js/user-management.js

const loadingMsg = document.getElementById("loadingMsg");
const content = document.getElementById("content");
const userEmail = document.getElementById("userEmail");
const roleBadge = document.getElementById("roleBadge");
const logoutBtn = document.getElementById("logoutBtn");
const createUserForm = document.getElementById("createUserForm");
const roleSelect = document.getElementById("role");
const statusMsg = document.getElementById("statusMsg");
const usersTableBody = document.getElementById("usersTableBody");

const lockdownCard = document.getElementById("lockdownCard");
const fullLockdownBtn = document.getElementById("fullLockdownBtn");
const lockdownBtn = document.getElementById("lockdownBtn");
const liftLockdownBtn = document.getElementById("liftLockdownBtn");
const lockdownStatusMsg = document.getElementById("lockdownStatusMsg");

// Edit Modal Elements
const editUserModal = document.getElementById("editUserModal");
const editUserForm = document.getElementById("editUserForm");
const editUidInput = document.getElementById("editUid");
const editNameInput = document.getElementById("editName");
const editEmailInput = document.getElementById("editEmail");
const editRoleSelect = document.getElementById("editRole");
const editStatusMsg = document.getElementById("editStatusMsg");
const closeEditModalBtn = document.getElementById("closeEditModalBtn");
const cancelEditBtn = document.getElementById("cancelEditBtn");

let currentUser = null;

const CREATABLE_ROLES = {
  admin: ["operator", "security_analyst", "auditor"],
  operator: ["auditor"],
};

const ROLE_LABELS = {
  admin: "Administrator",
  operator: "Operator",
  security_analyst: "Security Analyst",
  auditor: "Auditor",
};

function escapeHtml(str) {
  if (str === undefined || str === null) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function setStatus(el, message, type) {
  if (!el) return;
  el.textContent = message;
  el.className = `status-msg ${type || ""}`;
}

async function apiFetch(path, options = {}) {
  try {
    const response = await fetch(`${BACKEND_URL}${path}`, {
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      ...options,
    });
    const text = await response.text();
    try {
      const data = JSON.parse(text);
      if (!response.ok && !data.error) {
        data.error = `Server responded with HTTP ${response.status}.`;
      }
      return data;
    } catch {
      return {
        error: response.ok
          ? "Invalid response from server."
          : `Server returned HTTP ${response.status} (${response.statusText}). If routes were recently updated, please restart 'node server.js'.`,
      };
    }
  } catch (err) {
    return { error: err.message || "Network connection failure. Is the server running?" };
  }
}

function openEditModal(user) {
  if (!editUserModal) return;
  editUidInput.value = user.uid || "";
  editNameInput.value = user.name || "";
  editEmailInput.value = user.email || "";
  editRoleSelect.value = user.role || "operator";
  setStatus(editStatusMsg, "", "");
  editUserModal.classList.add("active");
  if (editNameInput) editNameInput.focus();
}

function closeEditModal() {
  if (!editUserModal) return;
  editUserModal.classList.remove("active");
  if (editUserForm) editUserForm.reset();
  setStatus(editStatusMsg, "", "");
}

if (closeEditModalBtn) {
  closeEditModalBtn.addEventListener("click", closeEditModal);
}
if (cancelEditBtn) {
  cancelEditBtn.addEventListener("click", closeEditModal);
}
if (editUserModal) {
  editUserModal.addEventListener("click", (e) => {
    if (e.target === editUserModal) {
      closeEditModal();
    }
  });
}
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && editUserModal && editUserModal.classList.contains("active")) {
    closeEditModal();
  }
});

if (editUserForm) {
  editUserForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    setStatus(editStatusMsg, "Saving identity updates...", "info");

    const uid = editUidInput.value;
    const body = {
      name: editNameInput.value.trim(),
      email: editEmailInput.value.trim(),
      role: editRoleSelect.value,
    };

    const result = await apiFetch(`/api/users/${uid}`, {
      method: "PUT",
      body: JSON.stringify(body),
    });

    if (result.error) {
      setStatus(editStatusMsg, result.error, "error");
    } else {
      setStatus(editStatusMsg, result.message || "Identity updated successfully.", "success");
      setTimeout(() => {
        closeEditModal();
        loadUsers();
      }, 700);
    }
  });
}

async function loadUsers() {
  const data = await apiFetch("/api/users");
  if (!data.users) return;

  const isAdmin = currentUser && currentUser.role === "admin";
  const allowedToManageRoles = (currentUser && CREATABLE_ROLES[currentUser.role]) || [];

  usersTableBody.innerHTML = data.users
    .map((u) => {
      const isTargetAdmin = u.role === "admin";
      const canManageThisUser = allowedToManageRoles.includes(u.role);

      let actionContent = "";
      if (isTargetAdmin) {
        actionContent = `<span class="badge-protected" title="Administrative system identity cannot be modified or deactivated">System Protected</span>`;
      } else if (canManageThisUser) {
        actionContent = `
          <div class="table-actions">
            ${isAdmin ? `
              <button class="btn-table-action" data-uid="${u.uid}" data-name="${encodeURIComponent(u.name || "")}" data-email="${encodeURIComponent(u.email || "")}" data-role="${u.role}" data-action="edit">
                Edit
              </button>
            ` : ""}
            <button class="btn-table-action" data-uid="${u.uid}" data-action="toggle">
              ${u.isActive ? "Deactivate" : "Activate"}
            </button>
            <button class="btn-table-action" data-uid="${u.uid}" data-email="${u.email}" data-action="reset-password">
              Reset Password
            </button>
          </div>
        `;
      } else {
        actionContent = `<span class="badge-readonly" title="Requires elevated authorization to modify">Read Only</span>`;
      }

      return `
        <tr>
          <td style="font-weight:600;">${escapeHtml(u.name || "—")}</td>
          <td style="font-family:var(--font-mono); font-size:13px;">${escapeHtml(u.email || "—")}</td>
          <td><span class="role-tag ${u.role}">${ROLE_LABELS[u.role] || u.role}</span></td>
          <td>
            <span class="${u.isActive ? "status-badge-active" : "status-badge-inactive"}">
              ${u.isActive ? "Active" : "Deactivated"}${u.lockedByEmergency ? " (Locked)" : ""}
            </span>
          </td>
          <td style="text-align:right;">
            ${actionContent}
          </td>
        </tr>
      `;
    })
    .join("");

  usersTableBody.querySelectorAll('[data-action="edit"]').forEach((btn) => {
    btn.addEventListener("click", () => {
      openEditModal({
        uid: btn.dataset.uid,
        name: decodeURIComponent(btn.dataset.name || ""),
        email: decodeURIComponent(btn.dataset.email || ""),
        role: btn.dataset.role || "",
      });
    });
  });

  usersTableBody.querySelectorAll('[data-action="toggle"]').forEach((btn) => {
    btn.addEventListener("click", async () => {
      const uid = btn.dataset.uid;
      const res = await apiFetch(`/api/users/${uid}/toggle-active`, { method: "PATCH" });
      if (res.error) {
        alert(res.error);
      }
      loadUsers();
    });
  });

  usersTableBody.querySelectorAll('[data-action="reset-password"]').forEach((btn) => {
    btn.addEventListener("click", async () => {
      const uid = btn.dataset.uid;
      const email = btn.dataset.email;

      const newPassword = prompt(`Enter a new password for ${email} (min 6 characters):`);
      if (!newPassword) return;

      if (newPassword.length < 6) {
        alert("Password must be at least 6 characters.");
        return;
      }

      const result = await apiFetch(`/api/users/${uid}/reset-password`, {
        method: "PATCH",
        body: JSON.stringify({ newPassword }),
      });

      if (result.error) {
        alert(result.error);
      } else {
        alert(`Password updated for ${email}. Share it with them securely — this is not emailed automatically.`);
      }
    });
  });
}

createUserForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  setStatus(statusMsg, "Provisioning account...", "info");

  const body = {
    name: document.getElementById("name").value.trim(),
    email: document.getElementById("email").value.trim(),
    password: document.getElementById("password").value,
    role: roleSelect.value,
  };

  const result = await apiFetch("/api/users", {
    method: "POST",
    body: JSON.stringify(body),
  });

  if (result.error) {
    setStatus(statusMsg, result.error, "error");
  } else {
    setStatus(statusMsg, `${ROLE_LABELS[body.role] || body.role} account created successfully.`, "success");
    createUserForm.reset();
    loadUsers();
  }
});

if (fullLockdownBtn) {
  fullLockdownBtn.addEventListener("click", async () => {
    const confirmed = confirm(
      "CONFIRM FULL FACILITY LOCKDOWN:\n\nThis will immediately deactivate ALL non-admin accounts across ALL roles (Operators, Security Analysts, Auditors).\n\nOnly the Administrative account will retain operational access.\n\nAre you sure you want to proceed?"
    );
    if (!confirmed) return;

    setStatus(lockdownStatusMsg, "Executing full facility lockdown...", "info");

    const result = await apiFetch("/api/users/lockdown/full", {
      method: "POST",
    });

    if (result.error) {
      setStatus(lockdownStatusMsg, result.error, "error");
    } else {
      setStatus(lockdownStatusMsg, result.message, "success");
      loadUsers();
    }
  });
}

lockdownBtn.addEventListener("click", async () => {
  const selectedRoles = [...document.querySelectorAll(".lockdown-role-checkbox:checked")].map(
    (cb) => cb.value
  );

  if (selectedRoles.length === 0) {
    setStatus(lockdownStatusMsg, "Select at least one role tier to lock.", "error");
    return;
  }

  const roleLabels = selectedRoles.map((r) => ROLE_LABELS[r] || r).join(", ");
  const confirmed = confirm(
    `This will immediately deactivate ALL active accounts with role: ${roleLabels}. Continue?`
  );
  if (!confirmed) return;

  setStatus(lockdownStatusMsg, "Executing role lockdown...", "info");

  const result = await apiFetch("/api/users/lockdown", {
    method: "POST",
    body: JSON.stringify({ roles: selectedRoles }),
  });

  if (result.error) {
    setStatus(lockdownStatusMsg, result.error, "error");
  } else {
    setStatus(lockdownStatusMsg, result.message, "success");
    loadUsers();
  }
});

liftLockdownBtn.addEventListener("click", async () => {
  const confirmed = confirm("Reactivate every account that was locked by an emergency lockdown?");
  if (!confirmed) return;

  setStatus(lockdownStatusMsg, "Lifting emergency locks...", "info");

  const result = await apiFetch("/api/users/lockdown/lift", { method: "POST" });

  if (result.error) {
    setStatus(lockdownStatusMsg, result.error, "error");
  } else {
    setStatus(lockdownStatusMsg, result.message, "success");
    loadUsers();
  }
});

async function init() {
  const user = await guardPage();
  if (!user) return;
  currentUser = user;

  if (userEmail) userEmail.textContent = user.email;
  if (roleBadge) roleBadge.textContent = user.role.replace("_", " ");

  // Emergency Lockdown is Admin-only
  if (lockdownCard) {
    lockdownCard.style.display = user.role === "admin" ? "block" : "none";
  }

  const allowed = CREATABLE_ROLES[user.role] || [];
  if (createUserForm) {
    if (allowed.length === 0) {
      createUserForm.style.display = "none";
      const layout = document.querySelector(".layout");
      if (layout) layout.style.gridTemplateColumns = "1fr";
    } else {
      createUserForm.style.display = "block";
      if (roleSelect) {
        roleSelect.innerHTML = allowed
          .map((r) => `<option value="${r}">${ROLE_LABELS[r]}</option>`)
          .join("");
      }
    }
  }

  await loadUsers();

  if (loadingMsg) loadingMsg.style.display = "none";
  if (content) content.style.display = "block";
}

if (logoutBtn) {
  logoutBtn.addEventListener("click", async () => {
    await apiFetch("/api/auth/logout", { method: "POST" });
    window.location.href = "login.html";
  });
}

init();
