/**
 * services/sensorSimulator.js
 *
 * Produces Temperature / Pressure / Flow Rate readings for the blockchain
 * pipeline. Two sources (chosen via .env):
 *
 *   SENSOR_MODE=simulated  -> values drift inside a named profile's ranges
 *                             (profiles are ASSUMPTIONS - see sensorProfiles.js)
 *   SENSOR_MODE=dataset    -> rows from a real dataset CSV are replayed in
 *                             order (looping), and the safe operating band
 *                             is derived from that data's percentiles.
 *
 * If dataset mode is requested but the file/columns can't be loaded, it
 * falls back to simulated mode and says so in the console - it never
 * silently invents data while claiming to use a dataset.
 *
 * Public API (unchanged): generateSensorReading(), startSimulator().
 * New: getSensorSourceInfo() - describes the active source and safe ranges.
 */

const path = require("path");
const { PROFILES, DATASET_CONFIG } = require("../config/sensorProfiles");
const { loadDataset, percentileBand } = require("./datasetReplay");

let source = null; // lazily initialised so .env is loaded first
let lastValues = null;

function round2(n) {
  return Math.round(n * 100) / 100;
}

function randomBetween(min, max) {
  return Math.random() * (max - min) + min;
}

function driftValue(current, range) {
  const maxStep = (range.max - range.min) * 0.05; // max 5% of range per tick
  let next = current + randomBetween(-maxStep, maxStep);
  if (next < range.min) next = range.min;
  if (next > range.max) next = range.max;
  return round2(next);
}

function buildSimulatedSource() {
  const requested = process.env.SENSOR_PROFILE || "demo";
  const profile = PROFILES[requested] || PROFILES.demo;
  if (!PROFILES[requested]) {
    console.warn(`[WARN] [SENSORS] Unknown SENSOR_PROFILE "${requested}" - using "demo".`);
  }

  return {
    mode: "simulated",
    label: profile.label,
    note: profile.note,
    ranges: {
      temperature: profile.temperature,
      pressure: profile.pressure,
      flowRate: profile.flowRate,
    },
  };
}

function buildDatasetSource() {
  const file = process.env.SENSOR_DATASET_FILE || DATASET_CONFIG.file;
  const fullPath = path.resolve(__dirname, "..", file);

  const { rows, skipped } = loadDataset(fullPath, DATASET_CONFIG.columns);
  if (rows.length === 0) throw new Error("No usable numeric rows in dataset.");

  const { bandLowPercentile: lo, bandHighPercentile: hi, units } = DATASET_CONFIG;

  console.log(
    `[INFO] [DATASET] ${rows.length} usable row(s) loaded from ${file} (${skipped} skipped as non-numeric).`
  );

  return {
    mode: "dataset",
    label: `Dataset replay (${path.basename(file)})`,
    note: `Safe operating band = ${lo}th-${hi}th percentile of the dataset's own values.`,
    datasetFile: file,
    rowsLoaded: rows.length,
    rowsSkipped: skipped,
    rows,
    cursor: 0,
    ranges: {
      temperature: { ...percentileBand(rows, "temperature", lo, hi), unit: units.temperature },
      pressure: { ...percentileBand(rows, "pressure", lo, hi), unit: units.pressure },
      flowRate: { ...percentileBand(rows, "flowRate", lo, hi), unit: units.flowRate },
    },
  };
}

function initSource() {
  if (source) return source;

  if ((process.env.SENSOR_MODE || "simulated").toLowerCase() === "dataset") {
    try {
      source = buildDatasetSource();
    } catch (err) {
      console.error(`[ERROR] [DATASET] Dataset mode failed: ${err.message}`);
      console.error("        Falling back to SIMULATED mode.");
    }
  }

  if (!source) source = buildSimulatedSource();

  if (source.mode === "simulated") {
    console.log(`[INFO] [SENSORS] Sensor telemetry source: simulated (${source.label})`);
    lastValues = {
      temperature: round2((source.ranges.temperature.min + source.ranges.temperature.max) / 2),
      pressure: round2((source.ranges.pressure.min + source.ranges.pressure.max) / 2),
      flowRate: round2((source.ranges.flowRate.min + source.ranges.flowRate.max) / 2),
    };
  }
  return source;
}

function unitsOf(src) {
  return {
    temperature: src.ranges.temperature.unit,
    pressure: src.ranges.pressure.unit,
    flowRate: src.ranges.flowRate.unit,
  };
}

function generateSensorReading() {
  const src = initSource();

  if (src.mode === "dataset") {
    const rowIndex = src.cursor;
    const row = src.rows[rowIndex];
    src.cursor = (src.cursor + 1) % src.rows.length;

    return {
      temperature: round2(row.temperature),
      pressure: round2(row.pressure),
      flowRate: round2(row.flowRate),
      units: unitsOf(src),
      source: "dataset",
      datasetRow: rowIndex,
      timestamp: new Date().toISOString(),
    };
  }

  lastValues.temperature = driftValue(lastValues.temperature, src.ranges.temperature);
  lastValues.pressure = driftValue(lastValues.pressure, src.ranges.pressure);
  lastValues.flowRate = driftValue(lastValues.flowRate, src.ranges.flowRate);

  return {
    temperature: lastValues.temperature,
    pressure: lastValues.pressure,
    flowRate: lastValues.flowRate,
    units: unitsOf(src),
    source: "simulated",
    timestamp: new Date().toISOString(),
  };
}

/** Describes the active source and the safe ranges derived from it. */
function getSensorSourceInfo() {
  const src = initSource();
  return {
    mode: src.mode,
    label: src.label,
    note: src.note,
    ranges: src.ranges,
    datasetFile: src.datasetFile || null,
    rowsLoaded: src.rowsLoaded || null,
    rowsSkipped: src.rowsSkipped ?? null,
  };
}

function startSimulator(onReading, intervalMs = 5000) {
  initSource();
  console.log(`[INFO] [SENSORS] Sensor telemetry stream started (Sampling rate: ${intervalMs / 1000}s)`);

  const intervalId = setInterval(() => {
    onReading(generateSensorReading());
  }, intervalMs);

  return function stop() {
    clearInterval(intervalId);
    console.log("[INFO] [SENSORS] Sensor telemetry stream stopped.");
  };
}

module.exports = { generateSensorReading, startSimulator, getSensorSourceInfo };
