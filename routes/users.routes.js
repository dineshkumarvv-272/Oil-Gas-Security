/**
 * routes/users.routes.js
 *
 * Implements the role hierarchy from the project spec:
 *   - Admin    -> can create/view/manage Operator, Security Analyst, Auditor accounts
 *   - Operator -> can create/view/manage Auditor accounts ONLY
 *
 * Every route requires login. Beyond that, each handler checks the
 * requester's own role directly (rather than a single blanket
 * permission) because the allowed *target* role depends on who's asking.
 */

const express = require("express");
const router = express.Router();

const { auth, db } = require("../config/firebase");
const { authenticate } = require("../middleware/authMiddleware");
const { ROLES } = require("../config/roles");

// Which roles each requester role is allowed to create/manage.
const CREATABLE_ROLES = {
  [ROLES.ADMIN]: [ROLES.OPERATOR, ROLES.SECURITY_ANALYST, ROLES.AUDITOR],
  [ROLES.OPERATOR]: [ROLES.AUDITOR],
};

// Roles that CAN be locked out in an emergency (Admin is never lockable —
// there must always be at least one active Admin to lift the lockdown).
const LOCKABLE_ROLES = [ROLES.OPERATOR, ROLES.SECURITY_ANALYST, ROLES.AUDITOR];

function canManageUsers(req, res, next) {
  const role = req.user.role;
  if (!CREATABLE_ROLES[role]) {
    return res.status(403).json({ error: "You do not have permission to manage users." });
  }
  next();
}

function requireAdmin(req, res, next) {
  if (req.user.role !== ROLES.ADMIN) {
    return res.status(403).json({ error: "Only Admin can perform this action." });
  }
  next();
}

// GET /api/users — list all user accounts across the platform
router.get("/", authenticate, async (req, res) => {
  try {
    const snapshot = await db.collection("users").get();

    const users = snapshot.docs.map((doc) => {
      const data = doc.data();
      return {
        uid: data.uid || doc.id,
        email: data.email,
        name: data.name,
        role: data.role,
        isActive: data.isActive !== false,
        createdAt: data.createdAt,
        lockedByEmergency: data.lockedByEmergency || false,
      };
    });

    // Sort order: admin first, then operator, security_analyst, auditor
    const ROLE_WEIGHT = { admin: 1, operator: 2, security_analyst: 3, auditor: 4 };
    users.sort((a, b) => {
      const wa = ROLE_WEIGHT[a.role] || 99;
      const wb = ROLE_WEIGHT[b.role] || 99;
      if (wa !== wb) return wa - wb;
      return (a.name || "").localeCompare(b.name || "");
    });

    res.json({ users });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/users — create a new account
// Body: { email, password, name, role }
router.post("/", authenticate, canManageUsers, async (req, res) => {
  const { email, password, name, role } = req.body;

  if (!email || !password || !name || !role) {
    return res.status(400).json({ error: "email, password, name, and role are all required." });
  }

  const allowedRoles = CREATABLE_ROLES[req.user.role];
  if (!allowedRoles.includes(role)) {
    return res.status(403).json({
      error: `Your role (${req.user.role}) is not allowed to create a "${role}" account.`,
    });
  }

  try {
    const userRecord = await auth.createUser({ email, password, displayName: name });

    await db.collection("users").doc(userRecord.uid).set({
      uid: userRecord.uid,
      email,
      name,
      role,
      isActive: true,
      createdAt: new Date().toISOString(),
      createdBy: req.user.email,
    });

    await db.collection("auditLogs").add({
      type: "USER_CREATED",
      actor: req.user.email,
      actorRole: req.user.role,
      targetEmail: email,
      targetRole: role,
      timestamp: new Date().toISOString(),
    });

    res.status(201).json({
      message: "User created successfully.",
      user: { uid: userRecord.uid, email, name, role, isActive: true },
    });
  } catch (err) {
    console.error("User creation failed:", err.message);
    res.status(400).json({ error: err.message });
  }
});

// PATCH /api/users/:uid/toggle-active — activate/deactivate an account
router.patch("/:uid/toggle-active", authenticate, canManageUsers, async (req, res) => {
  const { uid } = req.params;
  const allowedRoles = CREATABLE_ROLES[req.user.role];

  try {
    const userDoc = await db.collection("users").doc(uid).get();

    if (!userDoc.exists) {
      return res.status(404).json({ error: "User not found." });
    }

    const targetUser = userDoc.data();

    // The Admin account is system-protected and can NEVER be deactivated
    if (targetUser.role === ROLES.ADMIN) {
      return res.status(403).json({ error: "The Administrator account is system-protected and cannot be deactivated." });
    }

    if (!allowedRoles.includes(targetUser.role)) {
      return res.status(403).json({ error: `Your role (${req.user.role}) is not authorized to deactivate a "${targetUser.role}" account.` });
    }

    const newStatus = !targetUser.isActive;
    await db.collection("users").doc(uid).update({ isActive: newStatus });

    await db.collection("auditLogs").add({
      type: newStatus ? "USER_ACTIVATED" : "USER_DEACTIVATED",
      actor: req.user.email,
      actorRole: req.user.role,
      targetEmail: targetUser.email,
      targetRole: targetUser.role,
      timestamp: new Date().toISOString(),
    });

    res.json({ message: `Account ${newStatus ? "activated" : "deactivated"} successfully.`, isActive: newStatus });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/users/:uid/reset-password — Admin (Operator/Analyst/Auditor) or
// Operator (Auditor only) can set a new password for an account they manage.
// Not emailed automatically — no SMTP service is configured.
router.patch("/:uid/reset-password", authenticate, canManageUsers, async (req, res) => {
  const { uid } = req.params;
  const { newPassword } = req.body;
  const allowedRoles = CREATABLE_ROLES[req.user.role];

  if (!newPassword || newPassword.length < 6) {
    return res.status(400).json({ error: "New password must be at least 6 characters." });
  }

  try {
    const userDoc = await db.collection("users").doc(uid).get();

    if (!userDoc.exists) {
      return res.status(404).json({ error: "User not found." });
    }

    const targetUser = userDoc.data();

    // The Admin account is system-protected and cannot be reset
    if (targetUser.role === ROLES.ADMIN) {
      return res.status(403).json({ error: "The Administrator account is system-protected and cannot be reset." });
    }

    if (!allowedRoles.includes(targetUser.role)) {
      return res.status(403).json({ error: `Your role (${req.user.role}) is not authorized to reset password for a "${targetUser.role}" account.` });
    }

    await auth.updateUser(uid, { password: newPassword });

    await db.collection("auditLogs").add({
      type: "PASSWORD_RESET_BY_ADMIN",
      actor: req.user.email,
      actorRole: req.user.role,
      targetEmail: targetUser.email,
      targetRole: targetUser.role,
      timestamp: new Date().toISOString(),
    });

    res.json({ message: `Password updated for ${targetUser.email}.` });
  } catch (err) {
    console.error("Admin password reset failed:", err.message);
    res.status(400).json({ error: err.message });
  }
});

// PUT /api/users/:uid — Admin only: update user details (name, email, role)
router.put("/:uid", authenticate, requireAdmin, async (req, res) => {
  const { uid } = req.params;
  const { name, email, role } = req.body;

  if (!name || !email || !role) {
    return res.status(400).json({ error: "Name, email, and role are all required." });
  }

  if (!LOCKABLE_ROLES.includes(role)) {
    return res.status(400).json({ error: `Invalid role: ${role}. Must be one of: ${LOCKABLE_ROLES.join(", ")}` });
  }

  try {
    const userDocRef = db.collection("users").doc(uid);
    const userDoc = await userDocRef.get();

    if (!userDoc.exists) {
      return res.status(404).json({ error: "User account not found." });
    }

    const currentData = userDoc.data();

    // The Administrator account is system-protected and cannot be modified
    if (currentData.role === ROLES.ADMIN) {
      return res.status(403).json({ error: "The Administrator account is system-protected and cannot be modified." });
    }
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();

    const emailChanged = cleanEmail !== currentData.email?.toLowerCase();
    const nameChanged = cleanName !== currentData.name;
    const roleChanged = role !== currentData.role;

    if (emailChanged || nameChanged) {
      const authUpdates = {};
      if (emailChanged) authUpdates.email = cleanEmail;
      if (nameChanged) authUpdates.displayName = cleanName;

      await auth.updateUser(uid, authUpdates);
    }

    const updatedFields = {
      name: cleanName,
      email: cleanEmail,
      role: role,
      updatedAt: new Date().toISOString(),
      updatedBy: req.user.email,
    };

    await userDocRef.update(updatedFields);

    const changes = {};
    if (nameChanged) changes.name = { from: currentData.name || "", to: cleanName };
    if (emailChanged) changes.email = { from: currentData.email || "", to: cleanEmail };
    if (roleChanged) changes.role = { from: currentData.role || "", to: role };

    await db.collection("auditLogs").add({
      type: "USER_UPDATED",
      actor: req.user.email,
      actorRole: req.user.role,
      targetUid: uid,
      targetEmail: cleanEmail,
      changes,
      timestamp: new Date().toISOString(),
    });

    res.json({
      message: `Account for ${cleanEmail} updated successfully.`,
      user: {
        uid,
        name: cleanName,
        email: cleanEmail,
        role: role,
        isActive: currentData.isActive,
      },
    });
  } catch (err) {
    console.error("User update failed:", err.message);
    res.status(400).json({ error: err.message });
  }
});

// POST /api/users/lockdown/full — Admin only.
// Immediately suspends ALL accounts across ALL roles (except the primary Admin).
router.post("/lockdown/full", authenticate, requireAdmin, async (req, res) => {
  try {
    const snapshot = await db.collection("users").where("role", "in", LOCKABLE_ROLES).get();

    const batchUpdates = [];
    snapshot.docs.forEach((doc) => {
      const data = doc.data();
      if (data.isActive) {
        batchUpdates.push(
          db.collection("users").doc(doc.id).update({
            isActive: false,
            lockedByEmergency: true,
          })
        );
      }
    });

    await Promise.all(batchUpdates);

    await db.collection("auditLogs").add({
      type: "EMERGENCY_FULL_LOCKDOWN_ACTIVATED",
      actor: req.user.email,
      actorRole: req.user.role,
      rolesLocked: LOCKABLE_ROLES,
      accountsLocked: batchUpdates.length,
      timestamp: new Date().toISOString(),
    });

    res.json({
      message: `FULL FACILITY LOCKDOWN EXECUTED. All ${batchUpdates.length} non-admin account(s) deactivated across all operational tiers.`,
      accountsLocked: batchUpdates.length,
    });
  } catch (err) {
    console.error("Full lockdown failed:", err.message);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/users/lockdown — Admin only.
// Body: { roles: ["operator", "security_analyst", "auditor"] } (any subset)
// Deactivates every active account in the selected role(s), flagging them
// as lockedByEmergency so /lockdown/lift knows exactly which accounts to
// restore later (and doesn't accidentally re-activate someone who was
// already manually deactivated before the lockdown).
router.post("/lockdown", authenticate, requireAdmin, async (req, res) => {
  const { roles } = req.body;

  if (!Array.isArray(roles) || roles.length === 0) {
    return res.status(400).json({ error: "Provide a non-empty array of roles to lock." });
  }

  const invalidRoles = roles.filter((r) => !LOCKABLE_ROLES.includes(r));
  if (invalidRoles.length > 0) {
    return res.status(400).json({ error: `Cannot lock these roles: ${invalidRoles.join(", ")}` });
  }

  try {
    const snapshot = await db.collection("users").where("role", "in", roles).get();

    const batchUpdates = [];
    snapshot.docs.forEach((doc) => {
      const data = doc.data();
      if (data.isActive) {
        batchUpdates.push(
          db.collection("users").doc(doc.id).update({
            isActive: false,
            lockedByEmergency: true,
          })
        );
      }
    });

    await Promise.all(batchUpdates);

    await db.collection("auditLogs").add({
      type: "EMERGENCY_LOCKDOWN_ACTIVATED",
      actor: req.user.email,
      rolesLocked: roles,
      accountsLocked: batchUpdates.length,
      timestamp: new Date().toISOString(),
    });

    res.json({
      message: `Emergency lockdown activated. ${batchUpdates.length} account(s) deactivated.`,
      accountsLocked: batchUpdates.length,
    });
  } catch (err) {
    console.error("Lockdown failed:", err.message);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/users/lockdown/lift — Admin only.
// Reactivates every account that was deactivated BY the lockdown (and
// only those — accounts manually deactivated beforehand stay deactivated).
router.post("/lockdown/lift", authenticate, requireAdmin, async (req, res) => {
  try {
    const snapshot = await db.collection("users").where("lockedByEmergency", "==", true).get();

    const batchUpdates = [];
    snapshot.docs.forEach((doc) => {
      batchUpdates.push(
        db.collection("users").doc(doc.id).update({
          isActive: true,
          lockedByEmergency: false,
        })
      );
    });

    await Promise.all(batchUpdates);

    await db.collection("auditLogs").add({
      type: "EMERGENCY_LOCKDOWN_LIFTED",
      actor: req.user.email,
      accountsRestored: batchUpdates.length,
      timestamp: new Date().toISOString(),
    });

    res.json({
      message: `Lockdown lifted. ${batchUpdates.length} account(s) reactivated.`,
      accountsRestored: batchUpdates.length,
    });
  } catch (err) {
    console.error("Lockdown lift failed:", err.message);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
