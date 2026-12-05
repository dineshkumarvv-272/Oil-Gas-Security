
/*
 * File: public/js/attack-simulation.js
 *
 * Controlled Nmap-backed network assessment UI.
 *
 * Fixes:
 * - Avoids redeclaring BACKEND_URL.
 * - Adds missing escapeHtml() helper.
 * - Handles initialization and API errors.
 * - Prevents the page from remaining stuck on Loading...
 * - Preserves scan profiles, assessment results, risk findings,
 *   custom TCP ports, and logout functionality.
 */

"use strict";

/* ============================================================
   CONFIGURATION
   ============================================================ */

/*
 * BACKEND_URL is provided by the existing configuration script.
 * Do not declare another const BACKEND_URL in this file.
 *
 * An empty configured URL uses the same origin as the website.
 */

function getBackendUrl() {
  let configuredUrl = "";

  if (typeof BACKEND_URL !== "undefined") {
    configuredUrl = BACKEND_URL;
  } else if (typeof window.BACKEND_URL !== "undefined") {
    configuredUrl = window.BACKEND_URL;
  }

  if (typeof configuredUrl !== "string") {
    throw new Error("BACKEND_URL must be a string.");
  }

  return configuredUrl.replace(/\/+$/, "");
}

function getApiUrl(path) {
  return `${getBackendUrl()}${path}`;
}

const $ = (id) => document.getElementById(id);

/* ============================================================
   HTML ESCAPING
   ============================================================ */

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]);
}

/* ============================================================
   STATUS AND RESPONSE HELPERS
   ============================================================ */

function setStatus(message, type = "") {
  const el = $("status");

  if (!el) {
    console.warn("Assessment status element was not found:", message);
    return;
  }

  el.textContent = message;
  el.className = `scan-status ${type}`.trim();
}

function showLoading(message = "Loading...") {
  const loading = $("loadingMsg");
  const pageContent = $("content");

  if (loading) {
    loading.textContent = message;
    loading.style.display = "block";
  }

  if (pageContent) {
    pageContent.style.display = "none";
  }
}

function showContent() {
  const loading = $("loadingMsg");
  const pageContent = $("content");

  if (loading) {
    loading.style.display = "none";
  }

  if (pageContent) {
    pageContent.style.display = "block";
  }
}

async function readResponse(response) {
  const text = await response.text();

  if (!text) {
    return {};
  }

  try {
    return JSON.parse(text);
  } catch {
    if (!response.ok) {
      throw new Error(
        `Server request failed with status ${response.status}.`
      );
    }

    throw new Error(
      "The server returned an invalid response. Check the backend route."
    );
  }
}

/* ============================================================
   SCAN RESULT FORMATTING
   ============================================================ */

function formatDuration(ms) {
  const milliseconds = Number(ms || 0);
  const seconds = Math.max(0, milliseconds / 1000);

  if (seconds < 1) {
    return `${Math.round(milliseconds)} ms`;
  }

  return `${seconds.toFixed(1)} s`;
}

function parseCustomPorts(value) {
  if (!value.trim()) {
    return [];
  }

  const ports = [
    ...new Set(
      value
        .split(",")
        .map((port) => port.trim())
        .filter(Boolean)
    ),
  ];

  for (const port of ports) {
    if (!/^\d+$/.test(port)) {
      throw new Error(
        `Invalid TCP port "${port}". Enter port numbers separated by commas.`
      );
    }

    const number = Number(port);

    if (number < 1 || number > 65535) {
      throw new Error(
        `Port ${port} is outside the valid TCP port range (1–65535).`
      );
    }
  }

  return ports.map(Number);
}

function productText(row) {
  const product = [
    row.product,
    row.version,
  ]
    .filter(Boolean)
    .join(" ");

  const extra = row.extrainfo
    ? ` (${row.extrainfo})`
    : "";

  return product ? product + extra : "—";
}

/* ============================================================
   RENDER ASSESSMENT RESULTS
   ============================================================ */

function renderResults(result) {
  const resultsElement = $("results");

  if (resultsElement) {
    resultsElement.style.display = "block";
  }

  const setText = (id, value) => {
    const element = $(id);

    if (element) {
      element.textContent = value;
    }
  };

  setText("mTarget", result.target || "—");
  setText("mHost", result.hostUp ? "UP" : "DOWN");
  setText("mScanned", result.portsRequested ?? 0);
  setText("mOpen", result.openPorts ?? 0);
  setText("mRisky", result.riskyPorts ?? 0);
  setText("mDuration", formatDuration(result.durationMs));

  const resolvedAddress = $("resolvedAddress");

  if (resolvedAddress) {
    const addresses = result.resolvedAddresses || [];
    const hostnames = result.hostnames || [];

    resolvedAddress.textContent =
      `Resolved: ${addresses.join(", ") || "not available"}` +
      (
        hostnames.length
          ? ` • Hostname: ${hostnames.join(", ")}`
          : ""
      );
  }

  setText(
    "command",
    result.commandSummary || "Nmap assessment completed."
  );

  /* Open ports table */

  const body = $("portsBody");

  if (body) {
    body.replaceChildren();
  }

  const openPorts = Array.isArray(result.open)
    ? result.open
    : [];

  const emptyPorts = $("emptyPorts");

  if (emptyPorts) {
    emptyPorts.style.display =
      openPorts.length ? "none" : "block";
  }

  for (const row of openPorts) {
    const tr = document.createElement("tr");

    const riskText = row.risk
      ? `${row.severity || "Review"}: ${
          row.riskReason || "Review exposure"
        }`
      : "No predefined OT risk flag";

    const cells = [
      `${row.port ?? "—"}/${row.protocol || "tcp"}`,
      row.state || "—",
      row.service || "unknown",
      productText(row),
      row.reason || "—",
    ];

    for (const value of cells) {
      const td = document.createElement("td");
      td.textContent = String(value);
      tr.appendChild(td);
    }

    const severityCell = document.createElement("td");
    const severity = String(row.severity || "Info");

    severityCell.className =
      `severity ${severity.replace(/[^a-zA-Z0-9_-]/g, "")}`;

    severityCell.textContent = riskText;
    tr.appendChild(severityCell);

    if (body) {
      body.appendChild(tr);
    }
  }

  /* Risk findings */

  const findingsElement = $("findings");

  if (!findingsElement) {
    return;
  }

  findingsElement.replaceChildren();

  const findings = Array.isArray(result.findings)
    ? result.findings
    : [];

  for (const finding of findings) {
    const item = document.createElement("div");
    item.className = "finding";

    const title = document.createElement("strong");

    title.textContent =
      `${finding.severity || "Info"} — ` +
      `TCP/${finding.port ?? "—"} ` +
      `${finding.service || "service"}`;

    const description = document.createElement("p");
    description.textContent =
      finding.finding || "Review this exposed service.";

    const recommendation = document.createElement("p");
    const recommendationLabel = document.createElement("strong");

    recommendationLabel.textContent = "Recommendation: ";

    recommendation.appendChild(recommendationLabel);
    recommendation.appendChild(
      document.createTextNode(
        finding.recommendation ||
        "Restrict access to authorized hosts."
      )
    );

    item.appendChild(title);
    item.appendChild(description);
    item.appendChild(recommendation);

    findingsElement.appendChild(item);
  }

  if (findings.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty";

    empty.textContent =
      "No predefined high-risk OT/service exposure was detected in this scan.";

    findingsElement.appendChild(empty);
  }
}

/* ============================================================
   LOAD SCAN PROFILES
   ============================================================ */

async function loadProfiles() {
  const response = await fetch(
    getApiUrl("/api/attack-simulation/profiles"),
    {
      method: "GET",
      credentials: "include",
      headers: {
        Accept: "application/json",
      },
    }
  );

  const data = await readResponse(response);

  if (!response.ok) {
    throw new Error(
      data.error || "Unable to load scan profiles."
    );
  }

  const select = $("profile");

  if (!select) {
    throw new Error(
      "The scan profile selector was not found in the HTML."
    );
  }

  const profiles = [
    ...(Array.isArray(data.profiles) ? data.profiles : []),
  ];

  if (data.custom) {
    profiles.push(data.custom);
  }

  if (profiles.length === 0) {
    throw new Error(
      "The server did not return any scan profiles."
    );
  }

  select.replaceChildren();

  for (const profile of profiles) {
    if (!profile || !profile.id) {
      continue;
    }

    const option = document.createElement("option");

    option.value = profile.id;
    option.textContent = profile.label || profile.id;
    option.dataset.description = profile.description || "";

    select.appendChild(option);
  }

  if (select.options.length === 0) {
    throw new Error(
      "No valid scan profiles were returned by the server."
    );
  }

  updateProfileDescription();
}

function updateProfileDescription() {
  const select = $("profile");
  const description = $("profileDescription");
  const customPortsField = $("customPortsField");

  const selected = select?.selectedOptions?.[0];

  if (description) {
    description.textContent =
      selected?.dataset.description || "";
  }

  if (customPortsField) {
    customPortsField.style.display =
      selected?.value === "custom" ? "block" : "none";
  }

  document.querySelectorAll(".profile-preset-card").forEach((card) => {
    card.classList.toggle("active", card.dataset.profile === select?.value);
  });
}

/* ============================================================
   RUN CONTROLLED NETWORK ASSESSMENT
   ============================================================ */

async function runScan() {
  const targetInput = $("target");
  const profileSelect = $("profile");
  const customPortsInput = $("customPorts");
  const button = $("scanBtn");

  if (!targetInput || !profileSelect || !button) {
    setStatus(
      "The target, profile, or scan button is missing from the HTML.",
      "error"
    );
    return;
  }

  const target = targetInput.value.trim();
  const mode = profileSelect.value;

  let customPorts = [];

  if (!target) {
    setStatus(
      "Enter a localhost or private-network target first.",
      "error"
    );
    return;
  }

  /*
   * The backend must independently validate and authorize the target.
   * Only scan systems you own or have explicit permission to assess.
   */
  try {
    customPorts = parseCustomPorts(
      customPortsInput?.value || ""
    );
  } catch (error) {
    setStatus(error.message, "error");
    return;
  }

  if (mode === "custom" && customPorts.length === 0) {
    setStatus(
      "Enter at least one custom TCP port.",
      "error"
    );
    return;
  }

  button.disabled = true;
  button.textContent = "Scanning…";

  setStatus(
    "Running controlled Nmap service detection. This may take a little while…"
  );

  try {
    const response = await fetch(
      getApiUrl("/api/attack-simulation/scan"),
      {
        method: "POST",
        credentials: "include",

        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },

        body: JSON.stringify({
          target,
          mode,
          customPorts,
        }),
      }
    );

    const data = await readResponse(response);

    if (!response.ok || data.error) {
      throw new Error(
        data.error || `Scan failed (${response.status}).`
      );
    }

    renderResults(data);

    setStatus(
      `Assessment completed: ${data.openPorts ?? 0} open port(s), ` +
      `${data.riskyPorts ?? 0} predefined risk finding(s).`,
      "success"
    );
  } catch (error) {
    console.error("Network assessment failed:", error);

    let msg = error.message || "Network assessment failed. Check the backend server.";
    if (error.name === "TypeError" && String(msg).toLowerCase().includes("fetch")) {
      msg = "Unable to connect to the backend server. Please verify 'node server.js' is running.";
    }
    setStatus(msg, "error");
  } finally {
    button.disabled = false;
    button.textContent = "Run Assessment";
  }
}

/* ============================================================
   LOGOUT
   ============================================================ */

async function logout() {
  const button = $("logoutBtn");

  if (button) {
    button.disabled = true;
  }

  try {
    await fetch(
      getApiUrl("/api/auth/logout"),
      {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
        },
      }
    );
  } catch (error) {
    console.error("Logout request failed:", error);
  } finally {
    window.location.href = "login.html";
  }
}

/* ============================================================
   INITIALIZE PAGE
   ============================================================ */

async function init() {
  showLoading("Loading network security scanner...");

  try {
    if (typeof guardPage !== "function") {
      throw new Error(
        "guardPage() is unavailable. Check the authentication script in the HTML."
      );
    }

    // Check the existing configuration without redeclaring BACKEND_URL.
    getBackendUrl();

    const user = await guardPage();

    if (!user) {
      showContent();

      setStatus(
        "Please log in to access network assessment.",
        "error"
      );

      return;
    }

    const emailElement = $("userEmail");
    const roleElement = $("roleBadge");

    if (emailElement) {
      emailElement.textContent = user.email || "";
    }

    if (roleElement) {
      roleElement.textContent =
        String(user.role || "").replace(/_/g, " ");
    }

    const logoutButton = $("logoutBtn");
    const profileSelect = $("profile");
    const scanButton = $("scanBtn");
    const clearButton = $("clearBtn");

    if (logoutButton) {
      logoutButton.addEventListener("click", logout);
    }

    if (profileSelect) {
      profileSelect.addEventListener(
        "change",
        updateProfileDescription
      );
    }

    if (scanButton) {
      scanButton.addEventListener("click", runScan);
    }

    if (clearButton) {
      clearButton.addEventListener("click", () => {
        const targetInput = $("target");
        const customPortsInput = $("customPorts");
        const results = $("results");

        if (targetInput) {
          targetInput.value = "127.0.0.1";
        }

        if (customPortsInput) {
          customPortsInput.value = "";
        }

        if (results) {
          results.style.display = "none";
        }

        const portsBody = $("portsBody");
        const findings = $("findings");
        const emptyPorts = $("emptyPorts");

        if (portsBody) {
          portsBody.replaceChildren();
        }

        if (findings) {
          findings.replaceChildren();
        }

        if (emptyPorts) {
          emptyPorts.style.display = "block";
        }

        setStatus("");
      });
    }

    // Quick target buttons
    document.querySelectorAll(".chip-btn[data-target]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetInput = $("target");
        if (targetInput) {
          targetInput.value = btn.dataset.target;
        }
      });
    });

    // Profile preset cards
    document.querySelectorAll(".profile-preset-card[data-profile]").forEach((card) => {
      card.addEventListener("click", () => {
        const select = $("profile");
        if (select) {
          select.value = card.dataset.profile;
          updateProfileDescription();
        }
      });
    });

    /*
     * Show the page before loading profiles so profile errors
     * are visible instead of leaving the user on Loading...
     */
    showContent();
    setStatus("Loading scan profiles...");

    await loadProfiles();

    setStatus(
      "Select an authorized target and scan profile to begin."
    );
  } catch (error) {
    console.error(
      "Network security scanner page initialization failed:",
      error
    );

    showContent();

    setStatus(
      error.message ||
      "Unable to initialize the network security scanner.",
      "error"
    );
  }
}

/* ============================================================
   START
   ============================================================ */

init();
