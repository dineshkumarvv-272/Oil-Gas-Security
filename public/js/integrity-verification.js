// public/js/integrity-verification.js

const loadingMsg = document.getElementById("loadingMsg");
const content = document.getElementById("content");
const userEmail = document.getElementById("userEmail");
const roleBadge = document.getElementById("roleBadge");
const logoutBtn = document.getElementById("logoutBtn");
const verifyBtn = document.getElementById("verifyBtn");
const simulateTamperBtn = document.getElementById("simulateTamperBtn");
const statusHero = document.getElementById("statusHero");
const issuesList = document.getElementById("issuesList");

const TYPE_LABELS = {
  MISSING_BLOCK: "MISSING BLOCK",
  HASH_MISMATCH: "HASH MISMATCH",
  BACKUP_MISMATCH: "DIFFERS FROM BACKUP",
  BROKEN_LINK: "BROKEN LINK",
};

function restoreLabel(item) {
  return item.state === "missing"
    ? `Recreate Block ${item.index} from Backup`
    : `Restore Block ${item.index} from Backup`;
}

async function runVerification() {
  verifyBtn.disabled = true;
  verifyBtn.textContent = "Validating Ledger...";

  try {
    const response = await fetch(`${BACKEND_URL}/api/blockchain/verify`, {
      credentials: "include",
    });
    const result = await response.json();

    if (result.valid) {
      statusHero.innerHTML = `
        <div class="verification-hero valid">
          <div class="hero-icon-box">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
          </div>
          <h2>Blockchain Integrity Validated</h2>
          <p>${result.totalBlocks} total block(s) verified across genesis to chain tip. No unauthorized tampering detected.</p>
        </div>
      `;
      issuesList.innerHTML = "";
      return;
    }

    statusHero.innerHTML = `
      <div class="verification-hero invalid">
        <div class="hero-icon-box">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
        </div>
        <h2>Cryptographic Tampering Detected</h2>
        <p>${result.issues.length} hash discrepancy detected across ${result.totalBlocks} stored block(s).</p>
      </div>
    `;

    const issueCards = result.issues
      .map(
        (issue) => `
      <div class="issue-card">
        <strong>Block ${issue.blockIndex} — ${TYPE_LABELS[issue.type] || issue.type}</strong><br>
        ${issue.message}
      </div>
    `
      )
      .join("");

    const restorable = result.restorable || [];
    let restorePanel;

    if (restorable.length > 0) {
      // Buttons come from `restorable` - the blocks that actually differ from
      // (or are missing versus) their backups - NOT from where the problem
      // happened to be reported. A deleted Block 3 is reported on Block 4,
      // but it is Block 3 that has to be recreated.
      restorePanel = `
        <div style="margin-top:16px; display:flex; gap:10px; flex-wrap:wrap;">
          ${restorable
            .map(
              (item) =>
                `<button class="action btn-primary restore-btn" data-index="${item.index}" data-state="${item.state}">${restoreLabel(item)}</button>`
            )
            .join("")}
          ${
            restorable.length > 1
              ? `<button class="action btn-danger restore-all-btn" style="background:linear-gradient(135deg,#C0392B,#8e2b1f); color:white;">Restore all ${restorable.length} blocks</button>`
              : ""
          }
        </div>`;
    } else {
      restorePanel = `
        <div class="issue-card" style="margin-top:16px; background:#FFF8E6; border-left-color:#C08A1E;">
          <strong>No backup available</strong><br>
          None of the affected blocks has a backup to restore from (blocks created before backups were enabled can't be recovered automatically).
        </div>`;
    }

    issuesList.innerHTML = issueCards + restorePanel;

    document.querySelectorAll(".restore-btn").forEach((btn) => {
      btn.addEventListener("click", () => restoreOne(btn));
    });
    const restoreAllBtn = document.querySelector(".restore-all-btn");
    if (restoreAllBtn) {
      restoreAllBtn.addEventListener("click", () => restoreAll(restorable, restoreAllBtn));
    }
  } catch (err) {
    console.error(err);
    statusHero.innerHTML = `<div class="issue-card">Verification failed. Check the console for details.</div>`;
  } finally {
    verifyBtn.disabled = false;
    verifyBtn.textContent = "Run Check Now";
  }
}

// Calls the restore endpoint for one block and returns a plain result object.
async function requestRestore(index) {
  const response = await fetch(`${BACKEND_URL}/api/blockchain/blocks/${index}/restore`, {
    method: "POST",
    credentials: "include",
  });
  const result = await response.json();
  return { ok: response.ok && !result.error, ...result };
}

async function restoreOne(btn) {
  const index = btn.dataset.index;
  btn.disabled = true;
  btn.textContent = "Restoring...";

  try {
    const result = await requestRestore(index);

    if (!result.ok) {
      alert(`Block ${index} was NOT restored:\n${result.error}`);
    } else {
      const verb = result.action === "recreated" ? "recreated" : "restored";
      if (result.chainStatus && result.chainStatus.valid) {
        alert(`Block ${index} ${verb} from backup. The chain is now valid.`);
      } else {
        const remaining = result.chainStatus ? result.chainStatus.issues.length : "some";
        alert(`Block ${index} ${verb} from backup, but ${remaining} issue(s) remain. Restore the other listed blocks too.`);
      }
    }
  } catch (err) {
    console.error(err);
    alert("Restore request failed. Check the console for details.");
  }

  await runVerification();
}

async function restoreAll(restorable, btn) {
  btn.disabled = true;
  btn.textContent = "Restoring all...";

  const outcomes = [];
  for (const item of restorable) {
    try {
      const result = await requestRestore(item.index);
      outcomes.push(
        result.ok
          ? `Block ${item.index}: ${result.action === "recreated" ? "recreated" : "restored"}`
          : `Block ${item.index}: NOT restored — ${result.error}`
      );
    } catch (err) {
      outcomes.push(`Block ${item.index}: request failed`);
    }
  }

  alert(outcomes.join("\n"));
  await runVerification();
}

async function init() {
  const user = await guardPage();
  if (!user) return;

  if (userEmail) userEmail.textContent = user.email;
  if (roleBadge) roleBadge.textContent = user.role.replace("_", " ");

  await runVerification();

  if (loadingMsg) loadingMsg.style.display = "none";
  if (content) content.style.display = "block";
}

async function handleSimulateTamper() {
  if (!confirm("This will intentionally alter a live block in Firestore to demonstrate automated tamper detection and cryptographic self-healing.\n\nProceed with simulation?")) {
    return;
  }

  if (simulateTamperBtn) {
    simulateTamperBtn.disabled = true;
    simulateTamperBtn.textContent = "Tampering Block...";
  }

  try {
    const res = await fetch(`${BACKEND_URL}/api/blockchain/simulate-tamper`, {
      method: "POST",
      credentials: "include",
    });
    const data = await res.json();
    if (!res.ok) {
      alert("Tamper simulation failed: " + (data.error || "Unknown error"));
      return;
    }

    // Automatically re-run verification to display the detected discrepancy
    await runVerification();
  } catch (err) {
    alert("Simulation error: " + err.message);
  } finally {
    if (simulateTamperBtn) {
      simulateTamperBtn.disabled = false;
      simulateTamperBtn.textContent = "Simulate Tamper Attack";
    }
  }
}

if (verifyBtn) verifyBtn.addEventListener("click", runVerification);
if (simulateTamperBtn) simulateTamperBtn.addEventListener("click", handleSimulateTamper);

if (logoutBtn) {
  logoutBtn.addEventListener("click", async () => {
    await fetch(`${BACKEND_URL}/api/auth/logout`, { method: "POST", credentials: "include" });
    window.location.href = "login.html";
  });
}

init();
