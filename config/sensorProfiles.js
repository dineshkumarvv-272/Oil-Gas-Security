/**
 * config/sensorProfiles.js
 *
 * Where the sensor simulator gets its numbers from.
 *
 * TWO WAYS TO USE THIS:
 *
 *  1. SENSOR_MODE=simulated (default)
 *     Drifts values inside the ranges of the profile named by SENSOR_PROFILE.
 *     IMPORTANT: every profile below is an ASSUMPTION made for demonstration.
 *     None of these ranges is copied from a specific dataset or standard.
 *     If you cite them in your report, call them "assumed typical values".
 *
 *  2. SENSOR_MODE=dataset   (recommended for credibility)
 *     Replays rows from a real dataset CSV (see DATASET_CONFIG). The "safe
 *     operating band" is then DERIVED from that data (1st-99th percentile),
 *     so nothing in the project is hand-picked.
 *
 * Set these in .env:
 *   SENSOR_MODE=dataset
 *   SENSOR_PROFILE=demo
 *   SENSOR_DATASET_FILE=data/sensor_dataset.csv   (optional override)
 */

const PROFILES = {
  demo: {
    label: "Demo (original simulator values)",
    note: "Arbitrary values chosen for demonstration. Not taken from any dataset.",
    temperature: { min: 60, max: 90, unit: "°C" },
    pressure: { min: 100, max: 140, unit: "PSI" },
    flowRate: { min: 400, max: 600, unit: "L/min" },
  },
  "crude-oil-pipeline": {
    label: "Crude oil pipeline (assumed)",
    note: "Assumed typical values for a crude pipeline. Verify against a reference before citing.",
    temperature: { min: 25, max: 55, unit: "°C" },
    pressure: { min: 400, max: 900, unit: "PSI" },
    flowRate: { min: 300, max: 900, unit: "m³/h" },
  },
  "gas-transmission": {
    label: "Gas transmission pipeline (assumed)",
    note: "Assumed typical values for a gas transmission line. Verify against a reference before citing.",
    temperature: { min: 10, max: 50, unit: "°C" },
    pressure: { min: 600, max: 1200, unit: "PSI" },
    flowRate: { min: 150, max: 450, unit: "MMscf/d" },
  },
};

/**
 * Column mapping for dataset replay. EDIT THIS to match the CSV you download:
 * run `node scripts/inspectDataset.js <file.csv>` to list its column names
 * and their min/max, then put the right names below.
 */
const DATASET_CONFIG = {
  file: "data/sensor_dataset.csv", // relative to the project root
  columns: {
    temperature: "Temperature",
    pressure: "Pressure",
    flowRate: "Flow Rate",
  },
  // Units of YOUR dataset's columns (check the dataset description).
  units: { temperature: "°C", pressure: "PSI", flowRate: "L/min" },
  // "Safe operating band" = these percentiles of the real data.
  bandLowPercentile: 1,
  bandHighPercentile: 99,
};

module.exports = { PROFILES, DATASET_CONFIG };
