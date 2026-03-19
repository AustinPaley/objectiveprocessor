import path from "node:path";
import { normalizeRow, collectValidationIssues } from "./normalize.js";
import { parsePdfFile, parseSpreadsheet, parseTextFile } from "./parsers.js";
import { classifyUpload } from "./classifier.js";

export async function parseUploadedFile(file) {
  const extension = path.extname(file.originalname).toLowerCase();

  let extractedRows = [];

  if ([".xlsx", ".xls", ".csv"].includes(extension)) {
    extractedRows = parseSpreadsheet(file.buffer);
  } else if ([".txt"].includes(extension)) {
    extractedRows = parseTextFile(file.buffer);
  } else if (extension === ".pdf") {
    extractedRows = await parsePdfFile(file.buffer);
  } else {
    throw new Error("Unsupported file type. Please upload PDF, Excel, CSV, or TXT.");
  }

  const rows = extractedRows.map((rawRow) => normalizeRow(rawRow, file.originalname));
  const validation = collectValidationIssues(rows);
  const analysis = await classifyUpload(rows, file.originalname);

  return {
    fileName: file.originalname,
    rowCount: rows.length,
    rows,
    validation,
    analysis,
  };
}
