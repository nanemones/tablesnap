# TableSnap — Local Web Table to Excel (.xlsx), CSV, JSON & SQL Exporter

**Extract any HTML table or web-app data grid into Excel (.xlsx), CSV, Markdown, JSON, or SQL in 1 click — 100% locally in your browser.**

- **Zero servers, zero cloud uploads, zero tracking** — your data never leaves your machine.
- **Minimal permissions** — uses `activeTab` + `scripting` only when you click the icon. Never requests `<all_urls>`.
- **Handles complex tables** — full `colspan` and `rowspan` expansion, plus modern ARIA/div-grid tables (Notion, Airtable, Stripe, GitHub).

## Free vs Pro

| Feature | Free | Pro ($9.99 one-time) |
| :--- | :---: | :---: |
| Standard HTML `<table>` detection & preview | Yes | Yes |
| Accurate `colspan` & `rowspan` expansion | Yes | Yes |
| Export & copy **CSV** (Excel-safe UTF-8 BOM) | Yes | Yes |
| Export & copy **GitHub-Flavored Markdown** | Yes | Yes |
| Native **Excel `.xlsx`** export (styled headers + auto column widths + numeric types) | — | Yes |
| **Multi-Sheet `.xlsx`** (all tables on a page in one workbook) | — | Yes |
| Export **JSON** (auto type-casting) & **SQL** (`CREATE TABLE` + `INSERT INTO`) | — | Yes |
| **Data Cleaner** (deduplicate rows, remove empty rows, strip currency/commas) | — | Yes |
| **Web-App ARIA/Grid tables** (Notion, Airtable, Stripe, GitHub) | — | Yes |

## Install

- **Firefox**: **[Install Free on Firefox Add-ons](https://addons.mozilla.org/addon/tablesnap-web-table-to-excel/)**
- **Chrome / Brave / Edge / Arc**: Download `tablesnap-v1.0.0.zip` from [GitHub Releases](https://github.com/nanemones/tablesnap/releases), unzip, open `chrome://extensions`, enable **Developer mode**, and click **Load unpacked**.

## Upgrade to Pro

Get a lifetime license key ($9.99 one-time, no subscription):  
👉 **[Get TableSnap Pro on Gumroad](https://nicolastic1642.gumroad.com/l/tablesnap-pro)**

## Development & Tests

```bash
bun test
```

## Privacy Policy

TableSnap runs 100% locally in your browser. It does not collect analytics, telemetry, browsing history, or table contents. The only external network request occurs when you manually click **Activate** to verify a Gumroad Pro license key against `https://api.gumroad.com/v2/licenses/verify`.
