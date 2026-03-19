import XLSX from "xlsx";
import { PDFParse } from "pdf-parse";

function sanitizeCell(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function parseDelimitedText(text) {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return [];
  }

  const delimiters = [",", "\t", "|"];
  const delimiter = delimiters.find((candidate) => {
    return lines[0].includes(candidate) && lines[1].includes(candidate);
  });

  if (!delimiter) {
    return [];
  }

  const headers = lines[0].split(delimiter).map(sanitizeCell);

  return lines
    .slice(1)
    .filter((line) => line.includes(delimiter))
    .map((line) => {
    const values = line.split(delimiter).map(sanitizeCell);
    return Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""]));
  });
}

function parseKeyValueBlocks(text) {
  const blocks = text
    .split(/\r?\n\s*\r?\n/)
    .map((block) => block.trim())
    .filter(Boolean);

  const rows = [];

  for (const block of blocks) {
    const row = {};
    const matches = block.matchAll(/^([^:\n]+):\s*(.+)$/gm);

    for (const match of matches) {
      row[match[1].trim()] = match[2].trim();
    }

    if (Object.keys(row).length) {
      rows.push(row);
    }
  }

  return rows;
}

function parseFixedWidthTable(text) {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+$/g, ""))
    .filter(Boolean);

  const tableLines = lines.filter((line) => /\s{2,}/.test(line));
  if (tableLines.length < 2) {
    return [];
  }

  const headers = tableLines[0]
    .split(/\s{2,}/)
    .map(sanitizeCell)
    .filter(Boolean);

  if (headers.length < 3) {
    return [];
  }

  return tableLines.slice(1).map((line) => {
    const values = line.split(/\s{2,}/).map(sanitizeCell);
    return Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""]));
  });
}

export function parseSpreadsheet(buffer) {
  const workbook = XLSX.read(buffer, { type: "buffer" });
  const rows = [];

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const jsonRows = XLSX.utils.sheet_to_json(sheet, {
      defval: "",
      raw: false,
    });

    rows.push(...jsonRows);
  }

  return rows;
}

export function parseTextFile(buffer) {
  const text = buffer.toString("utf-8");
  return parseDelimitedText(text).length
    ? parseDelimitedText(text)
    : parseKeyValueBlocks(text).length
      ? parseKeyValueBlocks(text)
      : parseFixedWidthTable(text);
}

export async function parsePdfFile(buffer) {
  const parser = new PDFParse({ data: buffer });
  const parsed = await parser.getText();
  const text = parsed.text || "";
  await parser.destroy();

  return parseDelimitedText(text).length
    ? parseDelimitedText(text)
    : parseFixedWidthTable(text).length
      ? parseFixedWidthTable(text)
      : parseKeyValueBlocks(text);
}
