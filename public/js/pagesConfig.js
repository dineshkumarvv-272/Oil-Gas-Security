// public/js/pagesConfig.js
//
// Single source of truth for every page in the system: what it's called,
// its SVG icon, its URL, and which roles are allowed to see/open it.
// Both the Dashboard (to decide which boxes to show) and each individual
// page (to guard itself) read from this same list.

const ROLES = {
  ADMIN: "admin",
  OPERATOR: "operator",
  SECURITY_ANALYST: "security_analyst",
  AUDITOR: "auditor",
};

const SVG_ICONS = {
  sensors: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>`,
  blockchain: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="8" height="8" rx="2"/><rect x="14" y="7" width="8" height="8" rx="2"/><path d="M10 11h4"/><path d="M6 15v3a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-3"/></svg>`,
  integrity: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>`,
  simulation: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="22" y1="12" x2="18" y2="12"/><line x1="6" y1="12" x2="2" y2="12"/><line x1="12" y1="6" x2="12" y2="2"/><line x1="12" y1="22" x2="12" y2="18"/></svg>`,
  alerts: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>`,
  audit: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>`,
  reports: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`,
  users: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
  timeline: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
  risk: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`,
  threat: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>`,
  profile: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`,
};

const PAGES = [
  {
    id: "sensor-monitoring",
    title: "Sensor Monitoring",
    description: "Live industrial sensor readings: temperature, pressure, and flow rates.",
    icon: SVG_ICONS.sensors,
    href: "sensor-monitoring.html",
    roles: [ROLES.ADMIN, ROLES.OPERATOR],
  },
  {
    id: "blockchain-explorer",
    title: "Blockchain Explorer",
    description: "Cryptographic ledger records, SHA-256 blocks, and audit hashes.",
    icon: SVG_ICONS.blockchain,
    href: "blockchain-explorer.html",
    roles: [ROLES.ADMIN, ROLES.SECURITY_ANALYST, ROLES.AUDITOR],
  },
  {
    id: "integrity-verification",
    title: "Integrity Verification",
    description: "Run automated hash verification across the entire blockchain.",
    icon: SVG_ICONS.integrity,
    href: "integrity-verification.html",
    roles: [ROLES.ADMIN, ROLES.SECURITY_ANALYST],
  },
  {
    id: "attack-simulation",
    title: "Network Security Scanner",
    description: "Scan network targets, inspect open TCP ports, and detect exposed industrial services.",
    icon: SVG_ICONS.simulation,
    href: "attack-simulation.html",
    roles: [ROLES.ADMIN, ROLES.SECURITY_ANALYST],
  },
  {
    id: "alerts",
    title: "Security Alerts",
    description: "Real-time queue of MITRE ATT&CK detections and account alerts.",
    icon: SVG_ICONS.alerts,
    href: "alerts.html",
    roles: [ROLES.ADMIN, ROLES.OPERATOR, ROLES.SECURITY_ANALYST],
  },
  {
    id: "audit-logs",
    title: "Compliance Audit Logs",
    description: "Searchable compliance log of authentication, access, and administration.",
    icon: SVG_ICONS.audit,
    href: "audit-logs.html",
    roles: [ROLES.ADMIN, ROLES.SECURITY_ANALYST, ROLES.AUDITOR],
  },
  {
    id: "reports",
    title: "Security Reports",
    description: "Generate and export verifiable PDF & DOCX compliance reports.",
    icon: SVG_ICONS.reports,
    href: "reports.html",
    roles: [ROLES.ADMIN, ROLES.OPERATOR, ROLES.AUDITOR],
  },
  {
    id: "user-management",
    title: "Access Management",
    description: "Provision roles, reset credentials, and enforce emergency lockdowns.",
    icon: SVG_ICONS.users,
    href: "user-management.html",
    roles: [ROLES.ADMIN, ROLES.OPERATOR, ROLES.SECURITY_ANALYST, ROLES.AUDITOR],
  },
  {
    id: "timeline",
    title: "Facility Timeline",
    description: "Unified chronological narrative of industrial sensor events and platform security.",
    icon: SVG_ICONS.timeline,
    href: "timeline.html",
    roles: [ROLES.ADMIN, ROLES.SECURITY_ANALYST, ROLES.AUDITOR],
  },
  {
    id: "risk-assessment",
    title: "Risk Assessment",
    description: "Real-time threat evaluation combining sensor data and ledger health.",
    icon: SVG_ICONS.risk,
    href: "risk-assessment.html",
    roles: [ROLES.ADMIN, ROLES.SECURITY_ANALYST],
  },
  {
    id: "threat-intelligence",
    title: "Threat Intelligence",
    description: "Advisories and active defense rules against industrial cyber threats.",
    icon: SVG_ICONS.threat,
    href: "threat-intelligence.html",
    roles: [ROLES.ADMIN, ROLES.SECURITY_ANALYST],
  },
  {
    id: "profile",
    title: "My Profile",
    description: "Manage credentials, account details, and security preferences.",
    icon: SVG_ICONS.profile,
    href: "profile.html",
    roles: [ROLES.ADMIN, ROLES.OPERATOR, ROLES.SECURITY_ANALYST, ROLES.AUDITOR],
  },
];

// Returns only the pages a given role is allowed to see.
// (Profile is excluded from the dashboard grid — it's linked from the header instead.)
function getPagesForRole(role) {
  return PAGES.filter((page) => page.roles.includes(role) && page.id !== "profile");
}
