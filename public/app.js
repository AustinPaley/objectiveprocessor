const columns = [
  "advertiser",
  "agency",
  "market",
  "station",
  "channel",
  "program",
  "air_date",
  "daypart",
  "spot_length",
  "units",
  "rate",
  "gross_amount",
  "estimate_or_order_id",
  "notes",
  "source_file",
  "validation_status",
];

const requiredFieldGroups = [
  ["station", "channel"],
  ["air_date"],
  ["units"],
  ["rate", "gross_amount"],
  ["advertiser", "estimate_or_order_id"],
];

const state = {
  fileName: loadFileName(),
  rows: loadRows(),
  uploadError: "",
  fileErrors: [],
  rowIssues: [],
  prompts: loadPrompts(),
  objectives: [],
  approvedObjectiveIds: new Set(),
  approvalFlashId: "",
  rejectedObjectiveIds: new Set(),
  columnWidths: {},
  objectiveView: "cards",
  pendingFile: null,
  pendingParsedPayload: null,
  uploadModalOpen: false,
  uploadWizard: {
    mode: "",
    grouping: "",
    cadence: "",
  },
};

let approvalFlashTimer = null;
let activeColumnResize = null;

const AD_SIZE_OPTIONS = ["15", "30", "60", "90", "120"].map((value) => `${value}s`);
const DAYPART_OPTIONS = ["Prime", "Early Morning", "Late Fringe", "Daytime", "Early Fringe"];

const elements = {
  fileInput: document.getElementById("file-input"),
  uploadLabel: document.getElementById("upload-label"),
  resetButton: document.getElementById("reset-button"),
  toggleGridButton: document.getElementById("toggle-grid-button"),
  dataPanelBody: document.getElementById("data-panel-body"),
  uploadRowsPanel: document.getElementById("upload-rows-panel"),
  statFile: document.getElementById("stat-file"),
  statRows: document.getElementById("stat-rows"),
  statReady: document.getElementById("stat-ready"),
  statObjectives: document.getElementById("stat-objectives"),
  feedbackPanel: document.getElementById("feedback-panel"),
  feedbackMessages: document.getElementById("feedback-messages"),
  tableColgroup: document.getElementById("table-colgroup"),
  tableHeadRow: document.getElementById("table-head-row"),
  tableBody: document.getElementById("table-body"),
  modeRecommendation: document.getElementById("mode-recommendation"),
  groupingRecommendation: document.getElementById("grouping-recommendation"),
  cadenceRecommendation: document.getElementById("cadence-recommendation"),
  modeOptions: document.getElementById("mode-options"),
  groupingOptions: document.getElementById("grouping-options"),
  cadenceOptions: document.getElementById("cadence-options"),
  promptGrid: document.getElementById("prompt-grid"),
  objectiveBuilderCopy: document.getElementById("objective-builder-copy"),
  objectiveEmptyState: document.getElementById("objective-empty-state"),
  objectiveSummary: document.getElementById("objective-summary"),
  rejectedObjectives: document.getElementById("rejected-objectives"),
  objectiveList: document.getElementById("objective-list"),
  exportObjectivesButton: document.getElementById("export-objectives-button"),
  plannerSummary: document.getElementById("planner-summary"),
  uploadModal: document.getElementById("upload-modal"),
  modalModeOptions: document.getElementById("modal-mode-options"),
  modalModeRecommendation: document.getElementById("modal-mode-recommendation"),
  modalCadenceOptions: document.getElementById("modal-cadence-options"),
  cancelUploadButton: document.getElementById("cancel-upload-button"),
  confirmUploadButton: document.getElementById("confirm-upload-button"),
};

function loadRows() {
  const stored = localStorage.getItem("ad-order-grid");
  if (!stored) return [];

  try {
    return JSON.parse(stored);
  } catch {
    return [];
  }
}

function loadFileName() {
  return localStorage.getItem("ad-order-file-name") || "No file loaded";
}

function loadPrompts() {
  const stored = localStorage.getItem("objective-prompts");
  if (!stored) return { mode: "", cadence: "" };

  try {
    const parsed = JSON.parse(stored);
    return {
      mode: parsed.mode || "",
      cadence: parsed.cadence || "",
    };
  } catch {
    return { mode: "", cadence: "" };
  }
}

function saveRows() {
  localStorage.setItem("ad-order-grid", JSON.stringify(state.rows));
}

function saveFileName() {
  localStorage.setItem("ad-order-file-name", state.fileName);
}

function savePrompts() {
  localStorage.setItem("objective-prompts", JSON.stringify(state.prompts));
}

function getColumnDisplayName(column) {
  return column.replaceAll("_", " ");
}

function measureColumnWidth(column) {
  const values = [
    getColumnDisplayName(column),
    ...state.rows.map((row) => String(row[column] ?? "")),
  ];
  const longest = values.reduce((current, value) => (value.length > current.length ? value : current), "");
  const width = Math.max(140, Math.min(520, longest.length * 9 + 48));
  return width;
}

function setColumnWidth(column, width) {
  state.columnWidths[column] = Math.max(120, Math.min(640, Math.round(width)));
}

function handleColumnResizeMove(event) {
  if (!activeColumnResize) return;
  const delta = event.clientX - activeColumnResize.startX;
  setColumnWidth(activeColumnResize.column, activeColumnResize.startWidth + delta);
  renderTable();
}

function stopColumnResize() {
  if (!activeColumnResize) return;
  activeColumnResize = null;
  window.removeEventListener("mousemove", handleColumnResizeMove);
  window.removeEventListener("mouseup", stopColumnResize);
}

function startColumnResize(event, column) {
  event.preventDefault();
  event.stopPropagation();
  activeColumnResize = {
    column,
    startX: event.clientX,
    startWidth: state.columnWidths[column] || measureColumnWidth(column),
  };
  window.addEventListener("mousemove", handleColumnResizeMove);
  window.addEventListener("mouseup", stopColumnResize);
}

function validateRow(row) {
  const missing = requiredFieldGroups
    .filter((group) => !group.some((field) => String(row[field] || "").trim()))
    .map((group) => group.join(" or "));

  return {
    missing,
    status: missing.length ? "Needs review" : "Ready",
  };
}

function toNumber(value) {
  const cleaned = String(value ?? "")
    .replace(/[$,%]/g, "")
    .replace(/,/g, "")
    .trim();

  if (!cleaned) return 0;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

function titleCase(value) {
  return String(value || "")
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

function formatCurrency(value) {
  return `$${Number(value || 0).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

function normalizeAdSize(value) {
  const text = String(value || "").trim().replace(/s$/i, "");
  return text ? `${text}s` : "30s";
}

function normalizeDaypart(value) {
  const candidate = DAYPART_OPTIONS.find((option) => option.toLowerCase() === String(value || "").trim().toLowerCase());
  return candidate || "Prime";
}

function parseDateValue(value) {
  const text = String(value || "").trim();
  if (!text) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const date = new Date(`${text}T00:00:00Z`);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (match) {
    const [, month, day, year] = match;
    const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const fallback = new Date(text);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

function getWeekStart(date) {
  const copy = new Date(date);
  const day = copy.getUTCDay();
  const shift = day === 0 ? -6 : 1 - day;
  copy.setUTCDate(copy.getUTCDate() + shift);
  return copy;
}

function formatBucketLabel(date, cadence) {
  if (cadence === "weekly") {
    const weekStart = getWeekStart(date);
    return `Week of ${weekStart.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}`;
  }

  if (cadence === "quarterly") {
    const quarter = Math.floor(date.getUTCMonth() / 3) + 1;
    return `Q${quarter} ${date.getUTCFullYear()}`;
  }

  return date.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

function buildCadenceSchedule(rows, cadence) {
  const buckets = new Map();

  for (const row of rows) {
    const date = parseDateValue(row.air_date);
    const label = date ? formatBucketLabel(date, cadence) : "Undated";
    const current = buckets.get(label) || 0;
    buckets.set(label, current + toNumber(row.gross_amount || row.rate));
  }

  return Array.from(buckets.entries()).map(([label, cost]) => ({ label, cost }));
}

function rebalanceSchedule(schedule, totalCost) {
  if (!schedule.length) {
    return [];
  }

  const currentTotal = schedule.reduce((sum, bucket) => sum + bucket.cost, 0);
  if (!currentTotal) {
    const evenSplit = totalCost / schedule.length;
    return schedule.map((bucket) => ({ ...bucket, cost: evenSplit }));
  }

  return schedule.map((bucket, index) => {
    if (index === schedule.length - 1) {
      const prior = schedule
        .slice(0, -1)
        .reduce((sum, item) => sum + (item.cost / currentTotal) * totalCost, 0);
      return { ...bucket, cost: Math.max(totalCost - prior, 0) };
    }

    return { ...bucket, cost: (bucket.cost / currentTotal) * totalCost };
  });
}

function rebalanceScheduleAroundFixedTotal(schedule, changedIndex, requestedCost, totalCost) {
  if (!schedule.length) {
    return [];
  }

  const safeTotal = Math.max(toNumber(totalCost), 0);
  const boundedRequested = Math.min(Math.max(toNumber(requestedCost), 0), safeTotal);
  const remainingBudget = safeTotal - boundedRequested;

  if (schedule.length === 1) {
    return [{ ...schedule[0], cost: safeTotal }];
  }

  const otherBuckets = schedule.filter((_, index) => index !== changedIndex);
  const currentOtherTotal = otherBuckets.reduce((sum, bucket) => sum + toNumber(bucket.cost), 0);

  return schedule.map((bucket, index) => {
    if (index === changedIndex) {
      return { ...bucket, cost: boundedRequested };
    }

    if (currentOtherTotal === 0) {
      return { ...bucket, cost: remainingBudget / otherBuckets.length };
    }

    return { ...bucket, cost: (toNumber(bucket.cost) / currentOtherTotal) * remainingBudget };
  });
}

function detectSubmedia(row) {
  const haystack = `${row.channel} ${row.program} ${row.notes}`.toLowerCase();

  if (/espn|cnn|msnbc|tnt|usa|discovery|fx|food|bravo|a&e|lifetime|cable/.test(haystack)) {
    return "cable";
  }

  if (/synd|wheel|jeopardy|judge|access hollywood|syndication/.test(haystack)) {
    return "syndication";
  }

  return "broadcast";
}

function collectObjectiveReasons(rows, bucket, mode, adSize, daypart) {
  const stations = [...new Set(rows.map((row) => row.station).filter(Boolean))];
  const channels = [...new Set(rows.map((row) => row.channel).filter(Boolean))];
  const programs = [...new Set(rows.map((row) => row.program).filter(Boolean))];
  const sources = [...new Set(rows.map((row) => row.source_file).filter(Boolean))];
  const dates = rows
    .map((row) => parseDateValue(row.air_date))
    .filter(Boolean)
    .sort((left, right) => left - right);

  const firstDate = dates[0]
    ? dates[0].toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })
    : "unknown start";
  const lastDate = dates[dates.length - 1]
    ? dates[dates.length - 1].toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })
    : "unknown end";

  return [
    `${rows.length} validated order lines matched ${mode === "local" ? "market" : "group"} ${bucket}.`,
    `The recommended ad size defaults to ${adSize} because that is what appeared in these prior orders.`,
    `The recommended daypart defaults to ${daypart} because it was the matched scheduling pattern in the upload.`,
    `Stations/channels found: ${(stations.length ? stations : channels).slice(0, 4).join(", ") || "none detected"}.`,
    `Programs used for this recommendation: ${programs.slice(0, 3).join(", ") || "mixed programming"}.`,
    `Observed run window: ${firstDate} through ${lastDate}.`,
    `Source files contributing to this objective: ${sources.join(", ") || "current upload"}.`,
  ];
}

function updateObjectiveLabel(objective) {
  const base = objective.mode === "local" ? objective.market : objective.submedia;
  objective.label = `${base || "Untitled Group"} / ${objective.adSize} / ${objective.daypart}`;
}

function summarizeRows(rows) {
  const readyRows = rows.filter((row) => row.validation_status === "Ready");
  const markets = [...new Set(readyRows.map((row) => row.market).filter(Boolean))];
  const submediaCounts = readyRows.reduce((accumulator, row) => {
    const submedia = detectSubmedia(row);
    accumulator[submedia] = (accumulator[submedia] || 0) + 1;
    return accumulator;
  }, {});

  const dominantSubmedia = Object.entries(submediaCounts).sort((left, right) => right[1] - left[1])[0]?.[0] || "broadcast";
  const hasMeaningfulMarkets = markets.length > 0;
  const modeRecommendation =
    dominantSubmedia !== "broadcast" || markets.length <= 1
      ? "national"
      : hasMeaningfulMarkets
        ? "local"
        : "national";

  return {
    readyRows,
    markets,
    submediaCounts,
    dominantSubmedia,
    modeRecommendation,
  };
}

function getPendingAnalysis() {
  return state.pendingParsedPayload?.analysis || null;
}

function getModeRecommendationText(analysis) {
  if (!analysis) {
    return "The system will suggest local or national after the file is read.";
  }

  const confidence = `${Math.round((analysis.confidence || 0) * 100)}%`;
  const topReasons = (analysis.reasons || []).slice(0, 3).join(" ");
  const recommendation =
    analysis.recommendedMode === "local"
      ? "The parser thinks this is a local order."
      : "The parser thinks this is a national order.";

  return `${recommendation} Confidence: ${confidence}. ${topReasons}`;
}

function getPromptConfig() {
  const summary = summarizeRows(state.rows);
  const recommendedMode = summary.modeRecommendation;
  const chosenMode = state.prompts.mode || recommendedMode;
  const recommendedGrouping = chosenMode === "local" ? "market" : "submedia";
  const recommendedCadence = chosenMode === "local" ? "weekly" : summary.dominantSubmedia === "broadcast" ? "monthly" : "quarterly";

  return {
    summary,
    recommendedMode,
    chosenMode,
    recommendedGrouping,
    recommendedCadence,
  };
}

function getWizardDefaults(mode) {
  return {
    mode,
    grouping: mode === "local" ? "market" : "submedia",
    cadence: mode === "local" ? "weekly" : "monthly",
    manualSelections: {
      mode: false,
      cadence: false,
    },
  };
}

function recomputeIssues() {
  state.rowIssues = state.rows
    .map((row, index) => {
      const result = validateRow(row);
      return result.missing.length
        ? { rowNumber: index + 1, message: `Missing required fields: ${result.missing.join(", ")}` }
        : null;
    })
    .filter(Boolean);

  state.fileErrors = state.rows.length ? [] : ["No rows are currently loaded."];
}

function buildObjectives() {
  const { summary, chosenMode, recommendedGrouping, recommendedCadence } = getPromptConfig();
  const readyRows = summary.readyRows;
  const grouping = recommendedGrouping;
  const cadence = state.prompts.cadence || recommendedCadence;
  const groups = new Map();

  if (!readyRows.length) {
    state.objectives = [];
    return;
  }

  for (const row of readyRows) {
    const submedia = detectSubmedia(row);
    const bucket =
      chosenMode === "local"
        ? grouping === "market"
          ? row.market || "Unassigned Market"
          : `${row.market || "Unassigned Market"} / ${titleCase(submedia)}`
        : grouping === "submedia"
          ? titleCase(submedia)
          : row.market || "National Catchall";
    const uniqueKey = `${bucket}||${row.spot_length || "30s"}||${row.daypart || "Mixed"}`;

    if (!groups.has(uniqueKey)) {
      groups.set(uniqueKey, { bucket, rows: [] });
    }

    groups.get(uniqueKey).rows.push({ ...row, inferred_submedia: submedia });
  }

  state.objectives = Array.from(groups.values()).map(({ bucket, rows }, index) => {
    const totalCost = rows.reduce((sum, row) => sum + toNumber(row.gross_amount || row.rate), 0);
    const adSize = normalizeAdSize(rows[0]?.spot_length || "30");
    const daypart = normalizeDaypart(rows[0]?.daypart || "Prime");
    const submedia = [...new Set(rows.map((row) => titleCase(row.inferred_submedia)).filter(Boolean))].join(", ");
    const schedule = buildCadenceSchedule(rows, cadence);
    const reasons = collectObjectiveReasons(rows, bucket, chosenMode, adSize, daypart);

    return {
      id: `objective-${index + 1}`,
      mode: chosenMode,
      label: `${bucket} / ${adSize} / ${daypart}`,
      market: chosenMode === "local" ? bucket : rows[0].market || "",
      submedia: chosenMode === "national" ? (grouping === "submedia" ? bucket : submedia) : submedia,
      cost: String(Math.round(totalCost)),
      adSize,
      daypart,
      kpiMetric: "CPM / IMP",
      kpiCadence: cadence,
      rowCount: rows.length,
      sourceRows: rows,
      schedule,
      recommendation:
        chosenMode === "local"
          ? `Recommended from prior local orders in ${bucket}, split so ad size and daypart stay unique.`
          : `Recommended from prior national orders for ${bucket}, split so ad size and daypart stay unique.`,
      reasons,
    };
  }).sort((left, right) => left.label.localeCompare(right.label));

  const validIds = new Set(state.objectives.map((objective) => objective.id));
  state.approvedObjectiveIds = new Set(
    [...state.approvedObjectiveIds].filter((objectiveId) => validIds.has(objectiveId)),
  );
  state.rejectedObjectiveIds = new Set(
    [...state.rejectedObjectiveIds].filter((objectiveId) => validIds.has(objectiveId)),
  );
}

function renderChoiceGroup(container, name, choices, selectedValue, recommendedValue, onSelect) {
  container.innerHTML = "";

  for (const choice of choices) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "choice-chip";
    if (choice.value === selectedValue) {
      button.classList.add("choice-chip-active");
    }
    if (choice.value === recommendedValue) {
      button.classList.add("choice-chip-recommended");
    }

    button.textContent = choice.label;
    button.setAttribute("data-choice-group", name);
    button.addEventListener("click", () => onSelect(choice.value));
    container.appendChild(button);
  }
}

function renderPrompts() {
  const hasUploadContext = Boolean(state.prompts.mode && state.prompts.cadence && state.rows.length);
  elements.promptGrid.classList.toggle("hidden", !hasUploadContext);
  elements.objectiveEmptyState.classList.toggle("hidden", hasUploadContext);
  elements.objectiveBuilderCopy.textContent = hasUploadContext
    ? "Review and edit the recommended objective groups."
    : "Upload a file to generate objective recommendations.";

  if (!hasUploadContext) {
    elements.modeRecommendation.textContent = "";
    elements.groupingRecommendation.textContent = "";
    elements.cadenceRecommendation.textContent = "";
    elements.modeOptions.innerHTML = "";
    elements.groupingOptions.innerHTML = "";
    elements.cadenceOptions.innerHTML = "";
    return;
  }

  const modeValue = state.prompts.mode;
  const groupingValue = modeValue ? (modeValue === "local" ? "market" : "submedia") : "";
  const cadenceValue = state.prompts.cadence;

  elements.modeRecommendation.textContent = modeValue
    ? `Objectives were built as ${titleCase(modeValue)}.`
    : "Choose a file to set local or national planning before processing.";

  elements.groupingRecommendation.textContent = groupingValue
    ? `Objectives were grouped as ${groupingValue === "submedia" ? "Submedia groups" : "Market groups"}.`
    : "Grouping will be selected in the upload modal before processing.";

  elements.cadenceRecommendation.textContent = cadenceValue
    ? `KPIs were managed on a ${titleCase(cadenceValue)} cadence.`
    : "KPI cadence will be selected in the upload modal before processing.";

  elements.modeOptions.innerHTML = "";
  elements.groupingOptions.innerHTML = "";
  elements.cadenceOptions.innerHTML = "";

  const lockedChips = [
    {
      container: elements.modeOptions,
      values: [modeValue ? titleCase(modeValue) : ""],
    },
    {
      container: elements.groupingOptions,
      values: [groupingValue ? (groupingValue === "submedia" ? "Submedia groups" : "Market groups") : ""],
    },
    {
      container: elements.cadenceOptions,
      values: [cadenceValue ? titleCase(cadenceValue) : ""],
    },
  ];

  lockedChips.forEach(({ container, values }) => {
    values.filter(Boolean).forEach((text) => {
      const value = document.createElement("span");
      value.className = "strategy-pill";
      value.textContent = text;
      container.appendChild(value);
    });
  });
}

function renderPlannerSummary() {
  const readyRows = state.rows.filter((row) => row.validation_status === "Ready");
  const panel = elements.plannerSummary.closest(".planner-summary-panel");

  if (!readyRows.length || !state.objectives.length) {
    panel.classList.add("hidden");
    elements.plannerSummary.innerHTML = "";
    return;
  }

  panel.classList.remove("hidden");

  const mode = state.prompts.mode || "local";
  const cadence = state.prompts.cadence || (mode === "local" ? "weekly" : "monthly");
  const markets = [...new Set(readyRows.map((row) => row.market).filter(Boolean))];
  const submedia = [...new Set(readyRows.map((row) => detectSubmedia(row)).filter(Boolean))];
  const dayparts = [...new Set(readyRows.map((row) => row.daypart).filter(Boolean))];
  const adSizes = [...new Set(readyRows.map((row) => normalizeAdSize(row.spot_length)).filter(Boolean))];

  const groupingSummary =
    mode === "local"
      ? `${markets.length} market group${markets.length === 1 ? "" : "s"}`
      : `${submedia.length} submedia group${submedia.length === 1 ? "" : "s"}`;

  let groupingReason = "";

  if (mode === "local") {
    const marketBreakdown = markets.map((market) => {
      const rowsForMarket = readyRows.filter((row) => row.market === market);
      const spend = rowsForMarket.reduce((sum, row) => sum + toNumber(row.gross_amount || row.rate), 0);
      const sizes = [...new Set(rowsForMarket.map((row) => normalizeAdSize(row.spot_length)).filter(Boolean))];
      const parts = [...new Set(rowsForMarket.map((row) => row.daypart).filter(Boolean))];

      return `${market} (${rowsForMarket.length} rows, ${formatCurrency(spend)}, ad sizes ${sizes.join("/") || "none"}, dayparts ${parts.join("/") || "none"})`;
    });

    groupingReason = `Markets selected from the upload: ${marketBreakdown.join("; ")}.`;
  } else {
    const submediaBreakdown = submedia.map((bucket) => {
      const rowsForSubmedia = readyRows.filter((row) => detectSubmedia(row) === bucket);
      const spend = rowsForSubmedia.reduce((sum, row) => sum + toNumber(row.gross_amount || row.rate), 0);
      return `${titleCase(bucket)} (${rowsForSubmedia.length} rows, ${formatCurrency(spend)})`;
    });

    groupingReason = `Submedia detected from the upload: ${submediaBreakdown.join("; ")}.`;
  }

  const bullets = [
    `${readyRows.length} valid rows were found in this upload and turned into ${state.objectives.length} objectives.`,
    `The file was processed as ${mode}, so the overall grouping rule was ${groupingSummary}.`,
    `Objectives were split whenever ad size or daypart changed, which is why repeated ${mode === "local" ? "markets" : "submedia groups"} can appear more than once.`,
    groupingReason,
    `Detected planning signals: ad sizes ${adSizes.join(", ") || "none"}, dayparts ${dayparts.join(", ") || "none"}, and KPI pacing on a ${cadence} cadence.`,
  ];

  elements.plannerSummary.innerHTML = bullets.map((bullet) => `<li>${bullet}</li>`).join("");
}

function renderUploadModal() {
  elements.uploadModal.classList.toggle("hidden", !state.uploadModalOpen);
  if (!state.uploadModalOpen) {
    return;
  }

  const selectedMode = state.uploadWizard.mode;
  const modalAnalysis = getPendingAnalysis();
  const cadenceChoices = selectedMode === "local"
    ? [
        { value: "weekly", label: "Weekly" },
        { value: "monthly", label: "Monthly" },
      ]
    : [
        { value: "monthly", label: "Monthly" },
        { value: "quarterly", label: "Quarterly" },
      ];
  elements.modalModeRecommendation.textContent = getModeRecommendationText(modalAnalysis);

  renderChoiceGroup(
    elements.modalModeOptions,
    "modal-mode",
    [
      { value: "local", label: "Local" },
      { value: "national", label: "National" },
    ],
    state.uploadWizard.mode,
    modalAnalysis?.recommendedMode || state.uploadWizard.mode,
    (value) => {
      state.uploadWizard = {
        ...getWizardDefaults(value),
        manualSelections: {
          ...state.uploadWizard.manualSelections,
          mode: true,
          cadence: false,
        },
      };
      renderUploadModal();
    },
  );

  renderChoiceGroup(
    elements.modalCadenceOptions,
    "modal-cadence",
    cadenceChoices,
    state.uploadWizard.cadence,
    modalAnalysis?.recommendedCadence || state.uploadWizard.cadence,
    (value) => {
      state.uploadWizard.cadence = value;
      state.uploadWizard.manualSelections = {
        ...state.uploadWizard.manualSelections,
        cadence: true,
      };
      renderUploadModal();
    },
  );
}

function openUploadModal() {
  const analysis = getPendingAnalysis();
  const recommendation = analysis?.recommendedMode || "local";
  const defaults = getWizardDefaults(recommendation);
  state.uploadWizard = {
    ...defaults,
    cadence: analysis?.recommendedCadence || defaults.cadence,
  };
  state.uploadModalOpen = true;
  renderUploadModal();
}

function closeUploadModal() {
  state.uploadModalOpen = false;
  state.pendingFile = null;
  state.pendingParsedPayload = null;
  elements.fileInput.value = "";
}

function renderTable() {
  elements.tableColgroup.innerHTML = "";
  elements.tableHeadRow.innerHTML = "";
  elements.tableBody.innerHTML = "";

  for (const column of columns) {
    const width = state.columnWidths[column] || measureColumnWidth(column);
    const col = document.createElement("col");
    col.style.width = `${width}px`;
    elements.tableColgroup.appendChild(col);

    const th = document.createElement("th");
    th.className = "resizable-column";
    th.style.width = `${width}px`;
    th.style.minWidth = `${width}px`;

    const label = document.createElement("span");
    label.className = "column-label";
    label.textContent = getColumnDisplayName(column);
    th.appendChild(label);

    th.addEventListener("dblclick", () => {
      setColumnWidth(column, measureColumnWidth(column));
      renderTable();
    });

    const resizer = document.createElement("span");
    resizer.className = "column-resizer";
    resizer.title = "Drag to resize. Double-click the header to fit content.";
    resizer.addEventListener("mousedown", (event) => startColumnResize(event, column));
    th.appendChild(resizer);
    elements.tableHeadRow.appendChild(th);
  }

  state.rows.forEach((row, rowIndex) => {
    const tr = document.createElement("tr");

    for (const column of columns) {
      const td = document.createElement("td");
      const width = state.columnWidths[column] || measureColumnWidth(column);
      td.style.width = `${width}px`;
      td.style.minWidth = `${width}px`;
      const cellValue = document.createElement("div");
      cellValue.className = "table-cell-value";
      cellValue.textContent = row[column] ?? "";
      if (column === "validation_status" && row[column] !== "Ready") {
        cellValue.classList.add("cell-warning");
      }

      td.appendChild(cellValue);
      tr.appendChild(td);
    }

    elements.tableBody.appendChild(tr);
  });
}

function renderObjectives() {
  elements.objectiveList.innerHTML = "";
  elements.rejectedObjectives.innerHTML = "";

  const activeObjectives = state.objectives.filter((objective) => !state.rejectedObjectiveIds.has(objective.id));
  const rejectedObjectives = state.objectives.filter((objective) => state.rejectedObjectiveIds.has(objective.id));

  if (!state.objectives.length) {
    elements.objectiveSummary.textContent = "";
    elements.rejectedObjectives.classList.add("hidden");
    return;
  }

  elements.objectiveSummary.textContent = `${activeObjectives.length} objective groups currently shown from ${state.rows.filter((row) => row.validation_status === "Ready").length} valid rows.`;

  if (rejectedObjectives.length) {
    const heading = document.createElement("div");
    heading.className = "rejected-objectives-heading";
    heading.textContent = `${rejectedObjectives.length} rejected objective group${rejectedObjectives.length === 1 ? "" : "s"}`;
    elements.rejectedObjectives.appendChild(heading);

    const chipRow = document.createElement("div");
    chipRow.className = "rejected-objective-list";

    rejectedObjectives.forEach((objective) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "restore-chip";
      chip.textContent = `Restore ${objective.label}`;
      chip.addEventListener("click", () => {
        state.rejectedObjectiveIds.delete(objective.id);
        state.approvedObjectiveIds.delete(objective.id);
        renderObjectives();
        renderStats();
        renderExportButton();
      });
      chipRow.appendChild(chip);
    });

    elements.rejectedObjectives.appendChild(chipRow);
    elements.rejectedObjectives.classList.remove("hidden");
  } else {
    elements.rejectedObjectives.classList.add("hidden");
  }

  activeObjectives.forEach((objective) => {
    const card = document.createElement("article");
    card.className = "objective-card";
    const isApproved = state.approvedObjectiveIds.has(objective.id);
    const isApproving = state.approvalFlashId === objective.id;
    if (isApproved) {
      card.classList.add("objective-card-approved");
    }
    if (isApproving) {
      card.classList.add("objective-card-approving");
    }

    const heading = document.createElement("div");
    heading.className = "objective-card-heading";
    const headingInfo = document.createElement("div");
    headingInfo.innerHTML = `
      <span class="objective-badge">${objective.mode === "local" ? "Local objective" : "National objective"}</span>
      <h3>${objective.label}</h3>
      <p>${objective.recommendation}</p>
    `;
    const headingActions = document.createElement("div");
    headingActions.className = "objective-heading-actions";
    const acceptButton = document.createElement("button");
    acceptButton.type = "button";
    acceptButton.className = "accept-objective-button";
    if (isApproved) {
      acceptButton.classList.add("accept-objective-button-approved");
      acceptButton.textContent = "Approved";
      acceptButton.addEventListener("click", () => {
        state.approvedObjectiveIds.delete(objective.id);
        if (state.approvalFlashId === objective.id) {
          state.approvalFlashId = "";
        }
        renderObjectives();
        renderExportButton();
      });
    } else {
      acceptButton.textContent = "Accept";
      acceptButton.addEventListener("click", () => {
        state.approvedObjectiveIds.add(objective.id);
        state.approvalFlashId = objective.id;
        if (approvalFlashTimer) {
          clearTimeout(approvalFlashTimer);
        }
        approvalFlashTimer = setTimeout(() => {
          state.approvalFlashId = "";
          renderObjectives();
        }, 700);
        renderObjectives();
        renderExportButton();
      });
    }
    const rejectButton = document.createElement("button");
    rejectButton.type = "button";
    rejectButton.className = "reject-objective-button";
    rejectButton.textContent = "Reject";
    rejectButton.addEventListener("click", () => {
      state.approvedObjectiveIds.delete(objective.id);
      if (state.approvalFlashId === objective.id) {
        state.approvalFlashId = "";
      }
      state.rejectedObjectiveIds.add(objective.id);
      renderObjectives();
      renderStats();
      renderExportButton();
    });
    headingActions.append(acceptButton, rejectButton);
    heading.append(headingInfo, headingActions);
    card.appendChild(heading);

    const reasons = document.createElement("details");
    reasons.className = "objective-reasons";
    reasons.innerHTML = `
      <summary>Why this objective was suggested</summary>
      <ul>${objective.reasons.map((reason) => `<li>${reason}</li>`).join("")}</ul>
    `;
    card.appendChild(reasons);

    const grid = document.createElement("div");
    grid.className = "objective-fields";

    const fields = objective.mode === "local"
      ? [
          ["Market", "market"],
          ["Cost", "cost"],
          ["Ad Size", "adSize"],
          ["Daypart", "daypart"],
          [`${titleCase(objective.kpiCadence)} KPI`, "kpiMetric"],
        ]
      : [
          ["Submedia", "submedia"],
          ["Cost", "cost"],
          ["Ad Size", "adSize"],
          ["Daypart", "daypart"],
          [`${titleCase(objective.kpiCadence)} KPI`, "kpiMetric"],
        ];

    for (const [label, key] of fields) {
      const field = document.createElement("label");
      field.className = "objective-field";
      const span = document.createElement("span");
      span.textContent = label;
      let control;

      if (key === "adSize") {
        control = document.createElement("select");
        for (const optionValue of AD_SIZE_OPTIONS) {
          const option = document.createElement("option");
          option.value = optionValue;
          option.textContent = optionValue;
          option.selected = objective.adSize === optionValue;
          control.appendChild(option);
        }
        control.addEventListener("change", (event) => {
          objective.adSize = event.target.value;
          updateObjectiveLabel(objective);
          renderObjectives();
        });
      } else if (key === "daypart") {
        control = document.createElement("select");
        for (const optionValue of DAYPART_OPTIONS) {
          const option = document.createElement("option");
          option.value = optionValue;
          option.textContent = optionValue;
          option.selected = objective.daypart === optionValue;
          control.appendChild(option);
        }
        control.addEventListener("change", (event) => {
          objective.daypart = event.target.value;
          updateObjectiveLabel(objective);
          renderObjectives();
        });
      } else {
        control = document.createElement("input");
        control.value = objective[key] ?? "";
        control.addEventListener("input", (event) => {
          objective[key] = event.target.value;
        });
        control.addEventListener("blur", () => {
          if (key === "cost") {
            objective.schedule = rebalanceSchedule(objective.schedule, toNumber(objective.cost));
          }
          if (key === "market" || key === "submedia") {
            updateObjectiveLabel(objective);
          }
          renderObjectives();
        });
      }

      field.append(span, control);
      grid.appendChild(field);
    }

    const cadenceField = document.createElement("label");
    cadenceField.className = "objective-field";
    const cadenceLabel = document.createElement("span");
    cadenceLabel.textContent = "KPI cadence";
    const cadenceSelect = document.createElement("select");
    for (const optionValue of objective.mode === "local" ? ["weekly", "monthly"] : ["monthly", "quarterly"]) {
      const option = document.createElement("option");
      option.value = optionValue;
      option.textContent = titleCase(optionValue);
      option.selected = objective.kpiCadence === optionValue;
      cadenceSelect.appendChild(option);
    }
    cadenceSelect.addEventListener("change", (event) => {
      objective.kpiCadence = event.target.value;
      objective.schedule = buildCadenceSchedule(objective.sourceRows, objective.kpiCadence);
      renderObjectives();
    });
    cadenceField.append(cadenceLabel, cadenceSelect);
    grid.appendChild(cadenceField);

    card.appendChild(grid);

    const scheduleSection = document.createElement("div");
    scheduleSection.className = "schedule-section";
    const scheduleHeading = document.createElement("div");
    scheduleHeading.className = "schedule-heading";
    scheduleHeading.innerHTML = `
      <strong>Cost mapped by ${objective.kpiCadence}</strong>
      <span>${formatCurrency(objective.cost)} total</span>
    `;
    scheduleSection.appendChild(scheduleHeading);

    const scheduleTable = document.createElement("div");
    scheduleTable.className = "schedule-table";
    objective.schedule.forEach((bucket, bucketIndex) => {
      const cell = document.createElement("label");
      cell.className = "schedule-cell schedule-cell-editable";
      const label = document.createElement("span");
      label.textContent = bucket.label;
      const input = document.createElement("input");
      input.value = String(Math.round(bucket.cost));
      input.addEventListener("input", (event) => {
        objective.schedule = rebalanceScheduleAroundFixedTotal(
          objective.schedule,
          bucketIndex,
          event.target.value,
          objective.cost,
        );
      });
      input.addEventListener("blur", () => {
        renderObjectives();
      });
      cell.append(label, input);
      scheduleTable.appendChild(cell);
    });
    scheduleSection.appendChild(scheduleTable);
    card.appendChild(scheduleSection);

    elements.objectiveList.appendChild(card);
  });
}

function renderFeedback() {
  const messages = [];
  const hasUploadRows = state.rows.length > 0;

  if (state.uploadError) {
    messages.push(`<p class="error-text">${state.uploadError}</p>`);
  }

  for (const message of state.fileErrors) {
    messages.push(`<p class="error-text">${message}</p>`);
  }

  for (const issue of state.rowIssues) {
    messages.push(`<p>Row ${issue.rowNumber}: ${issue.message}</p>`);
  }

  elements.feedbackMessages.innerHTML = messages.join("");
  elements.feedbackPanel.classList.toggle("hidden", !hasUploadRows || messages.length === 0);
}

function renderStats() {
  const readyCount = state.rows.filter((row) => row.validation_status === "Ready").length;
  const activeObjectiveCount = state.objectives.filter((row) => !state.rejectedObjectiveIds.has(row.id)).length;
  elements.statFile.textContent = state.fileName;
  elements.statRows.textContent = String(state.rows.length);
  elements.statReady.textContent = String(readyCount);
  elements.statObjectives.textContent = String(activeObjectiveCount);
}

function renderUploadRowsPanel() {
  const hasUploadRows = state.rows.length > 0;
  elements.uploadRowsPanel.classList.toggle("hidden", !hasUploadRows);

  if (!hasUploadRows) {
    elements.dataPanelBody.classList.add("hidden");
    elements.toggleGridButton.setAttribute("aria-expanded", "false");
    elements.toggleGridButton.textContent = "Show processed data";
  }
}

function renderExportButton() {
  const approvedCount = state.objectives.filter((objective) => state.approvedObjectiveIds.has(objective.id)).length;
  elements.exportObjectivesButton.classList.toggle("hidden", approvedCount === 0);
}

function render() {
  renderStats();
  renderFeedback();
  renderUploadRowsPanel();
  renderExportButton();
  renderPlannerSummary();
  renderPrompts();
  renderObjectives();
  renderTable();
  renderUploadModal();
}

async function parseFile(file) {
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch("/api/upload", {
    method: "POST",
    body: formData,
  });

  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error || "Upload failed.");
  }

  return payload;
}

async function sendUploadFeedback(payload, selectedMode) {
  if (!payload?.fileName || !Array.isArray(payload?.rows) || !selectedMode) {
    return;
  }

  await fetch("/api/upload-feedback", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      fileName: payload.fileName,
      rows: payload.rows,
      selectedMode,
    }),
  });
}

function commitParsedPayload(payload) {
  state.fileName = payload.fileName;
  state.rows = payload.rows;
  state.fileErrors = payload.validation.fileErrors;
  state.rowIssues = payload.validation.rowIssues;
  state.prompts = {
    mode: state.uploadWizard.mode,
    cadence: state.uploadWizard.cadence,
  };
  state.approvedObjectiveIds = new Set();
  state.approvalFlashId = "";
  state.rejectedObjectiveIds = new Set();
  saveFileName();
  saveRows();
  savePrompts();
  buildObjectives();
  closeUploadModal();
}

elements.fileInput.addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  state.pendingFile = file;
  state.uploadError = "";
  elements.uploadLabel.textContent = "Reading file...";

  try {
    const payload = await parseFile(file);
    state.pendingParsedPayload = payload;
    openUploadModal();
  } catch (error) {
    state.uploadError = error.message;
    closeUploadModal();
  } finally {
    elements.uploadLabel.textContent = "Upload order file";
    render();
  }
});

elements.resetButton.addEventListener("click", () => {
  state.fileName = "No file loaded";
  state.rows = [];
  state.uploadError = "";
  state.fileErrors = [];
  state.rowIssues = [];
  state.prompts = { mode: "", cadence: "" };
  state.objectives = [];
  state.approvedObjectiveIds = new Set();
  state.approvalFlashId = "";
  state.rejectedObjectiveIds = new Set();
  state.pendingFile = null;
  state.uploadModalOpen = false;
  saveFileName();
  saveRows();
  savePrompts();
  render();
});

elements.cancelUploadButton.addEventListener("click", () => {
  closeUploadModal();
  render();
});

elements.confirmUploadButton.addEventListener("click", async () => {
  if (!state.pendingParsedPayload) return;
  const payload = state.pendingParsedPayload;
  const selectedMode = state.uploadWizard.mode;
  commitParsedPayload(payload);
  try {
    await sendUploadFeedback(payload, selectedMode);
  } catch {
    // Learning feedback should not block the user workflow.
  }
  render();
});

elements.toggleGridButton.addEventListener("click", () => {
  const isHidden = elements.dataPanelBody.classList.contains("hidden");
  elements.dataPanelBody.classList.toggle("hidden", !isHidden);
  elements.toggleGridButton.setAttribute("aria-expanded", String(isHidden));
  elements.toggleGridButton.textContent = isHidden ? "Hide processed data" : "Show processed data";
});

elements.exportObjectivesButton.addEventListener("click", async () => {
  const acceptedObjectives = state.objectives.filter((objective) => state.approvedObjectiveIds.has(objective.id));
  if (!acceptedObjectives.length) return;

  try {
    state.uploadError = "";
    const response = await fetch("/api/export-objectives", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        fileName: state.fileName,
        objectives: acceptedObjectives,
      }),
    });

    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload.error || "Unable to export accepted objectives.");
    }

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const disposition = response.headers.get("Content-Disposition") || "";
    const fileNameMatch = disposition.match(/filename="([^"]+)"/i);
    const downloadName = fileNameMatch?.[1] || "accepted-objectives.xlsx";
    const link = document.createElement("a");
    link.href = url;
    link.download = downloadName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  } catch (error) {
    state.uploadError = error.message || "Unable to export accepted objectives.";
    renderFeedback();
  }
});

recomputeIssues();
buildObjectives();
render();
