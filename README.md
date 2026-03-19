# Ad Order Normalizer MVP

This is a workable MVP for ingesting ad order files and normalizing them into one editable grid.

## What it supports

- Upload `PDF`, `XLSX`, `XLS`, `CSV`, and `TXT` files
- Normalize extracted data into one canonical order schema
- Validate required fields and flag rows that need review
- Edit imported rows directly in the frontend grid
- Persist the current grid in browser local storage

## Run locally

```bash
npm start
```

- App: `http://localhost:3001`

## Development

```bash
npm run dev
```

## Current parsing assumptions

- Excel/CSV works best when the file has header rows
- TXT works with delimited rows or `Key: Value` blocks
- PDF support is text-extraction based and works best on text PDFs, not scanned image PDFs

## Canonical grid fields

- `advertiser`
- `agency`
- `market`
- `station`
- `channel`
- `program`
- `air_date`
- `daypart`
- `spot_length`
- `units`
- `rate`
- `gross_amount`
- `estimate_or_order_id`
- `notes`
- `source_file`
- `validation_status`
"# objectiveprocessor" 
