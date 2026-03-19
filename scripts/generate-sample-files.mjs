import fs from "node:fs/promises";
import path from "node:path";
import XLSX from "xlsx";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const rootDir = process.cwd();
const sampleRoot = path.join(rootDir, "sample-files");
const goodDir = path.join(sampleRoot, "good");
const badDir = path.join(sampleRoot, "bad");

function currency(value) {
  return String(value);
}

function buildRows() {
  const advertisers = ["Acme Auto", "Beacon Health", "Crown Telecom", "Harbor Bank"];
  const agencies = ["North Shore Media", "Signal Peak Buying", "Local Lens Agency"];
  const markets = ["New York", "Chicago", "Dallas", "Atlanta", "Phoenix", "Denver"];
  const stations = [
    ["WABC", "ABC"],
    ["WNBC", "NBC"],
    ["WCBS", "CBS"],
    ["WFOX", "FOX"],
    ["KTLA", "CW"],
    ["WPIX", "IND"],
  ];
  const programs = [
    "Local News at 6",
    "Morning Wake Up",
    "Prime Crime",
    "High School Highlights",
    "Weekend Sports Wrap",
    "Community Pulse",
  ];
  const dayparts = ["Early Morning", "Daytime", "Early Fringe", "Prime", "Late News", "Weekend"];
  const notes = [
    "rotation standard",
    "hold for trafficking",
    "okay to split week",
    "client prefers sports adjacency",
    "priority in first break",
    "requires makegood tracking",
  ];

  return Array.from({ length: 36 }, (_, index) => {
    const units = (index % 4) + 1;
    const rate = 225 + (index % 6) * 35;
    const [station, channel] = stations[index % stations.length];
    const market = markets[index % markets.length];
    const advertiser = advertisers[index % advertisers.length];
    const agency = agencies[index % agencies.length];
    const program = programs[index % programs.length];
    const daypart = dayparts[index % dayparts.length];
    const airDate = new Date(Date.UTC(2026, 3, 1 + index));
    const isoDate = airDate.toISOString().slice(0, 10);
    const displayDate = `${String(airDate.getUTCMonth() + 1).padStart(2, "0")}/${String(airDate.getUTCDate()).padStart(2, "0")}/${airDate.getUTCFullYear()}`;
    const gross = units * rate;

    return {
      advertiser,
      agency,
      market,
      station,
      channel,
      program,
      air_date: displayDate,
      air_date_iso: isoDate,
      daypart,
      spot_length: index % 3 === 0 ? "15" : index % 3 === 1 ? "30" : "60",
      units: String(units),
      rate: currency(rate),
      gross_amount: currency(gross),
      estimate_or_order_id: `ORD-2026-${String(index + 1001).padStart(4, "0")}`,
      notes: notes[index % notes.length],
      buyer_confidence: `${92 - (index % 7)}%`,
      routing_queue: `queue-${(index % 5) + 1}`,
      legacy_spend_class: ["LCL-A", "LCL-B", "NAT-C"][index % 3],
      revision_tag: `rev-${(index % 4) + 1}`,
      traffic_owner: ["amanda", "drew", "sam", "olivia"][index % 4],
      spot_bucket: `bucket-${(index % 6) + 1}`,
      exception_hint: index % 5 === 0 ? "watch-rate" : "none",
      random_memo: `memo-${String(index + 1).padStart(2, "0")}`,
      source_batch: `BATCH-${String((index % 3) + 1).padStart(2, "0")}`,
      odd_marker: index % 2 === 0 ? "alpha" : "beta",
    };
  });
}

const sharedRows = buildRows();

function serializeDelimited(rows, columns, delimiter) {
  const header = columns.map((column) => column.label).join(delimiter);
  const body = rows.map((row) => columns.map((column) => String(column.value(row))).join(delimiter));
  return [header, ...body].join("\n");
}

async function ensureFolders() {
  await fs.mkdir(goodDir, { recursive: true });
  await fs.mkdir(badDir, { recursive: true });
}

async function writeCsvFiles() {
  const columnsA = [
    { label: "Advertiser", value: (row) => row.advertiser },
    { label: "Agency", value: (row) => row.agency },
    { label: "Market", value: (row) => row.market },
    { label: "Station", value: (row) => row.station },
    { label: "Channel", value: (row) => row.channel },
    { label: "Program", value: (row) => row.program },
    { label: "Air Date", value: (row) => row.air_date },
    { label: "Daypart", value: (row) => row.daypart },
    { label: "Spot Length", value: (row) => row.spot_length },
    { label: "Units", value: (row) => row.units },
    { label: "Rate", value: (row) => row.rate },
    { label: "Gross Amount", value: (row) => row.gross_amount },
    { label: "Order #", value: (row) => row.estimate_or_order_id },
    { label: "Notes", value: (row) => row.notes },
    { label: "Routing Queue", value: (row) => row.routing_queue },
    { label: "Buyer Confidence", value: (row) => row.buyer_confidence },
    { label: "Legacy Spend Class", value: (row) => row.legacy_spend_class },
    { label: "Ignore This Token", value: (row) => `${row.random_memo}-ignore` },
  ];

  const columnsB = [
    { label: "Estimate ID", value: (row) => row.estimate_or_order_id },
    { label: "Client", value: (row) => row.advertiser },
    { label: "Buyer Agency", value: (row) => row.agency },
    { label: "DMA", value: (row) => row.market },
    { label: "TV Station", value: (row) => ` ${row.station} ` },
    { label: "Network", value: (row) => row.channel },
    { label: "Show", value: (row) => row.program },
    { label: "Flight Date", value: (row) => row.air_date },
    { label: "Time Period", value: (row) => row.daypart.toUpperCase() },
    { label: "Length", value: (row) => row.spot_length },
    { label: "Qty", value: (row) => row.units },
    { label: "Unit Rate", value: (row) => row.rate },
    { label: "Total", value: (row) => row.gross_amount },
    { label: "Comments", value: (row) => row.notes },
    { label: "Traffic Owner", value: (row) => row.traffic_owner },
    { label: "Revision Tag", value: (row) => row.revision_tag },
    { label: "Exception Hint", value: (row) => row.exception_hint },
    { label: "Unused Hash", value: (row) => `HASH-${row.odd_marker}-${row.units}` },
  ];

  await fs.writeFile(
    path.join(goodDir, "northstar-order-export-a.csv"),
    serializeDelimited(sharedRows, columnsA, ","),
    "utf-8",
  );

  await fs.writeFile(
    path.join(goodDir, "signalpeak-order-export-b.csv"),
    serializeDelimited(sharedRows, columnsB, ","),
    "utf-8",
  );
}

async function writeTxtFiles() {
  const columnsA = [
    { label: "Advertiser", value: (row) => row.advertiser },
    { label: "Agency", value: (row) => row.agency },
    { label: "Market", value: (row) => row.market },
    { label: "Station", value: (row) => row.station },
    { label: "Channel", value: (row) => row.channel },
    { label: "Program", value: (row) => row.program },
    { label: "Air Date", value: (row) => row.air_date },
    { label: "Daypart", value: (row) => row.daypart },
    { label: "Spot Length", value: (row) => row.spot_length },
    { label: "Units", value: (row) => row.units },
    { label: "Rate", value: (row) => row.rate },
    { label: "Gross Amount", value: (row) => row.gross_amount },
    { label: "Order #", value: (row) => row.estimate_or_order_id },
    { label: "Notes", value: (row) => row.notes },
    { label: "Source Batch", value: (row) => row.source_batch },
    { label: "Odd Marker", value: (row) => row.odd_marker },
    { label: "Memo Bucket", value: (row) => row.random_memo },
  ];

  const columnsB = [
    { label: "Order ID", value: (row) => row.estimate_or_order_id },
    { label: "Brand", value: (row) => row.advertiser },
    { label: "Agency", value: (row) => row.agency },
    { label: "Market Name", value: (row) => row.market },
    { label: "Call Letters", value: (row) => row.station },
    { label: "Network", value: (row) => row.channel },
    { label: "Program Name", value: (row) => row.program },
    { label: "Run Date", value: (row) => row.air_date },
    { label: "Daypart", value: (row) => row.daypart },
    { label: "Unit Length", value: (row) => row.spot_length },
    { label: "Spots", value: (row) => row.units },
    { label: "Cost Per Spot", value: (row) => row.rate },
    { label: "Gross", value: (row) => row.gross_amount },
    { label: "Remarks", value: (row) => row.notes },
    { label: "Route Queue", value: (row) => row.routing_queue },
    { label: "Legacy Spend Class", value: (row) => row.legacy_spend_class },
    { label: "Ignore Me", value: (row) => `${row.revision_tag}_${row.traffic_owner}` },
  ];

  await fs.writeFile(
    path.join(goodDir, "beacon-order-grid-a.txt"),
    serializeDelimited(sharedRows, columnsA, "|"),
    "utf-8",
  );

  await fs.writeFile(
    path.join(goodDir, "harbor-order-grid-b.txt"),
    serializeDelimited(sharedRows, columnsB, "\t"),
    "utf-8",
  );
}

function toWorksheetRows(rows, columns) {
  return rows.map((row) => {
    const output = {};
    for (const column of columns) {
      output[column.label] = column.value(row);
    }
    return output;
  });
}

async function writeXlsxFiles() {
  const workbookA = XLSX.utils.book_new();
  const workbookB = XLSX.utils.book_new();

  const columnsA = [
    { label: "Advertiser", value: (row) => row.advertiser },
    { label: "Agency", value: (row) => row.agency },
    { label: "Market", value: (row) => row.market },
    { label: "Station", value: (row) => row.station },
    { label: "Channel", value: (row) => row.channel },
    { label: "Program", value: (row) => row.program },
    { label: "Air Date", value: (row) => row.air_date },
    { label: "Daypart", value: (row) => row.daypart },
    { label: "Spot Length", value: (row) => row.spot_length },
    { label: "Units", value: (row) => row.units },
    { label: "Rate", value: (row) => row.rate },
    { label: "Gross Amount", value: (row) => row.gross_amount },
    { label: "Order ID", value: (row) => row.estimate_or_order_id },
    { label: "Notes", value: (row) => row.notes },
    { label: "Buyer Confidence", value: (row) => row.buyer_confidence },
    { label: "Routing Queue", value: (row) => row.routing_queue },
    { label: "Revision Tag", value: (row) => row.revision_tag },
    { label: "Unused Planner Flag", value: (row) => `${row.exception_hint}-${row.random_memo}` },
  ];

  const columnsB = [
    { label: "Estimate #", value: (row) => row.estimate_or_order_id },
    { label: "Client", value: (row) => row.advertiser },
    { label: "Buyer Agency", value: (row) => row.agency },
    { label: "DMA", value: (row) => row.market },
    { label: "Call Letters", value: (row) => row.station },
    { label: "Network", value: (row) => row.channel },
    { label: "Program Name", value: (row) => row.program },
    { label: "Flight Date", value: (row) => row.air_date },
    { label: "Time Period", value: (row) => row.daypart },
    { label: "Unit Length", value: (row) => row.spot_length },
    { label: "Quantity", value: (row) => row.units },
    { label: "Unit Rate", value: (row) => row.rate },
    { label: "Total", value: (row) => row.gross_amount },
    { label: "Comments", value: (row) => row.notes },
    { label: "Traffic Owner", value: (row) => row.traffic_owner },
    { label: "Source Batch", value: (row) => row.source_batch },
    { label: "Legacy Spend Class", value: (row) => row.legacy_spend_class },
    { label: "Ignore Column", value: (row) => `ignore-${row.odd_marker}` },
  ];

  XLSX.utils.book_append_sheet(workbookA, XLSX.utils.json_to_sheet(toWorksheetRows(sharedRows, columnsA)), "Linear Orders");
  XLSX.utils.book_append_sheet(workbookB, XLSX.utils.json_to_sheet(toWorksheetRows(sharedRows, columnsB)), "Order Intake");

  XLSX.writeFile(workbookA, path.join(goodDir, "local-buy-order-a.xlsx"));
  XLSX.writeFile(workbookB, path.join(goodDir, "national-buy-order-b.xlsx"));
}

function buildPdfLine(row, variant) {
  if (variant === "a") {
    return [
      row.advertiser,
      row.agency,
      row.market,
      row.station,
      row.channel,
      row.program,
      row.air_date,
      row.daypart,
      row.spot_length,
      row.units,
      row.rate,
      row.gross_amount,
      row.estimate_or_order_id,
      row.routing_queue,
      row.revision_tag,
      row.notes,
    ].join("|");
  }

  return [
    row.estimate_or_order_id,
    row.advertiser,
    row.agency,
    row.market,
    row.station,
    row.channel,
    row.program,
    row.air_date,
    row.daypart,
    row.spot_length,
    row.units,
    row.rate,
    row.gross_amount,
    row.traffic_owner,
    row.legacy_spend_class,
    row.notes,
  ].join("|");
}

function buildPdfHeader(variant) {
  if (variant === "a") {
    return "Advertiser|Agency|Market|Station|Channel|Program|Air Date|Daypart|Spot Length|Units|Rate|Gross Amount|Order #|Routing Queue|Revision Tag|Notes";
  }

  return "Estimate ID|Client|Buyer Agency|DMA|TV Station|Network|Show|Flight Date|Time Period|Length|Qty|Unit Rate|Total|Traffic Owner|Legacy Spend Class|Comments";
}

function drawLogoArt(page, variant) {
  const x = variant === "a" ? 1020 : 1040;
  const y = 100;
  const primary = variant === "a" ? rgb(0.11, 0.29, 0.48) : rgb(0.55, 0.18, 0.11);
  const accent = variant === "a" ? rgb(0.91, 0.63, 0.18) : rgb(0.18, 0.55, 0.42);

  page.drawRectangle({ x, y, width: 180, height: 180, color: primary, borderRadius: 18 });
  page.drawCircle({ x: x + 90, y: y + 120, size: 38, color: accent });
  page.drawRectangle({ x: x + 42, y: y + 42, width: 96, height: 24, color: accent });
  page.drawRectangle({ x: x + 54, y: y + 12, width: 72, height: 18, color: rgb(0.96, 0.96, 0.96) });
}

async function writePdfFile(fileName, variant) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([1280, 920]);
  const courier = await pdf.embedFont(StandardFonts.Courier);

  page.drawRectangle({
    x: 24,
    y: 24,
    width: 1232,
    height: 872,
    borderColor: rgb(0.84, 0.87, 0.9),
    borderWidth: 1,
  });

  page.drawText(buildPdfHeader(variant), {
    x: 40,
    y: 860,
    size: 8.2,
    font: courier,
    color: rgb(0.12, 0.12, 0.12),
  });

  sharedRows.forEach((row, index) => {
    page.drawText(buildPdfLine(row, variant), {
      x: 40,
      y: 844 - index * 18,
      size: 7.8,
      font: courier,
      color: rgb(0.08, 0.08, 0.08),
      maxWidth: 940,
    });
  });

  drawLogoArt(page, variant);

  const bytes = await pdf.save();
  await fs.writeFile(path.join(goodDir, fileName), bytes);
}

async function writePdfFiles() {
  await writePdfFile("northstar-tv-order-a.pdf", "a");
  await writePdfFile("signalpeak-tv-order-b.pdf", "b");
}

async function writeBadFiles() {
  const groceryRows = Array.from({ length: 18 }, (_, index) => ({
    ingredient: ["Flour", "Milk", "Eggs", "Cocoa", "Butter", "Yeast"][index % 6],
    warehouse_zone: `cold-${(index % 4) + 1}`,
    reorder_qty: `${10 + index}`,
    aisle_status: index % 2 === 0 ? "restock-now" : "check-friday",
    shelf_owner: ["mira", "colin", "ava"][index % 3],
  }));

  const hikingRows = Array.from({ length: 16 }, (_, index) => ({
    trail_name: ["Blue Ridge Loop", "Granite Fork", "Cedar Drop", "Aspen Crest"][index % 4],
    backpack_weight: `${18 + index}lb`,
    snack_pack: ["almonds", "jerky", "fig bar", "trail mix"][index % 4],
    weather_note: index % 2 === 0 ? "bring shell" : "watch wind",
    buddy_call: ["nina", "omar", "lee"][index % 3],
  }));

  const groceryText = serializeDelimited(
    groceryRows,
    [
      { label: "Ingredient", value: (row) => row.ingredient },
      { label: "Warehouse Zone", value: (row) => row.warehouse_zone },
      { label: "Reorder Qty", value: (row) => row.reorder_qty },
      { label: "Aisle Status", value: (row) => row.aisle_status },
      { label: "Shelf Owner", value: (row) => row.shelf_owner },
    ],
    ",",
  );

  const hikingText = serializeDelimited(
    hikingRows,
    [
      { label: "Trail Name", value: (row) => row.trail_name },
      { label: "Backpack Weight", value: (row) => row.backpack_weight },
      { label: "Snack Pack", value: (row) => row.snack_pack },
      { label: "Weather Note", value: (row) => row.weather_note },
      { label: "Buddy Call", value: (row) => row.buddy_call },
    ],
    "|",
  );

  await fs.writeFile(path.join(badDir, "bakery-restock-manifest.csv"), groceryText, "utf-8");
  await fs.writeFile(path.join(badDir, "weekend-hiking-checklist.txt"), hikingText, "utf-8");
}

async function main() {
  await ensureFolders();
  await writeCsvFiles();
  await writeTxtFiles();
  await writeXlsxFiles();
  await writePdfFiles();
  await writeBadFiles();

  console.log(`Sample files written to ${sampleRoot}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
