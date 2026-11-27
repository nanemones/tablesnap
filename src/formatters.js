// Formatters and data cleaners for TableSnap.
// Free: CSV (RFC 4180 + Excel-safe UTF-8 BOM), GitHub-Flavored Markdown.
// Pro: JSON (with type inference), SQL (CREATE TABLE + INSERT INTO), Data Cleaner.

(function (globalScope) {
  function normalizeCell(value, cleanNumbers = false) {
    let text = String(value ?? "")
      .replace(/\u00a0/g, " ")
      .replace(/\s+/g, " ")
      .trim()

    if (cleanNumbers && text) {
      // Convert formatted currency/numbers like "$1,234.50", "NT$ 500", "€99,120" -> "1234.50"
      const currencyMatch = text.match(
        /^(?:[-+])?(?:US\$|NT\$|HK\$|[$€£¥₩])?\s*(-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\d+(?:\.\d+)?)\s*(%)?$/
      )
      if (currencyMatch) {
        const leadingSign = text.startsWith("-") && !currencyMatch[1].startsWith("-") ? "-" : ""
        const rawNum = leadingSign + currencyMatch[1].replace(/,/g, "")
        return currencyMatch[2] ? `${rawNum}%` : rawNum
      }
    }
    return text
  }

  function cleanTable(table, options = {}) {
    const {
      removeEmptyRows = true,
      deduplicateRows = false,
      cleanNumbers = false,
    } = options

    const headers = (table.headers || []).map((h) => normalizeCell(h, false))
    const seen = new Set()
    const cleanedRows = []

    for (const row of table.rows || []) {
      const normalized = row.map((cell) => normalizeCell(cell, cleanNumbers))
      if (removeEmptyRows && normalized.every((c) => c === "")) {
        continue
      }
      if (deduplicateRows) {
        const key = JSON.stringify(normalized)
        if (seen.has(key)) continue
        seen.add(key)
      }
      cleanedRows.push(normalized)
    }

    return {
      ...table,
      headers,
      rows: cleanedRows,
      rowCount: cleanedRows.length,
      colCount: Math.max(
        headers.length,
        cleanedRows.reduce((m, r) => Math.max(m, r.length), 0)
      ),
    }
  }

  function escapeCsvCell(value) {
    const s = String(value ?? "")
    if (/[",\r\n]/.test(s)) {
      return `"${s.replace(/"/g, '""')}"`
    }
    return s
  }

  function toCSV(table, options = {}) {
    const { includeBom = true, delimiter = "," } = options
    const lines = []
    if (table.headers && table.headers.length > 0) {
      lines.push(table.headers.map(escapeCsvCell).join(delimiter))
    }
    for (const row of table.rows || []) {
      lines.push(row.map(escapeCsvCell).join(delimiter))
    }
    const content = lines.join("\r\n")
    return includeBom ? `\uFEFF${content}` : content
  }

  function escapeMdCell(value) {
    return String(value ?? "")
      .replace(/\r?\n/g, " ")
      .replace(/\|/g, "\\|")
      .trim()
  }

  function toMarkdown(table) {
    const colCount = Math.max(
      (table.headers || []).length,
      (table.rows || []).reduce((m, r) => Math.max(m, r.length), 0)
    )
    if (colCount === 0) return ""

    const headers =
      table.headers && table.headers.length > 0
        ? Array.from({ length: colCount }, (_, i) => escapeMdCell(table.headers[i] ?? `Column ${i + 1}`))
        : Array.from({ length: colCount }, (_, i) => `Column ${i + 1}`)

    const lines = [
      `| ${headers.join(" | ")} |`,
      `| ${headers.map(() => "---").join(" | ")} |`,
    ]

    for (const row of table.rows || []) {
      const cells = Array.from({ length: colCount }, (_, i) => escapeMdCell(row[i] ?? ""))
      lines.push(`| ${cells.join(" | ")} |`)
    }
    return lines.join("\n")
  }

  function inferValue(val, autoCast = true) {
    const s = String(val ?? "").trim()
    if (!autoCast) return s
    if (s === "") return null
    if (/^(true|false)$/i.test(s)) return s.toLowerCase() === "true"
    if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(s)) {
      const n = Number(s)
      if (Number.isFinite(n)) return n
    }
    return s
  }

  function uniqueHeaderKeys(headers, colCount) {
    const counts = new Map()
    const keys = []
    for (let i = 0; i < colCount; i++) {
      const base = String(headers?.[i] || "").trim() || `column_${i + 1}`
      const seen = counts.get(base) || 0
      counts.set(base, seen + 1)
      keys.push(seen === 0 ? base : `${base}_${seen + 1}`)
    }
    return keys
  }

  function toJSON(table, options = {}) {
    const { autoCast = true, pretty = true } = options
    const colCount = Math.max(
      (table.headers || []).length,
      (table.rows || []).reduce((m, r) => Math.max(m, r.length), 0)
    )
    const keys = uniqueHeaderKeys(table.headers || [], colCount)
    const records = (table.rows || []).map((row) => {
      const obj = {}
      for (let i = 0; i < colCount; i++) {
        obj[keys[i]] = inferValue(row[i] ?? "", autoCast)
      }
      return obj
    })
    return JSON.stringify(records, null, pretty ? 2 : 0)
  }

  function toSqlIdentifier(name, fallback) {
    const cleaned = String(name || "")
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, "_")
      .replace(/^_+|_+$/g, "")
    if (!cleaned) return fallback
    return /^\d/.test(cleaned) ? `c_${cleaned}` : cleaned
  }

  function inferSqlColumnType(values) {
    const nonEmpty = values.map((v) => String(v ?? "").trim()).filter(Boolean)
    if (nonEmpty.length === 0) return "TEXT"
    if (nonEmpty.every((v) => /^-?(?:0|[1-9]\d*)$/.test(v))) return "INTEGER"
    if (nonEmpty.every((v) => /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(v))) return "REAL"
    return "TEXT"
  }

  function toSQL(table, options = {}) {
    const tableName = toSqlIdentifier(options.tableName || table.title, "exported_table")
    const colCount = Math.max(
      (table.headers || []).length,
      (table.rows || []).reduce((m, r) => Math.max(m, r.length), 0)
    )
    if (colCount === 0) return ""

    const rawKeys = uniqueHeaderKeys(table.headers || [], colCount)
    const usedCols = new Set()
    const colNames = rawKeys.map((k, idx) => {
      let base = toSqlIdentifier(k, `col_${idx + 1}`)
      let candidate = base
      let n = 2
      while (usedCols.has(candidate)) {
        candidate = `${base}_${n++}`
      }
      usedCols.add(candidate)
      return candidate
    })

    const colTypes = colNames.map((_, cIdx) =>
      inferSqlColumnType((table.rows || []).map((r) => r[cIdx]))
    )

    const createLines = [
      `CREATE TABLE ${tableName} (`,
      colNames.map((name, i) => `  ${name} ${colTypes[i]}`).join(",\n"),
      `);`,
    ]

    const insertLines = (table.rows || []).map((row) => {
      const vals = colNames.map((_, cIdx) => {
        const raw = String(row[cIdx] ?? "").trim()
        if (raw === "") return "NULL"
        if (colTypes[cIdx] === "INTEGER" || colTypes[cIdx] === "REAL") {
          return raw
        }
        return `'${raw.replace(/'/g, "''")}'`
      })
      return `INSERT INTO ${tableName} (${colNames.join(", ")}) VALUES (${vals.join(", ")});`
    })

    return [...createLines, "", ...insertLines].join("\n")
  }

  const api = {
    normalizeCell,
    cleanTable,
    toCSV,
    toMarkdown,
    toJSON,
    toSQL,
  }

  globalScope.TableSnapFormatters = api
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api
  }
})(typeof globalThis !== "undefined" ? globalThis : window)
