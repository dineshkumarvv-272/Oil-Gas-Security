/**
 * services/datasetReplay.js
 *
 * Loads a sensor dataset CSV so the simulator can replay REAL values.
 * Dependency-free CSV parsing (handles quotes, CRLF, UTF-8 BOM).
 * Rows where any mapped column is missing or non-numeric ("N/A", "faulty",
 * blanks) are skipped and counted, not silently guessed.
 */

const fs = require("fs");

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1); // strip BOM

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') inQuotes = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }

  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function toNumber(value) {
  if (value === undefined || value === null) return NaN;
  const cleaned = String(value).trim();
  if (cleaned === "") return NaN;
  return Number(cleaned); // "N/A", "faulty" -> NaN
}

/**
 * @param {string} filePath absolute path to the CSV
 * @param {{temperature:string,pressure:string,flowRate:string}} columns
 */
function loadDataset(filePath, columns) {
  const text = fs.readFileSync(filePath, "utf8");
  const table = parseCsv(text);
  if (table.length < 2) throw new Error("Dataset has no data rows.");

  const headers = table[0].map((h) => h.trim());
  const idx = {};
  for (const key of Object.keys(columns)) {
    idx[key] = headers.indexOf(columns[key]);
    if (idx[key] === -1) {
      throw new Error(
        `Column "${columns[key]}" not found. Available columns: ${headers.join(", ")}`
      );
    }
  }

  const rows = [];
  let skipped = 0;

  for (let r = 1; r < table.length; r++) {
    const parsed = {
      temperature: toNumber(table[r][idx.temperature]),
      pressure: toNumber(table[r][idx.pressure]),
      flowRate: toNumber(table[r][idx.flowRate]),
    };
    if (Object.values(parsed).every(Number.isFinite)) rows.push(parsed);
    else skipped++;
  }

  return { rows, skipped, headers };
}

function percentile(sortedValues, p) {
  if (sortedValues.length === 0) return NaN;
  const pos = (p / 100) * (sortedValues.length - 1);
  const lower = Math.floor(pos);
  const upper = Math.ceil(pos);
  if (lower === upper) return sortedValues[lower];
  return sortedValues[lower] + (sortedValues[upper] - sortedValues[lower]) * (pos - lower);
}

function percentileBand(rows, key, lowP, highP) {
  const sorted = rows.map((r) => r[key]).sort((a, b) => a - b);
  return {
    min: Math.round(percentile(sorted, lowP) * 100) / 100,
    max: Math.round(percentile(sorted, highP) * 100) / 100,
  };
}

module.exports = { parseCsv, loadDataset, percentileBand };
