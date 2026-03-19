import express from "express";
import cors from "cors";
import multer from "multer";
import path from "node:path";
import { fileURLToPath } from "node:url";
import XLSX from "xlsx";
import { parseUploadedFile } from "./lib/file-parser.js";
import { learnFromUploadFeedback } from "./lib/classifier.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
const publicDir = path.join(rootDir, "public");

const app = express();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024,
  },
});

app.use(cors());
app.use(express.json());

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.post("/api/upload", upload.single("file"), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "No file uploaded." });
    }

    const payload = await parseUploadedFile(req.file);
    return res.json(payload);
  } catch (error) {
    return res.status(400).json({
      error: error.message || "Unable to parse the uploaded file.",
    });
  }
});

app.post("/api/upload-feedback", async (req, res) => {
  try {
    const { fileName, rows, selectedMode } = req.body || {};

    if (!fileName || !Array.isArray(rows) || !selectedMode) {
      return res.status(400).json({ error: "Missing feedback payload." });
    }

    await learnFromUploadFeedback({ fileName, rows, selectedMode });
    return res.json({ ok: true });
  } catch (error) {
    return res.status(400).json({
      error: error.message || "Unable to save upload feedback.",
    });
  }
});

app.post("/api/export-objectives", async (req, res) => {
  try {
    const { fileName, objectives } = req.body || {};

    if (!Array.isArray(objectives) || !objectives.length) {
      return res.status(400).json({ error: "No accepted objectives provided." });
    }

    const rows = objectives.map((objective, index) => ({
      objective_number: index + 1,
      objective_label: objective.label || "",
      objective_type: objective.mode || "",
      grouping_value: objective.mode === "local" ? objective.market || "" : objective.submedia || "",
      market: objective.market || "",
      submedia: objective.submedia || "",
      cost: objective.cost || "",
      ad_size: objective.adSize || "",
      daypart: objective.daypart || "",
      kpi_metric: objective.kpiMetric || "",
      kpi_cadence: objective.kpiCadence || "",
      recommendation: objective.recommendation || "",
      schedule_map: Array.isArray(objective.schedule)
        ? objective.schedule.map((bucket) => `${bucket.label}: ${bucket.cost}`).join(" | ")
        : "",
      source_rows_count: objective.rowCount || 0,
      stations: Array.isArray(objective.sourceRows)
        ? [...new Set(objective.sourceRows.map((row) => row.station).filter(Boolean))].join(", ")
        : "",
      channels: Array.isArray(objective.sourceRows)
        ? [...new Set(objective.sourceRows.map((row) => row.channel).filter(Boolean))].join(", ")
        : "",
      programs: Array.isArray(objective.sourceRows)
        ? [...new Set(objective.sourceRows.map((row) => row.program).filter(Boolean))].join(", ")
        : "",
      advertiser: Array.isArray(objective.sourceRows)
        ? [...new Set(objective.sourceRows.map((row) => row.advertiser).filter(Boolean))].join(", ")
        : "",
      agency: Array.isArray(objective.sourceRows)
        ? [...new Set(objective.sourceRows.map((row) => row.agency).filter(Boolean))].join(", ")
        : "",
      order_ids: Array.isArray(objective.sourceRows)
        ? [...new Set(objective.sourceRows.map((row) => row.estimate_or_order_id).filter(Boolean))].join(", ")
        : "",
      source_files: Array.isArray(objective.sourceRows)
        ? [...new Set(objective.sourceRows.map((row) => row.source_file).filter(Boolean))].join(", ")
        : "",
    }));

    const workbook = XLSX.utils.book_new();
    const worksheet = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(workbook, worksheet, "Accepted Objectives");
    const buffer = XLSX.write(workbook, { bookType: "xlsx", type: "buffer" });
    const safeFileName = String(fileName || "accepted-objectives")
      .replace(/\.[^.]+$/, "")
      .replace(/[^a-z0-9-_]+/gi, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      || "accepted-objectives";

    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${safeFileName}-accepted-objectives.xlsx"`,
    );
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    return res.send(buffer);
  } catch (error) {
    return res.status(400).json({
      error: error.message || "Unable to export accepted objectives.",
    });
  }
});

app.use(express.static(publicDir));

app.get(/.*/, (_req, res) => {
  res.sendFile(path.join(publicDir, "index.html"));
});

const port = Number(process.env.PORT || 3001);
app.listen(port, () => {
  console.log(`Server running on http://localhost:${port}`);
});
