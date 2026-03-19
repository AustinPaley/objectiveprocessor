import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const memoryDir = path.resolve(__dirname, "..", "data");
const memoryFile = path.join(memoryDir, "upload-learning.json");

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
  "hgtv",
  "history",
  "tlc",
  "tbs",
  "tru",
  "fxx",
  "fox news",
  "newsmax",
  "hallmark",
]);

const CABLE_HINTS = /(espn|cnn|msnbc|tnt|usa|discovery|fx|fxx|food|bravo|a&e|lifetime|hgtv|history|tlc|hallmark|cable)/;
const SYNDICATION_HINTS = /(synd|wheel|jeopardy|judge|access hollywood|inside edition|entertainment tonight|syndication)/;
const NATIONAL_FILENAME_HINTS = /(national|network|cable|broadcast|synd|syndication|upfront|scatter)/;
const LOCAL_FILENAME_HINTS = /(local|dma|market|station|spot tv)/;
const STATION_PATTERN = /^(W|K)[A-Z]{2,4}([-.]?(DT|TV))?$|^[A-Z]{4,5}([-.]?(DT|TV))?$/;

function normalizeToken(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function tokenize(value) {
  return normalizeToken(value)
    .split(/\s+/)
    .filter((token) => token.length >= 3);
}

function detectSubmedia(row) {
  const haystack = `${row.channel} ${row.program} ${row.notes}`.toLowerCase();

  if (CABLE_HINTS.test(haystack)) {
    return "cable";
  }

  if (SYNDICATION_HINTS.test(haystack)) {
    return "syndication";
  }

  return "broadcast";
}

function looksLikeStation(value) {
  const text = String(value || "").trim().toUpperCase();
  if (!text) return false;
  if (NETWORK_NAMES.has(text.toLowerCase())) return false;
  return STATION_PATTERN.test(text);
}

function getDistinct(rows, key) {
  return [...new Set(rows.map((row) => String(row[key] || "").trim()).filter(Boolean))];
}

function buildFeatureSummary(rows, fileName) {
  const readyRows = rows.filter((row) => row.validation_status === "Ready");
  const markets = getDistinct(readyRows, "market");
  const stations = getDistinct(readyRows, "station");
  const channels = getDistinct(readyRows, "channel");
  const submediaCounts = readyRows.reduce((accumulator, row) => {
    const submedia = detectSubmedia(row);
    accumulator[submedia] = (accumulator[submedia] || 0) + 1;
    return accumulator;
  }, {});

  const rowsWithStation = readyRows.filter((row) => row.station).length;
  const rowsWithChannelOnly = readyRows.filter((row) => !row.station && row.channel).length;
  const rowsWithRecognizedStations = readyRows.filter((row) => looksLikeStation(row.station)).length;
  const rowsWithMarkets = readyRows.filter((row) => row.market).length;
  const rowsWithRepeatedMarketStationPattern = readyRows.filter((row) => row.market && looksLikeStation(row.station)).length;
  const filenameTokens = tokenize(fileName);
  const marketTokens = markets.flatMap((market) => tokenize(market));
  const channelTokens = channels.flatMap((channel) => tokenize(channel)).filter((token) => NETWORK_NAMES.has(token));
  const stationTokens = stations.flatMap((station) => tokenize(station));
  const submediaTokens = Object.keys(submediaCounts).flatMap((value) => tokenize(value));
  const signatureTokens = [...new Set([...filenameTokens, ...marketTokens, ...channelTokens, ...stationTokens, ...submediaTokens])];

  return {
    readyRowCount: readyRows.length,
    markets,
    stations,
    channels,
    submediaCounts,
    rowsWithStation,
    rowsWithChannelOnly,
    rowsWithRecognizedStations,
    rowsWithMarkets,
    rowsWithRepeatedMarketStationPattern,
    signatureTokens,
    fileName: String(fileName || "").toLowerCase(),
  };
}

async function readMemory() {
  try {
    const content = await fs.readFile(memoryFile, "utf-8");
    return JSON.parse(content);
  } catch {
    return { tokenVotes: {} };
  }
}

async function writeMemory(memory) {
  await fs.mkdir(memoryDir, { recursive: true });
  await fs.writeFile(memoryFile, JSON.stringify(memory, null, 2), "utf-8");
}

function scoreLearnedVotes(tokens, memory) {
  let local = 0;
  let national = 0;

  for (const token of tokens) {
    const votes = memory.tokenVotes[token];
    if (!votes) continue;
    local += votes.local || 0;
    national += votes.national || 0;
  }

  return { local, national };
}

export async function classifyUpload(rows, fileName) {
  const features = buildFeatureSummary(rows, fileName);
  const memory = await readMemory();
  const learnedVotes = scoreLearnedVotes(features.signatureTokens, memory);

  let localScore = 0;
  let nationalScore = 0;
  const reasons = [];

  if (features.markets.length >= 2) {
    localScore += 4;
    reasons.push(`The file includes ${features.markets.length} distinct markets, which is common in local station buying.`);
  }

  if (features.rowsWithMarkets >= Math.max(2, Math.ceil(features.readyRowCount * 0.5))) {
    localScore += 2;
    reasons.push(`Most parsed rows carry market detail (${features.rowsWithMarkets} of ${features.readyRowCount}).`);
  }

  if (features.rowsWithStation > 0) {
    localScore += 4;
    reasons.push(`${features.rowsWithStation} parsed rows include station-level values.`);
  }

  if (features.rowsWithRecognizedStations >= 2) {
    localScore += 3;
    reasons.push(`Station call letters were detected across ${features.rowsWithRecognizedStations} row(s).`);
  }

  if (features.rowsWithRepeatedMarketStationPattern >= 2) {
    localScore += 3;
    reasons.push("The file repeatedly pairs markets with station call letters, which strongly suggests a local order.");
  }

  if (features.rowsWithChannelOnly > 0) {
    nationalScore += 3;
    reasons.push(`${features.rowsWithChannelOnly} rows look network- or channel-level rather than station-level.`);
  }

  const cableRows = features.submediaCounts.cable || 0;
  const syndicationRows = features.submediaCounts.syndication || 0;
  if (cableRows > 0 || syndicationRows > 0) {
    nationalScore += 4;
    reasons.push(`The file includes ${cableRows} cable row(s) and ${syndicationRows} syndication row(s), which is common in national buying.`);
  }

  if (features.markets.length <= 1 && features.rowsWithChannelOnly > 0) {
    nationalScore += 2;
    reasons.push("The file has limited market detail but meaningful network/channel detail.");
  }

  if ((features.submediaCounts.broadcast || 0) > 0 && features.rowsWithChannelOnly >= Math.max(2, features.rowsWithStation)) {
    nationalScore += 2;
    reasons.push("Broadcast rows are expressed more like network/channel placements than local station placements.");
  }

  if (NATIONAL_FILENAME_HINTS.test(features.fileName)) {
    nationalScore += 2;
    reasons.push("The filename itself suggests a national or network-level order.");
  }

  if (LOCAL_FILENAME_HINTS.test(features.fileName)) {
    localScore += 2;
    reasons.push("The filename itself suggests a market- or station-level local order.");
  }

  localScore += learnedVotes.local * 2;
  nationalScore += learnedVotes.national * 2;
  if (learnedVotes.local || learnedVotes.national) {
    reasons.push(`Past user choices added learned pattern votes: local ${learnedVotes.local}, national ${learnedVotes.national}.`);
  }

  const recommendedMode = localScore >= nationalScore ? "local" : "national";
  const recommendedGrouping = recommendedMode === "local" ? "market" : "submedia";
  const recommendedCadence = recommendedMode === "local" ? "weekly" : "monthly";
  const confidence = Math.min(
    0.98,
    0.5 + Math.abs(localScore - nationalScore) / Math.max(localScore + nationalScore, 1) / 2,
  );

  return {
    recommendedMode,
    recommendedGrouping,
    recommendedCadence,
    confidence,
    scores: {
      local: localScore,
      national: nationalScore,
    },
    reasons,
    features: {
      readyRowCount: features.readyRowCount,
      marketCount: features.markets.length,
      stationCount: features.stations.length,
      channelCount: features.channels.length,
      rowsWithStation: features.rowsWithStation,
      rowsWithChannelOnly: features.rowsWithChannelOnly,
      rowsWithRecognizedStations: features.rowsWithRecognizedStations,
      rowsWithMarkets: features.rowsWithMarkets,
      submediaCounts: features.submediaCounts,
      signatureTokens: features.signatureTokens,
    },
  };
}

export async function learnFromUploadFeedback({ fileName, rows, selectedMode }) {
  const features = buildFeatureSummary(rows, fileName);
  const memory = await readMemory();

  for (const token of features.signatureTokens) {
    if (!memory.tokenVotes[token]) {
      memory.tokenVotes[token] = { local: 0, national: 0 };
    }

    memory.tokenVotes[token][selectedMode] = (memory.tokenVotes[token][selectedMode] || 0) + 1;
  }

  await writeMemory(memory);
}
