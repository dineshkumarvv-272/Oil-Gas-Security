/**
 * scripts/inspectDataset.js
 *
 * Usage:  node scripts/inspectDataset.js data/your_file.csv
 *
 * Lists every column of a CSV with how many values are numeric, plus
 * min / max / mean - so you can pick the right columns for
 * DATASET_CONFIG.columns in config/sensorProfiles.js.
 */

const fs = require("fs");
const path = require("path");
const { parseCsv } = require("../services/datasetReplay");

const file = process.argv[2];
if (!file) {
  console.error("Usage: node scripts/inspectDataset.js <path-to-csv>");
  process.exit(1);
}

const table = parseCsv(fs.readFileSync(path.resolve(file), "utf8"));
const headers = table[0].map((h) => h.trim());
const dataRows = table.slice(1);

console.log(`\nFile: ${file}`);
console.log(`Rows (excluding header): ${dataRows.length}`);
console.log(`Columns: ${headers.length}\n`);

headers.forEach((name, c) => {
  const nums = dataRows.map((r) => Number(String(r[c] ?? "").trim())).filter((n, i) => {
    const raw = String(dataRows[i][c] ?? "").trim();
    return raw !== "" && Number.isFinite(n);
  });

  if (nums.length === 0) {
    console.log(`- ${name}: non-numeric (text/dates/blank)`);
    return;
  }

  const min = Math.min(...nums);
  const max = Math.max(...nums);
  const mean = nums.reduce((a, b) => a + b, 0) / nums.length;
  console.log(
    `- ${name}: ${nums.length}/${dataRows.length} numeric | min ${min} | max ${max} | mean ${mean.toFixed(2)}`
  );
});
console.log("");
