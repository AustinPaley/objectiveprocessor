import { GRID_COLUMNS, HEADER_ALIASES, REQUIRED_FIELD_GROUPS } from "./schema.js";

const NETWORK_NAMES = new Set([
  "abc",
  "nbc",
  "cbs",
  "fox",
  "cw",
  "mytv",
  "ind",
  "telemundo",
  "univision",
  "pbs",
  "ion",
  "espn",
  "cnn",
  "msnbc",
  "tnt",
  "usa",
  "fx",
  "bravo",
  "lifetime",
  "discovery",
  "food",
  "syndication",
  "broadcast",
  "cable",
]);

function normalizeKey(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[#/]/g, " ")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function findCanonicalKey(key) {
  const normalized = normalizeKey(key);

  for (const [canonical, aliases] of Object.entries(HEADER_ALIASES)) {
    if (normalizeKey(canonical) === normalized) {
      return canonical;
    }

    if (aliases.some((alias) => normalizeKey(alias) === normalized)) {
      return canonical;
    }
  }

  return normalized;
}

function toNumber(value) {
  const cleaned = String(value ?? "")
    .replace(/[$,%]/g, "")
    .replace(/,/g, "")
    .trim();

  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

function toDisplayNumber(value) {
  if (value === null || value === undefined || value === "") {
    return "";
  }

  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

function normalizeTextValue(value) {
  return String(value || "").trim();
}

function looksLikeStation(value) {
  const text = normalizeTextValue(value).toUpperCase();
  if (!text) return false;

  return /^(W|K)[A-Z]{2,4}([-.]?(DT|TV))?$/.test(text) || /^[A-Z]{4,5}([-.]?(DT|TV))?$/.test(text);
}

function looksLikeNetwork(value) {
  const text = normalizeTextValue(value).toLowerCase();
  if (!text) return false;

  return NETWORK_NAMES.has(text);
}

function inferStationAndChannel(row) {
  const station = normalizeTextValue(row.station);
  const channel = normalizeTextValue(row.channel);

  if (!station && looksLikeStation(channel)) {
    row.station = channel.toUpperCase();
    row.channel = "";
    return row;
  }

  if (station && looksLikeNetwork(station) && looksLikeStation(channel)) {
    row.station = channel.toUpperCase();
    row.channel = station.toUpperCase();
    return row;
  }

  if (station && !looksLikeStation(station) && looksLikeNetwork(station) && !channel) {
    row.channel = station.toUpperCase();
    row.station = "";
    return row;
  }

  if (station && looksLikeStation(station)) {
    row.station = station.toUpperCase();
  }

  if (channel && looksLikeNetwork(channel)) {
    row.channel = channel.toUpperCase();
  }

  return row;
}

export function buildEmptyRow() {
  return Object.fromEntries(GRID_COLUMNS.map((column) => [column, ""]));
}

export function normalizeRow(rawRow, sourceFile) {
  const row = buildEmptyRow();

  for (const [key, value] of Object.entries(rawRow || {})) {
    const canonicalKey = findCanonicalKey(key);
    if (canonicalKey in row) {
      row[canonicalKey] = String(value ?? "").trim();
    }
  }

  row.source_file = sourceFile;
  inferStationAndChannel(row);

  const units = toNumber(row.units);
  const rate = toNumber(row.rate);
  const grossAmount = toNumber(row.gross_amount);

  if (grossAmount === null && units !== null && rate !== null) {
    row.gross_amount = toDisplayNumber(units * rate);
  }

  if (row.spot_length && /^\d+$/.test(row.spot_length)) {
    row.spot_length = `${row.spot_length}s`;
  }

  return applyValidation(row);
}

export function applyValidation(row) {
  const missingRequirements = REQUIRED_FIELD_GROUPS.filter((group) => {
    return !group.some((field) => String(row[field] || "").trim());
  });

  row.validation_status = missingRequirements.length ? "Needs review" : "Ready";
  return row;
}

export function collectValidationIssues(rows) {
  const fileErrors = [];
  const rowIssues = [];

  if (!rows.length) {
    fileErrors.push("No structured rows could be extracted from the uploaded file.");
  }

  rows.forEach((row, index) => {
    const missing = REQUIRED_FIELD_GROUPS.filter((group) => {
      return !group.some((field) => String(row[field] || "").trim());
    }).map((group) => group.join(" or "));

    if (missing.length) {
      rowIssues.push({
        rowNumber: index + 1,
        message: `Missing required fields: ${missing.join(", ")}`,
      });
    }
  });

  return {
    fileErrors,
    rowIssues,
  };
}
