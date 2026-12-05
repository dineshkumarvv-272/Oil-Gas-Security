
/*
 * File: public/js/reports.js
 * Handles the OT Security Reports page.
 *
 * Website: Displays all six summary cards.
 * PDF: Summary cards remain removed in reportGenerator.js.
 * Word: Executive Summary remains unchanged.
 */

"use strict";

/* ============================================================
   DOM ELEMENTS
   ============================================================ */

const loadingMsg = document.getElementById("loadingMsg");
const content = document.getElementById("content");
const userEmail = document.getElementById("userEmail");
const roleBadge = document.getElementById("roleBadge");
const logoutBtn = document.getElementById("logoutBtn");

const fromDateInput = document.getElementById("fromDate");
const toDateInput = document.getElementById("toDate");
const generateBtn = document.getElementById("generateBtn");
const reportOutput = document.getElementById("reportOutput");

const summaryGrid = document.getElementById("summaryGrid");
const blocksTitle = document.getElementById("blocksTitle");
const blocksBody = document.getElementById("blocksBody");
const logsTitle = document.getElementById("logsTitle");
const logsBody = document.getElementById("logsBody");
const statusMsg = document.getElementById("statusMsg");

const downloadPdfBtn = document.getElementById("downloadPdfBtn");
const downloadDocxBtn = document.getElementById("downloadDocxBtn");

/* ============================================================
   BACKEND CONFIGURATION
   ============================================================ */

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

/* ============================================================
   PAGE STATUS
   ============================================================ */

function setStatus(message, type = "") {
  if (!statusMsg) return;

  statusMsg.textContent = message;
  statusMsg.className = `status-msg ${type}`;
}

function showLoading(message = "Loading...") {
  if (loadingMsg) {
    loadingMsg.textContent = message;
    loadingMsg.style.display = "block";
  }

  if (content) {
    content.style.display = "none";
  }
}

function showContent() {
  if (loadingMsg) {
    loadingMsg.style.display = "none";
  }

  if (content) {
    content.style.display = "block";
  }
}

/* ============================================================
   DATE HELPERS
   ============================================================ */

function todayStr() {
  const date = new Date();

  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function defaultFromStr() {
  const date = new Date();
  date.setDate(date.getDate() - 7);

  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

/* ============================================================
   SAFE DISPLAY HELPERS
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

function formatTimestamp(value) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return escapeHtml(value);
  }

  return escapeHtml(date.toLocaleString());
}

function showReportOutput() {
  if (reportOutput) {
    reportOutput.style.display = "block";
  }
}

function hideReportOutput() {
  if (reportOutput) {
    reportOutput.style.display = "none";
  }
}

/* ============================================================
   SIX WEBSITE SUMMARY CARDS
   ============================================================ */

function renderSummary(summary = {}) {
  if (!summaryGrid) {
    console.warn("Summary grid element was not found.");
    return;
  }

  const items = [
    {
      num: summary.totalBlocks ?? 0,
      lbl: "Blocks Generated",
    },
    {
      num: summary.totalLogins ?? 0,
      lbl: "Logins",
    },
    {
      num: summary.totalFailedLogins ?? 0,
      lbl: "Failed Logins",
      danger: Number(summary.totalFailedLogins) > 0,
    },
    {
      num: summary.totalUserManagementActions ?? 0,
      lbl: "User Mgmt Actions",
    },
    {
      num: summary.totalAccessDenied ?? 0,
      lbl: "Access Denied",
      danger: Number(summary.totalAccessDenied) > 0,
    },
    {
      num: summary.chainValid ? "VALID" : "INVALID",
      lbl: "Current Blockchain Status",
      danger: !summary.chainValid,
    },
  ];

  /*
   * Keep the existing summary-card HTML structure and CSS classes.
   * escapeHtml prevents values from being interpreted as HTML.
   */
  summaryGrid.innerHTML = items.map((item) => `
    <div class="summary-card">
      <div class="num${item.danger ? " summary-danger" : ""}">
        ${escapeHtml(item.num)}
      </div>
      <div class="lbl">${escapeHtml(item.lbl)}</div>
    </div>
  `).join("");

  /*
   * Restore the summary section if a previous version hid it.
   * Existing CSS controls the card layout.
   */
  const summaryContainer =
    summaryGrid.closest(".summary-section") ||
    summaryGrid.closest(".summary-container");

  if (summaryContainer) {
    summaryContainer.style.display = "";
  }

  summaryGrid.style.display = "";
}

/* ============================================================
   BLOCKCHAIN RECORDS
   ============================================================ */

function renderBlocks(blocks = []) {
  if (!blocksTitle || !blocksBody) {
    console.warn("Blocks preview elements are missing.");
    return;
  }

  const safeBlocks = Array.isArray(blocks) ? blocks : [];

  blocksTitle.textContent =
    `Blocks Generated (${safeBlocks.length})`;

  if (safeBlocks.length === 0) {
    blocksBody.innerHTML = `
      <tr>
        <td colspan="4" class="empty-note">
          No blocks generated in this range.
        </td>
      </tr>
    `;
    return;
  }

  blocksBody.innerHTML = safeBlocks.map((block) => {
    const data = block.data || {};

    const hash = block.hash
      ? `${String(block.hash).slice(0, 16)}...`
      : "—";

    return `
      <tr>
        <td>${escapeHtml(block.index)}</td>
        <td>${formatTimestamp(block.timestamp)}</td>
        <td>
          ${escapeHtml(data.temperature ?? "—")}°C /
          ${escapeHtml(data.pressure ?? "—")} PSI /
          ${escapeHtml(data.flowRate ?? "—")} L/min
        </td>
        <td style="font-family:monospace;font-size:12px;">
          ${escapeHtml(hash)}
        </td>
      </tr>
    `;
  }).join("");
}

/* ============================================================
   AUDIT LOGS
   ============================================================ */

function renderLogs(logs = []) {
  if (!logsTitle || !logsBody) {
    console.warn("Audit log preview elements are missing.");
    return;
  }

  const safeLogs = Array.isArray(logs) ? logs : [];

  logsTitle.textContent =
    `Audit & Validation Logs (${safeLogs.length})`;

  if (safeLogs.length === 0) {
    logsBody.innerHTML = `
      <tr>
        <td colspan="3" class="empty-note">
          No audit events in this range.
        </td>
      </tr>
    `;
    return;
  }

  logsBody.innerHTML = safeLogs.map((log) => `
    <tr>
      <td>${formatTimestamp(log.timestamp)}</td>
      <td>${escapeHtml(
        String(log.type || "EVENT").replace(/_/g, " ")
      )}</td>
      <td>${escapeHtml(log.description || "—")}</td>
    </tr>
  `).join("");
}

/* ============================================================
   API RESPONSE
   ============================================================ */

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
        `The server returned an error (${response.status}).`
      );
    }

    throw new Error(
      "The server returned an invalid response. Check the API route."
    );
  }
}

function validateDateRange() {
  if (!fromDateInput || !toDateInput) {
    setStatus("Report date fields are missing.", "error");
    return false;
  }

  const from = fromDateInput.value;
  const to = toDateInput.value;

  if (!from || !to) {
    setStatus(
      "Please select both a start and end date.",
      "error"
    );
    return false;
  }

  if (from > to) {
    setStatus(
      "Start date must not be after the end date.",
      "error"
    );
    return false;
  }

  return true;
}

/* ============================================================
   GENERATE WEBSITE REPORT
   ============================================================ */

async function generateReport() {
  if (!validateDateRange()) {
    return;
  }

  if (!generateBtn) {
    setStatus("Generate Report button was not found.", "error");
    return;
  }

  const from = fromDateInput.value;
  const to = toDateInput.value;

  generateBtn.disabled = true;
  setStatus("Generating report...");
  hideReportOutput();

  try {
    const url =
      `${getApiUrl("/api/reports")}` +
      `?from=${encodeURIComponent(from)}` +
      `&to=${encodeURIComponent(to)}`;

    const response = await fetch(url, {
      method: "GET",
      credentials: "include",
      headers: {
        Accept: "application/json",
      },
    });

    const data = await readResponse(response);

    if (!response.ok || data.error) {
      throw new Error(
        data.error ||
        `Report request failed (${response.status}).`
      );
    }

    if (
      !data.summary ||
      !Array.isArray(data.blocks) ||
      !Array.isArray(data.logs)
    ) {
      throw new Error(
        "The report response is missing summary, blocks, or logs."
      );
    }

    // Website preview includes all six summary cards.
    renderSummary(data.summary);
    renderBlocks(data.blocks);
    renderLogs(data.logs);

    showReportOutput();

    setStatus("Report generated successfully.", "success");
  } catch (error) {
    console.error("Report generation error:", error);

    hideReportOutput();

    setStatus(
      error.message ||
        "Failed to generate the report. Please try again.",
      "error"
    );
  } finally {
    generateBtn.disabled = false;
  }
}

/* ============================================================
   DOWNLOAD PDF OR WORD
   ============================================================ */

function download(format) {
  if (!validateDateRange()) {
    return;
  }

  if (!["pdf", "docx"].includes(format)) {
    setStatus("Unsupported report format.", "error");
    return;
  }

  try {
    const from = fromDateInput.value;
    const to = toDateInput.value;

    const url =
      `${getApiUrl("/api/reports/download")}` +
      `?from=${encodeURIComponent(from)}` +
      `&to=${encodeURIComponent(to)}` +
      `&format=${encodeURIComponent(format)}`;

    setStatus(`Preparing ${format.toUpperCase()} download...`);

    window.location.assign(url);
  } catch (error) {
    console.error("Report download error:", error);

    setStatus(
      error.message || "Unable to start the download.",
      "error"
    );
  }
}

/* ============================================================
   PAGE INITIALIZATION
   ============================================================ */

async function init() {
  showLoading("Loading reports...");

  try {
    if (typeof guardPage !== "function") {
      throw new Error(
        "guardPage() is unavailable. Check the authentication script in reports.html."
      );
    }

    // Check configuration before making API requests.
    getBackendUrl();

    const user = await guardPage();

    if (!user) {
      showContent();

      setStatus(
        "Please log in to access reports.",
        "error"
      );

      return;
    }

    if (userEmail) {
      userEmail.textContent = user.email || "";
    }

    if (roleBadge) {
      roleBadge.textContent =
        String(user.role || "").replace(/_/g, " ");
    }

    if (fromDateInput) {
      fromDateInput.value = defaultFromStr();
    }

    if (toDateInput) {
      toDateInput.value = todayStr();
    }

    // Ensure the six-card section is visible on initial load.
    if (summaryGrid) {
      const summaryContainer =
        summaryGrid.closest(".summary-section") ||
        summaryGrid.closest(".summary-container");

      if (summaryContainer) {
        summaryContainer.style.display = "";
      }

      summaryGrid.style.display = "";
    }

    showContent();

    setStatus(
      "Select a date range and generate a report."
    );
  } catch (error) {
    console.error(
      "Reports page initialization failed:",
      error
    );

    // Do not leave the page stuck on Loading...
    showContent();

    setStatus(
      error.message ||
        "Unable to initialize the reports page.",
      "error"
    );
  }
}

/* ============================================================
   EVENT LISTENERS
   ============================================================ */

if (generateBtn) {
  generateBtn.addEventListener("click", generateReport);
}

if (downloadPdfBtn) {
  downloadPdfBtn.addEventListener("click", () => {
    download("pdf");
  });
}

document.querySelectorAll(".download-pdf-mirror").forEach((btn) => {
  btn.addEventListener("click", () => download("pdf"));
});

if (downloadDocxBtn) {
  downloadDocxBtn.addEventListener("click", () => {
    download("docx");
  });
}

document.querySelectorAll(".download-docx-mirror").forEach((btn) => {
  btn.addEventListener("click", () => download("docx"));
});

if (logoutBtn) {
  logoutBtn.addEventListener("click", async () => {
    logoutBtn.disabled = true;

    try {
      await fetch(getApiUrl("/api/auth/logout"), {
        method: "POST",
        credentials: "include",
        headers: {
          Accept: "application/json",
        },
      });
    } catch (error) {
      console.error("Logout request failed:", error);
    } finally {
      window.location.href = "login.html";
    }
  });
}

/* ============================================================
   START
   ============================================================ */

init();
