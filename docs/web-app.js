// Interactive offline Table Converter for TableSnap Web App.
// Parses pasted TSV (Excel/Sheets/Web copy), CSV, Markdown tables, or raw HTML <table> locally.

(() => {
  const state = { isPro: false }

  function parseInputToTable(raw) {
    const text = String(raw || "").trim()
    if (!text) return null

    // 1. Raw HTML <table>
    if (/<table[\s>]/i.test(text)) {
      const parser = new DOMParser()
      const doc = parser.parseFromString(text, "text/html")
      const trs = Array.from(doc.querySelectorAll("tr"))
      const rows = trs
        .map((tr) => Array.from(tr.children).filter((c) => c.tagName === "TH" || c.tagName === "TD").map((c) => (c.textContent || "").trim()))
        .filter((r) => r.length > 0)
      if (rows.length >= 2) {
        return { title: "html_table", headers: rows[0], rows: rows.slice(1) }
      }
    }

    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    if (lines.length === 0) return null

    // 2. Markdown pipe table
    if (lines[0].includes("|") && lines.length >= 2 && /^\|?\s*[-:| ]+\s*\|?$/.test(lines[1])) {
      const splitMd = (line) =>
        line.replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim())
      const headers = splitMd(lines[0])
      const rows = lines.slice(2).map(splitMd)
      return { title: "markdown_table", headers, rows }
    }

    // 3. TSV (tab-separated, e.g. pasted from Excel/Google Sheets/web table)
    if (lines[0].includes("\t")) {
      const rows = lines.map((l) => l.split("\t").map((c) => c.trim()))
      return { title: "pasted_table", headers: rows[0], rows: rows.slice(1) }
    }

    // 4. CSV (RFC 4180 basic parser)
    const parseCsvLine = (line) => {
      const out = []
      let cur = "", inQ = false
      for (let i = 0; i < line.length; i++) {
        const ch = line[i]
        if (inQ) {
          if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++ }
          else if (ch === '"') inQ = false
          else cur += ch
        } else {
          if (ch === '"') inQ = true
          else if (ch === ",") { out.push(cur.trim()); cur = "" }
          else cur += ch
        }
      }
      out.push(cur.trim())
      return out
    }
    const rows = lines.map(parseCsvLine)
    return { title: "csv_table", headers: rows[0], rows: rows.slice(1) }
  }

  const inputEl = document.getElementById("ts-input")
  const cleanEl = document.getElementById("ts-clean")
  const outEl = document.getElementById("ts-output")
  const toastEl = document.getElementById("ts-toast")
  const licInput = document.getElementById("ts-license-input")
  const licBtn = document.getElementById("ts-license-btn")
  const licBadge = document.getElementById("ts-plan-badge")

  function showToast(msg, isErr = false) {
    toastEl.textContent = msg
    toastEl.style.color = isErr ? "#fca5a5" : "#6ee7b7"
    toastEl.style.display = "block"
  }

  function getTable() {
    const raw = parseInputToTable(inputEl.value)
    if (!raw) {
      showToast("Please paste a CSV, TSV, Markdown, or HTML table first.", true)
      return null
    }
    return cleanEl.checked
      ? TableSnapFormatters.cleanTable(raw, { removeEmptyRows: true, deduplicateRows: true, cleanNumbers: true })
      : raw
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1500)
  }

  function requirePro(name) {
    if (state.isPro) return true
    showToast(`${name} requires TableSnap Pro ($9.99 once). Paste your Gumroad key below to unlock!`, true)
    licInput.focus()
    return false
  }

  document.getElementById("ts-btn-csv")?.addEventListener("click", () => {
    const t = getTable(); if (!t) return
    const csv = TableSnapFormatters.toCSV(t, { includeBom: true })
    outEl.value = csv.replace(/^\uFEFF/, "")
    downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), "tablesnap.csv")
    showToast(`Exported Excel-safe CSV (${t.rows.length} rows)!`)
  })

  document.getElementById("ts-btn-md")?.addEventListener("click", () => {
    const t = getTable(); if (!t) return
    const md = TableSnapFormatters.toMarkdown(t)
    outEl.value = md
    showToast(`Converted to GitHub-Flavored Markdown (${t.rows.length} rows)!`)
  })

  document.getElementById("ts-btn-xlsx")?.addEventListener("click", () => {
    if (!requirePro("Native Excel (.xlsx)")) return
    const t = getTable(); if (!t) return
    const bytes = TableSnapXlsx.buildWorkbookXlsx([t])
    downloadBlob(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), "tablesnap.xlsx")
    showToast(`Downloaded styled Excel .xlsx (${t.rows.length} rows)!`)
  })

  document.getElementById("ts-btn-json")?.addEventListener("click", () => {
    if (!requirePro("Typed JSON export")) return
    const t = getTable(); if (!t) return
    const json = TableSnapFormatters.toJSON(t, { autoCast: true, pretty: true })
    outEl.value = json
    downloadBlob(new Blob([json], { type: "application/json;charset=utf-8" }), "tablesnap.json")
    showToast(`Exported typed JSON (${t.rows.length} rows)!`)
  })

  document.getElementById("ts-btn-sql")?.addEventListener("click", () => {
    if (!requirePro("SQL CREATE + INSERT export")) return
    const t = getTable(); if (!t) return
    const sql = TableSnapFormatters.toSQL(t)
    outEl.value = sql
    downloadBlob(new Blob([sql], { type: "application/sql;charset=utf-8" }), "tablesnap.sql")
    showToast(`Generated SQL script (${t.rows.length} rows)!`)
  })

  licBtn?.addEventListener("click", async () => {
    const key = licInput.value.trim()
    licBtn.disabled = true
    try {
      const res = await TableSnapLicense.verifyGumroadLicense(key)
      if (!res.valid) {
        showToast(res.error, true)
      } else {
        await TableSnapLicense.saveLicense(res)
        state.isPro = true
        licBadge.textContent = "PRO ACTIVE"
        showToast("TableSnap Pro activated! Excel .xlsx, JSON & SQL unlocked.")
      }
    } catch {
      showToast("Network error verifying license.", true)
    } finally {
      licBtn.disabled = false
    }
  })

  ;(async () => {
    const saved = await TableSnapLicense.getSavedLicense()
    if (saved?.valid) {
      state.isPro = true
      licBadge.textContent = "PRO ACTIVE"
    }
  })()
})()
