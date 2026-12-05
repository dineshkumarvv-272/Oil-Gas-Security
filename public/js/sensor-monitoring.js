// public/js/sensor-monitoring.js

const loadingMsg = document.getElementById("loadingMsg");
const content = document.getElementById("content");
const userEmail = document.getElementById("userEmail");
const roleBadge = document.getElementById("roleBadge");
const logoutBtn = document.getElementById("logoutBtn");
const startBtn = document.getElementById("startBtn");
const stopBtn = document.getElementById("stopBtn");
const feedStatusText = document.getElementById("feedStatusText");
const feedPulse = document.getElementById("feedPulse");
const profileNoteText = document.getElementById("profileNoteText");
const lastUpdated = document.getElementById("lastUpdated");
const blockBadge = document.getElementById("blockBadge");

// DOM elements for sensors
const tempValue = document.getElementById("tempValue");
const tempState = document.getElementById("tempState");
const tempGauge = document.getElementById("tempGauge");
const tempTrend = document.getElementById("tempTrend");
const tempPercent = document.getElementById("tempPercent");
const tempMin = document.getElementById("tempMin");
const tempMax = document.getElementById("tempMax");
const tempRangeText = document.getElementById("tempRangeText");

const pressureValue = document.getElementById("pressureValue");
const pressureState = document.getElementById("pressureState");
const pressureGauge = document.getElementById("pressureGauge");
const pressureTrend = document.getElementById("pressureTrend");
const pressurePercent = document.getElementById("pressurePercent");
const pressureMin = document.getElementById("pressureMin");
const pressureMax = document.getElementById("pressureMax");
const pressureRangeText = document.getElementById("pressureRangeText");

const flowValue = document.getElementById("flowValue");
const flowState = document.getElementById("flowState");
const flowGauge = document.getElementById("flowGauge");
const flowTrend = document.getElementById("flowTrend");
const flowPercent = document.getElementById("flowPercent");
const flowMin = document.getElementById("flowMin");
const flowMax = document.getElementById("flowMax");
const flowRangeText = document.getElementById("flowRangeText");

let previousReadings = null;
let profileRanges = {
  temperature: { min: 60, max: 90, unit: "°C" },
  pressure: { min: 100, max: 140, unit: "PSI" },
  flowRate: { min: 400, max: 600, unit: "L/min" },
};

async function apiFetch(path, options = {}) {
  const response = await fetch(`${BACKEND_URL}${path}`, {
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  if (response.status === 401) {
    window.location.href = "login.html";
    return null;
  }
  return response.json();
}

async function loadProfileInfo() {
  try {
    const info = await apiFetch("/api/sensors/profile");
    if (info && info.ranges) {
      profileRanges = info.ranges;
      if (profileNoteText && info.label) {
        profileNoteText.textContent = `Profile: ${info.label} — 5-second sampling interval`;
      }
    }
  } catch {
    // Fall back to default demo ranges
  }

  // Update label min/max indicators
  const t = profileRanges.temperature;
  const p = profileRanges.pressure;
  const f = profileRanges.flowRate;

  if (tempMin) tempMin.textContent = `${t.min}${t.unit}`;
  if (tempMax) tempMax.textContent = `${t.max}${t.unit}`;
  if (tempRangeText) tempRangeText.textContent = `${t.min} – ${t.max} ${t.unit}`;

  if (pressureMin) pressureMin.textContent = `${p.min} ${p.unit}`;
  if (pressureMax) pressureMax.textContent = `${p.max} ${p.unit}`;
  if (pressureRangeText) pressureRangeText.textContent = `${p.min} – ${p.max} ${p.unit}`;

  if (flowMin) flowMin.textContent = `${f.min} ${f.unit}`;
  if (flowMax) flowMax.textContent = `${f.max} ${f.unit}`;
  if (flowRangeText) flowRangeText.textContent = `${f.min} – ${f.max} ${f.unit}`;
}

function computeState(val, min, max) {
  if (val === null || val === undefined) return { label: "Offline", cls: "" };
  if (val < min * 0.9 || val > max * 1.1) return { label: "Critical", cls: "critical" };
  if (val < min || val > max) return { label: "Warning", cls: "warning" };
  return { label: "Optimal", cls: "optimal" };
}

function computeTrend(current, prev, unit) {
  if (prev === null || prev === undefined || current === null) {
    return { text: "• Stable", color: "var(--ink-soft)" };
  }
  const diff = Math.round((current - prev) * 100) / 100;
  if (Math.abs(diff) < 0.05) {
    return { text: "→ Steady", color: "var(--ink-soft)" };
  }
  if (diff > 0) {
    return { text: `↑ +${diff} ${unit}`, color: "#D97706" };
  }
  return { text: `↓ ${diff} ${unit}`, color: "#2563EB" };
}

function updateSensorDisplay(value, prevValue, range, elVal, elState, elGauge, elTrend, elPct) {
  if (value === null || value === undefined) {
    elVal.innerHTML = `—<span class="sensor-unit">${range.unit}</span>`;
    elState.textContent = "Offline";
    elState.className = "sensor-state";
    elGauge.style.width = "0%";
    elTrend.innerHTML = "<span>•</span> No signal";
    elPct.textContent = "--%";
    return;
  }

  // Display value
  elVal.innerHTML = `${value}<span class="sensor-unit">${range.unit}</span>`;

  // State
  const state = computeState(value, range.min, range.max);
  elState.textContent = state.label;
  elState.className = `sensor-state ${state.cls}`;

  // Trend
  const trend = computeTrend(value, prevValue, range.unit);
  elTrend.innerHTML = `<span style="color:${trend.color}">${trend.text}</span>`;

  // Gauge percent
  const span = range.max - range.min;
  const pct = span > 0 ? Math.min(100, Math.max(0, Math.round(((value - range.min) / span) * 100))) : 50;
  elGauge.style.width = `${pct}%`;
  elPct.textContent = `${pct}% band capacity`;
}

function updateModbusRegisters(reading, running) {
  const rawTemp = document.getElementById("modbusRawTemp");
  const scaledTemp = document.getElementById("modbusScaledTemp");
  const tempStatus = document.getElementById("modbusTempStatus");

  const rawPress = document.getElementById("modbusRawPress");
  const scaledPress = document.getElementById("modbusScaledPress");
  const pressStatus = document.getElementById("modbusPressStatus");

  const rawFlow = document.getElementById("modbusRawFlow");
  const scaledFlow = document.getElementById("modbusScaledFlow");
  const flowStatus = document.getElementById("modbusFlowStatus");

  const pumpRaw = document.getElementById("modbusPumpRaw");
  const pumpScaled = document.getElementById("modbusPumpScaled");
  const pumpStatus = document.getElementById("modbusPumpStatus");

  if (reading) {
    const tInt = Math.round(reading.temperature * 10);
    const pInt = Math.round(reading.pressure * 10);
    const fInt = Math.round(reading.flowRate);

    if (rawTemp) rawTemp.textContent = `0x${tInt.toString(16).toUpperCase().padStart(4, "0")} (${tInt})`;
    if (scaledTemp) scaledTemp.textContent = `${reading.temperature} °C`;
    if (tempStatus) {
      const isWarn = reading.temperature < profileRanges.temperature.min || reading.temperature > profileRanges.temperature.max;
      tempStatus.textContent = isWarn ? "WARNING" : "NOMINAL";
      tempStatus.className = `status-pill ${isWarn ? "invalid" : "valid"}`;
    }

    if (rawPress) rawPress.textContent = `0x${pInt.toString(16).toUpperCase().padStart(4, "0")} (${pInt})`;
    if (scaledPress) scaledPress.textContent = `${reading.pressure} PSI`;
    if (pressStatus) {
      const isWarn = reading.pressure < profileRanges.pressure.min || reading.pressure > profileRanges.pressure.max;
      pressStatus.textContent = isWarn ? "WARNING" : "NOMINAL";
      pressStatus.className = `status-pill ${isWarn ? "invalid" : "valid"}`;
    }

    if (rawFlow) rawFlow.textContent = `0x${fInt.toString(16).toUpperCase().padStart(4, "0")} (${fInt})`;
    if (scaledFlow) scaledFlow.textContent = `${reading.flowRate} L/min`;
    if (flowStatus) {
      const isWarn = reading.flowRate < profileRanges.flowRate.min || reading.flowRate > profileRanges.flowRate.max;
      flowStatus.textContent = isWarn ? "WARNING" : "NOMINAL";
      flowStatus.className = `status-pill ${isWarn ? "invalid" : "valid"}`;
    }
  }

  if (pumpRaw && pumpScaled && pumpStatus) {
    pumpRaw.textContent = running ? "0x01 (1)" : "0x00 (0)";
    pumpScaled.textContent = running ? "RUNNING" : "STOPPED";
    pumpStatus.textContent = running ? "ONLINE" : "STANDBY";
    pumpStatus.className = `status-pill ${running ? "valid" : "stopped"}`;
  }
}

async function refreshReadings() {
  const data = await apiFetch("/api/sensors/latest");
  if (!data) return;

  const tRange = profileRanges.temperature;
  const pRange = profileRanges.pressure;
  const fRange = profileRanges.flowRate;

  if (data.reading) {
    const prev = previousReadings;
    updateSensorDisplay(data.reading.temperature, prev?.temperature, tRange, tempValue, tempState, tempGauge, tempTrend, tempPercent);
    updateSensorDisplay(data.reading.pressure, prev?.pressure, pRange, pressureValue, pressureState, pressureGauge, pressureTrend, pressurePercent);
    updateSensorDisplay(data.reading.flowRate, prev?.flowRate, fRange, flowValue, flowState, flowGauge, flowTrend, flowPercent);

    blockBadge.textContent = data.blockIndex !== null ? `#${data.blockIndex}` : "#—";
    lastUpdated.textContent = `Last reading recorded at ${new Date(data.reading.timestamp).toLocaleTimeString()}`;
    previousReadings = { ...data.reading };
    updateModbusRegisters(data.reading, data.running);
  } else {
    updateSensorDisplay(null, null, tRange, tempValue, tempState, tempGauge, tempTrend, tempPercent);
    updateSensorDisplay(null, null, pRange, pressureValue, pressureState, pressureGauge, pressureTrend, pressurePercent);
    updateSensorDisplay(null, null, fRange, flowValue, flowState, flowGauge, flowTrend, flowPercent);
    blockBadge.textContent = "#—";
    lastUpdated.textContent = "No sensor readings received yet. Click Start Monitoring to activate.";
    updateModbusRegisters(null, data.running);
  }

  if (data.running) {
    feedStatusText.textContent = "Live Sensor Feed Running";
    feedPulse.className = "pulse-dot active";
    startBtn.disabled = true;
    stopBtn.disabled = false;
  } else {
    feedStatusText.textContent = "Sensor Feed Paused";
    feedPulse.className = "pulse-dot";
    startBtn.disabled = false;
    stopBtn.disabled = true;
  }
}

async function init() {
  const user = await guardPage();
  if (!user) return;

  if (userEmail) userEmail.textContent = user.email;
  if (roleBadge) roleBadge.textContent = user.role.replace("_", " ");

  await loadProfileInfo();
  await refreshReadings();

  if (loadingMsg) loadingMsg.style.display = "none";
  if (content) content.style.display = "block";

  setInterval(refreshReadings, 5000);
}

if (startBtn) {
  startBtn.addEventListener("click", async () => {
    startBtn.disabled = true;
    await apiFetch("/api/sensors/start", { method: "POST" });
    await refreshReadings();
  });
}

if (stopBtn) {
  stopBtn.addEventListener("click", async () => {
    stopBtn.disabled = true;
    await apiFetch("/api/sensors/stop", { method: "POST" });
    await refreshReadings();
  });
}

if (logoutBtn) {
  logoutBtn.addEventListener("click", async () => {
    await apiFetch("/api/auth/logout", { method: "POST" });
    window.location.href = "login.html";
  });
}

init();
