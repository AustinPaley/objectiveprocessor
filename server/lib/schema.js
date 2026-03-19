export const GRID_COLUMNS = [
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

export const REQUIRED_FIELD_GROUPS = [
  ["station", "channel"],
  ["air_date"],
  ["units"],
  ["rate", "gross_amount"],
  ["advertiser", "estimate_or_order_id"],
];

export const HEADER_ALIASES = {
  advertiser: ["advertiser", "client", "brand", "customer"],
  agency: ["agency", "buyer agency"],
  market: ["market", "dma", "market name"],
  station: ["station", "tv station", "call letters", "call sign", "callsign", "affiliate", "station code", "outlet"],
  channel: ["channel", "network", "channel name", "net", "network name"],
  program: ["program", "show", "program name"],
  air_date: ["air date", "date", "flight date", "run date"],
  daypart: ["daypart", "time period"],
  spot_length: ["spot length", "length", "spot", "unit length"],
  units: ["units", "qty", "quantity", "spots"],
  rate: ["rate", "unit rate", "cost per spot", "cpm"],
  gross_amount: ["gross", "gross amount", "total", "amount"],
  estimate_or_order_id: ["estimate", "estimate #", "estimate id", "order", "order #", "order id"],
  notes: ["notes", "remarks", "comments"],
};
