/**
 * config/roles.js
 *
 * Central definition of the 4 roles used across the platform:
 *   - admin
 *   - operator
 *   - security_analyst
 *   - auditor
 *
 * Each role maps to a list of permission strings. Route handlers and
 * middleware check against these permissions instead of hardcoding
 * role names everywhere, so adding/adjusting a permission later only
 * requires editing this one file.
 */

const ROLES = Object.freeze({
  ADMIN: "admin",
  OPERATOR: "operator",
  SECURITY_ANALYST: "security_analyst",
  AUDITOR: "auditor",
});

const PERMISSIONS = Object.freeze({
  // User management
  MANAGE_USERS: "manage_users",       // Admin: full — create Operator/Analyst/Auditor
  MANAGE_AUDITORS: "manage_auditors", // Operator: scoped — create Auditor accounts only

  // Sensor / dashboard
  VIEW_LIVE_SENSORS: "view_live_sensors",
  VIEW_DASHBOARD: "view_dashboard",

  // Blockchain
  VIEW_BLOCKCHAIN: "view_blockchain",
  VERIFY_BLOCKCHAIN: "verify_blockchain",
  TRIGGER_ATTACK_SIMULATION: "trigger_attack_simulation",

  // Alerts & investigation
  VIEW_ALERTS: "view_alerts",
  INVESTIGATE_TAMPERING: "investigate_tampering",

  // Logs & reports
  VIEW_AUDIT_LOGS: "view_audit_logs",
  VIEW_REPORTS: "view_reports",

  // System
  CONFIGURE_SYSTEM: "configure_system",
});

// Role -> permission list. Admin gets everything explicitly (not implicitly)
// so the matrix stays readable and auditable at a glance.
const ROLE_PERMISSIONS = Object.freeze({
  [ROLES.ADMIN]: [
    PERMISSIONS.MANAGE_USERS,
    PERMISSIONS.VIEW_LIVE_SENSORS,
    PERMISSIONS.VIEW_DASHBOARD,
    PERMISSIONS.VIEW_BLOCKCHAIN,
    PERMISSIONS.VERIFY_BLOCKCHAIN,
    PERMISSIONS.TRIGGER_ATTACK_SIMULATION,
    PERMISSIONS.VIEW_ALERTS,
    PERMISSIONS.INVESTIGATE_TAMPERING,
    PERMISSIONS.VIEW_AUDIT_LOGS,
    PERMISSIONS.VIEW_REPORTS,
    PERMISSIONS.CONFIGURE_SYSTEM,
  ],

  [ROLES.OPERATOR]: [
    PERMISSIONS.VIEW_LIVE_SENSORS,
    PERMISSIONS.VIEW_DASHBOARD,
    PERMISSIONS.VIEW_ALERTS,
    PERMISSIONS.VIEW_REPORTS,
    PERMISSIONS.MANAGE_AUDITORS,
  ],

  [ROLES.SECURITY_ANALYST]: [
    PERMISSIONS.VIEW_DASHBOARD,
    PERMISSIONS.VIEW_ALERTS,
    PERMISSIONS.VIEW_BLOCKCHAIN,
    PERMISSIONS.VERIFY_BLOCKCHAIN,
    PERMISSIONS.INVESTIGATE_TAMPERING,
    PERMISSIONS.VIEW_AUDIT_LOGS,
    PERMISSIONS.TRIGGER_ATTACK_SIMULATION, // useful for testing detection
  ],

  [ROLES.AUDITOR]: [
    // Read-only across the board
    PERMISSIONS.VIEW_DASHBOARD,
    PERMISSIONS.VIEW_BLOCKCHAIN,
    PERMISSIONS.VIEW_AUDIT_LOGS,
    PERMISSIONS.VIEW_REPORTS,
  ],
});

/**
 * Returns true if the given role has the given permission.
 */
function roleHasPermission(role, permission) {
  const perms = ROLE_PERMISSIONS[role];
  return Array.isArray(perms) && perms.includes(permission);
}

/**
 * Returns the full permission list for a role (empty array if role unknown).
 */
function getPermissionsForRole(role) {
  return ROLE_PERMISSIONS[role] || [];
}

module.exports = {
  ROLES,
  PERMISSIONS,
  ROLE_PERMISSIONS,
  roleHasPermission,
  getPermissionsForRole,
};
