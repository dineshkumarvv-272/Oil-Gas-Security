// public/js/blockchain-explorer.js

const loadingMsg = document.getElementById("loadingMsg");
const content = document.getElementById("content");
const userEmail = document.getElementById("userEmail");
const roleBadge = document.getElementById("roleBadge");
const logoutBtn = document.getElementById("logoutBtn");

const totalBlocksCount = document.getElementById("totalBlocksCount");
const latestBlockIndex = document.getElementById("latestBlockIndex");
const searchInput = document.getElementById("searchInput");
const clearSearchBtn = document.getElementById("clearSearchBtn");
const cardsViewBtn = document.getElementById("cardsViewBtn");
const tableViewBtn = document.getElementById("tableViewBtn");
const cardsView = document.getElementById("cardsView");
const tableView = document.getElementById("tableView");
const tbody = document.getElementById("blocksTableBody");
const footnoteText = document.getElementById("footnoteText");

let allBlocks = [];
let activeView = "cards"; // "cards" or "table"

function escapeHtml(str) {
  if (str === undefined || str === null) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function shortHash(hash, length = 12) {
  if (!hash) return "—";
  if (hash.length <= length * 2) return hash;
  return `${hash.slice(0, length)}...${hash.slice(-8)}`;
}

function copyToClipboard(text, btnEl) {
  if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(() => {
      const orig = btnEl.textContent;
      btnEl.textContent = "Copied";
      setTimeout(() => { btnEl.textContent = orig; }, 1500);
    });
  }
}

window.copyBlockField = function(text, event) {
  copyToClipboard(text, event.target);
};

window.clearSearch = function() {
  if (searchInput) {
    searchInput.value = "";
    searchInput.focus();
  }
  applyFilter();
};

function filterBlocks(rawQuery) {
  const query = (rawQuery || "").trim().toLowerCase();
  if (!query) return allBlocks;

  // 1. Check for Block Index / Height search (e.g. "54", "#54", "block 54", "b54", "height 54")
  const cleanNum = query.replace(/^(block|height|b)?\s*#?/i, "").trim();
  const isPureNumber = /^\d+$/.test(cleanNum);
  const isGenesis = query === "genesis" || query === "genesis block" || (isPureNumber && parseInt(cleanNum, 10) === 0);

  if (isGenesis) {
    return allBlocks.filter((b) => b.index === 0);
  }

  if (isPureNumber && cleanNum.length <= 5) {
    const target = parseInt(cleanNum, 10);
    // Find exact match or blocks starting with these digits
    const matches = allBlocks.filter(
      (b) => b.index === target || String(b.index).startsWith(cleanNum)
    );
    // Sort exact index match to the very top, remaining in descending order
    matches.sort((a, b) => (a.index === target ? -1 : b.index === target ? 1 : b.index - a.index));
    return matches;
  }

  // 2. Hash, sensor data, or timestamp search
  const hexQuery = query.replace(/^0x/i, "");

  return allBlocks.filter((b) => {
    // Hash matching
    if (b.hash && b.hash.toLowerCase().includes(hexQuery)) return true;
    if (b.previousHash && b.previousHash.toLowerCase().includes(hexQuery)) return true;

    // Sensor readings matching
    if (b.data) {
      if (b.data.temperature !== undefined && String(b.data.temperature).includes(query)) return true;
      if (b.data.pressure !== undefined && String(b.data.pressure).includes(query)) return true;
      if (b.data.flowRate !== undefined && String(b.data.flowRate).includes(query)) return true;
    }

    // Timestamp matching
    const dateStr = new Date(b.timestamp).toLocaleString().toLowerCase();
    if (dateStr.includes(query)) return true;

    return false;
  });
}

function renderCards(blocks, query = "") {
  if (blocks.length === 0) {
    cardsView.innerHTML = `
      <div class="empty-search-card">
        <div class="empty-search-title">No matching cryptographic blocks found</div>
        <p class="empty-search-desc">
          ${query ? `No records matched <strong>&ldquo;${escapeHtml(query)}&rdquo;</strong>.` : "No blocks currently exist in the chain."}<br>
          Search by block index (e.g. 54, #54), hash prefix, or sensor reading.
        </p>
        ${query ? `<button class="btn btn-outline" style="font-size:12px; padding:6px 14px;" onclick="clearSearch()">Clear Filter</button>` : ""}
      </div>
    `;
    return;
  }

  cardsView.innerHTML = blocks
    .map((block) => {
      const isGenesis = block.index === 0;
      const data = block.data || {};
      const dateStr = new Date(block.timestamp).toLocaleString();

      return `
        <div class="block-card ${isGenesis ? "genesis" : ""}">
          <div class="block-card-header">
            <div class="block-id-group">
              <span class="block-index-badge">${isGenesis ? "GENESIS BLOCK #0" : `BLOCK #${block.index}`}</span>
              <span class="block-timestamp">Recorded: ${dateStr}</span>
            </div>
            <span class="block-verify-tag">SHA-256 Validated</span>
          </div>

          <div class="telemetry-chips">
            <div class="telemetry-chip">
              <span class="chip-label">Temperature</span>
              <span class="chip-value">${data.temperature !== undefined ? `${data.temperature} °C` : "—"}</span>
            </div>
            <div class="telemetry-chip">
              <span class="chip-label">System Pressure</span>
              <span class="chip-value">${data.pressure !== undefined ? `${data.pressure} PSI` : "—"}</span>
            </div>
            <div class="telemetry-chip">
              <span class="chip-label">Flow Rate</span>
              <span class="chip-value">${data.flowRate !== undefined ? `${data.flowRate} L/min` : "—"}</span>
            </div>
          </div>

          <div class="hashes-grid">
            <div class="hash-row">
              <span class="hash-label">Current Hash:</span>
              <div class="hash-content">
                <span class="hash-str" title="${block.hash}">${block.hash}</span>
                <button class="copy-btn" onclick="copyBlockField('${block.hash}', event)">Copy</button>
              </div>
            </div>
            <div class="hash-row">
              <span class="hash-label">Previous Link:</span>
              <div class="hash-content">
                <span class="hash-str" title="${block.previousHash}">${block.previousHash || "0 (Genesis Seed)"}</span>
                ${block.previousHash && block.previousHash !== "0" ? `<button class="copy-btn" onclick="copyBlockField('${block.previousHash}', event)">Copy</button>` : ""}
              </div>
            </div>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderTable(blocks, query = "") {
  if (blocks.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align:center; padding:36px; color:var(--slate-500);">
          ${query ? `No blocks matched &ldquo;<strong>${escapeHtml(query)}</strong>&rdquo;.` : "No blocks found."}
          ${query ? `&nbsp;<a href="#" onclick="clearSearch(); return false;" style="color:var(--primary); font-weight:600; text-decoration:underline;">Reset Filter</a>` : ""}
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = blocks
    .map((block) => {
      const isGenesis = block.index === 0;
      const data = block.data || {};
      return `
        <tr>
          <td><strong class="block-height-text">${isGenesis ? "#0 (Genesis)" : `#${block.index}`}</strong></td>
          <td style="white-space:nowrap; font-size:13px; color:var(--slate-400);">${new Date(block.timestamp).toLocaleString()}</td>
          <td>
            <span class="table-chip">Temp: ${data.temperature ?? "—"}°C</span>
            <span class="table-chip">Press: ${data.pressure ?? "—"} PSI</span>
            <span class="table-chip">Flow: ${data.flowRate ?? "—"} L/min</span>
          </td>
          <td>
            <span class="table-hash" title="${block.hash}">${shortHash(block.hash, 8)}</span>
            <button class="copy-btn" style="margin-left:4px;" onclick="copyBlockField('${block.hash}', event)">Copy</button>
          </td>
          <td>
            <span class="table-hash" title="${block.previousHash}">${shortHash(block.previousHash, 8)}</span>
          </td>
        </tr>
      `;
    })
    .join("");
}

function applyFilter() {
  const query = (searchInput.value || "").trim();

  if (clearSearchBtn) {
    clearSearchBtn.style.display = query ? "flex" : "none";
  }

  const filtered = filterBlocks(query);

  renderCards(filtered, query);
  renderTable(filtered, query);

  if (footnoteText) {
    if (!query) {
      footnoteText.textContent = `Displaying all ${allBlocks.length} block(s) in reverse chronological order. All entries cryptographically sealed and backed by Firestore.`;
    } else {
      footnoteText.textContent = `Showing ${filtered.length} matching block(s) for "${query}" (out of ${allBlocks.length} total blocks).`;
    }
  }
}

async function loadBlocks() {
  const response = await fetch(`${BACKEND_URL}/api/blockchain/blocks`, {
    credentials: "include",
  });
  const data = await response.json();

  if (!data.blocks) {
    footnoteText.textContent = "Could not load blockchain records.";
    return;
  }

  // Reverse so newest blocks appear at the top
  allBlocks = [...data.blocks].reverse();

  totalBlocksCount.textContent = `${data.blocks.length}`;
  latestBlockIndex.textContent = data.blocks.length > 0 ? `#${data.blocks[data.blocks.length - 1].index}` : "None";

  applyFilter();
}

function setView(view) {
  activeView = view;
  if (view === "cards") {
    cardsView.style.display = "flex";
    tableView.style.display = "none";
    cardsViewBtn.className = "view-btn active";
    tableViewBtn.className = "view-btn";
  } else {
    cardsView.style.display = "none";
    tableView.style.display = "block";
    cardsViewBtn.className = "view-btn";
    tableViewBtn.className = "view-btn active";
  }
}

cardsViewBtn.addEventListener("click", () => setView("cards"));
tableViewBtn.addEventListener("click", () => setView("table"));

searchInput.addEventListener("input", applyFilter);
searchInput.addEventListener("keyup", applyFilter);
searchInput.addEventListener("search", applyFilter);

if (clearSearchBtn) {
  clearSearchBtn.addEventListener("click", () => {
    searchInput.value = "";
    searchInput.focus();
    applyFilter();
  });
}

async function init() {
  const user = await guardPage();
  if (!user) return;

  await loadBlocks();

  loadingMsg.style.display = "none";
  content.style.display = "block";
}

init();
