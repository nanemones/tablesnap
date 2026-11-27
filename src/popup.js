// Popup controller for TableSnap.
// Uses activeTab + scripting to scan tables on demand with zero <all_urls> permissions.

(() => {
  const state = {
    tables: [],
    selectedIndex: 0,
    isPro: false,
    pageTitle: "tablesnap",
  }

  const els = {
    planBadge: document.getElementById("plan-badge"),
    statusText: document.getElementById("status-text"),
    btnRescan: document.getElementById("btn-rescan"),
    emptyState: document.getElementById("empty-state"),
    mainContent: document.getElementById("main-content"),
    tableSelect: document.getElementById("table-select"),
    tableMeta: document.getElementById("table-meta"),
    previewTable: document.getElementById("preview-table"),
    optClean: document.getElementById("opt-clean"),
    btnCsv: document.getElementById("btn-csv"),
    btnCopyCsv: document.getElementById("btn-copy-csv"),
    btnMd: document.getElementById("btn-md"),
    btnCopyMd: document.getElementById("btn-copy-md"),
    btnXlsx: document.getElementById("btn-xlsx"),
    btnXlsxAll: document.getElementById("btn-xlsx-all"),
    btnJson: document.getElementById("btn-json"),
    btnSql: document.getElementById("btn-sql"),
    toast: document.getElementById("toast"),
    proBox: document.getElementById("pro-box"),
    proActiveBox: document.getElementById("pro-active-box"),
    licenseInput: document.getElementById("license-input"),
    btnActivate: document.getElementById("btn-activate"),
    btnDeactivate: document.getElementById("btn-deactivate"),
    licenseMsg: document.getElementById("license-msg"),
    buyLink: document.getElementById("buy-link"),
  }

  let toastTimer = null
  function showToast(msg, isError = false) {
    els.toast.textContent = msg
    els.toast.classList.toggle("error", isError)
    els.toast.classList.remove("hidden")
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 2800)
  }

  function slugify(name) {
    return (
      String(name || "table")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 48) || "table"
    )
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

  function updateProUI() {
    if (state.isPro) {
      els.planBadge.textContent = "PRO"
      els.planBadge.className = "badge badge-pro"
      els.proBox.classList.add("hidden")
      els.proActiveBox.classList.remove("hidden")
    } else {
      els.planBadge.textContent = "FREE"
      els.planBadge.className = "badge badge-free"
      els.proBox.classList.remove("hidden")
      els.proActiveBox.classList.add("hidden")
    }
  }

  function getActiveTable() {
    const raw = state.tables[state.selectedIndex]
    if (!raw) return null
    if (els.optClean.checked && state.isPro) {
      return TableSnapFormatters.cleanTable(raw, {
        removeEmptyRows: true,
        deduplicateRows: true,
        cleanNumbers: true,
      })
    }
    return raw
  }

  function renderPreview() {
    const table = getActiveTable()
    while (els.previewTable.firstChild) {
      els.previewTable.removeChild(els.previewTable.firstChild)
    }
    if (!table) return

    els.tableMeta.textContent = `${table.rowCount} rows × ${table.colCount} cols${table.kind === "aria" ? " (Web App)" : ""}`

    const maxCols = Math.min(table.colCount, 6)
    const thead = document.createElement("thead")
    const headTr = document.createElement("tr")
    for (let c = 0; c < maxCols; c++) {
      const th = document.createElement("th")
      th.textContent = table.headers[c] || `Col ${c + 1}`
      headTr.appendChild(th)
    }
    thead.appendChild(headTr)
    els.previewTable.appendChild(thead)

    const tbody = document.createElement("tbody")
    const previewRows = table.rows.slice(0, 4)
    for (const row of previewRows) {
      const tr = document.createElement("tr")
      for (let c = 0; c < maxCols; c++) {
        const td = document.createElement("td")
        td.textContent = row[c] ?? ""
        tr.appendChild(td)
      }
      tbody.appendChild(tr)
    }
    els.previewTable.appendChild(tbody)
  }

  function renderTableList() {
    while (els.tableSelect.firstChild) {
      els.tableSelect.removeChild(els.tableSelect.firstChild)
    }

    if (state.tables.length === 0) {
      els.emptyState.classList.remove("hidden")
      els.mainContent.classList.add("hidden")
      els.statusText.textContent = "0 tables detected"
      return
    }

    els.emptyState.classList.add("hidden")
    els.mainContent.classList.remove("hidden")
    els.statusText.textContent = `${state.tables.length} table${state.tables.length > 1 ? "s" : ""} detected`

    state.tables.forEach((t, idx) => {
      const opt = document.createElement("option")
      opt.value = String(idx)
      const tag = t.kind === "aria" ? "[App] " : ""
      opt.textContent = `${idx + 1}. ${tag}${t.title} (${t.rowCount}×${t.colCount})`
      els.tableSelect.appendChild(opt)
    })

    state.selectedIndex = 0
    renderPreview()
  }

  async function scanActiveTab() {
    els.statusText.textContent = "Scanning active page..."
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
      if (!tab?.id) {
        state.tables = []
        renderTableList()
        return
      }
      state.pageTitle = tab.title || "tablesnap"

      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["src/extractor.js"],
      })

      const [{ result }] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: (includeAria) => {
          if (!window.TableSnapExtractor) return []
          return window.TableSnapExtractor.extractTablesFromDocument(document, {
            includeAriaGrids: includeAria,
          })
        },
        args: [true],
      })

      const allTables = Array.isArray(result) ? result : []
      // Free users see all HTML tables; ARIA/web-app tables require Pro to export
      state.tables = allTables
      renderTableList()
    } catch (err) {
      state.tables = []
      renderTableList()
      els.statusText.textContent = "Cannot scan browser system page"
    }
  }

  function requirePro(featureLabel) {
    if (state.isPro) return true
    showToast(`${featureLabel} is a TableSnap Pro feature ($9.99 once).`, true)
    els.licenseInput.focus()
    return false
  }

  function checkAriaProGate(table) {
    if (table?.kind === "aria" && !state.isPro) {
      showToast("Web-App (ARIA/Notion/Stripe) tables require TableSnap Pro.", true)
      els.licenseInput.focus()
      return false
    }
    return true
  }

  // Event listeners
  els.btnRescan.addEventListener("click", scanActiveTab)
  els.tableSelect.addEventListener("change", () => {
    state.selectedIndex = Number(els.tableSelect.value) || 0
    renderPreview()
  })

  els.optClean.addEventListener("change", () => {
    if (els.optClean.checked && !state.isPro) {
      els.optClean.checked = false
      requirePro("Data cleaning")
      return
    }
    renderPreview()
  })

  els.btnCsv.addEventListener("click", () => {
    const table = getActiveTable()
    if (!table || !checkAriaProGate(table)) return
    const csv = TableSnapFormatters.toCSV(table, { includeBom: true })
    downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), `${slugify(table.title)}.csv`)
    showToast("Downloaded Excel-safe CSV!")
  })

  els.btnCopyCsv.addEventListener("click", async () => {
    const table = getActiveTable()
    if (!table || !checkAriaProGate(table)) return
    const csv = TableSnapFormatters.toCSV(table, { includeBom: false })
    await navigator.clipboard.writeText(csv)
    showToast("Copied CSV to clipboard!")
  })

  els.btnMd.addEventListener("click", () => {
    const table = getActiveTable()
    if (!table || !checkAriaProGate(table)) return
    const md = TableSnapFormatters.toMarkdown(table)
    downloadBlob(new Blob([md], { type: "text/markdown;charset=utf-8" }), `${slugify(table.title)}.md`)
    showToast("Downloaded Markdown table!")
  })

  els.btnCopyMd.addEventListener("click", async () => {
    const table = getActiveTable()
    if (!table || !checkAriaProGate(table)) return
    const md = TableSnapFormatters.toMarkdown(table)
    await navigator.clipboard.writeText(md)
    showToast("Copied Markdown to clipboard!")
  })

  els.btnXlsx.addEventListener("click", () => {
    if (!requirePro("Excel (.xlsx) export")) return
    const table = getActiveTable()
    if (!table) return
    const bytes = TableSnapXlsx.buildWorkbookXlsx([table])
    downloadBlob(
      new Blob([bytes], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
      `${slugify(table.title)}.xlsx`
    )
    showToast("Downloaded Excel .xlsx!")
  })

  els.btnXlsxAll.addEventListener("click", () => {
    if (!requirePro("Multi-Sheet Excel export")) return
    if (state.tables.length === 0) return
    const tables = els.optClean.checked
      ? state.tables.map((t) =>
          TableSnapFormatters.cleanTable(t, {
            removeEmptyRows: true,
            deduplicateRows: true,
            cleanNumbers: true,
          })
        )
      : state.tables
    const bytes = TableSnapXlsx.buildWorkbookXlsx(tables)
    downloadBlob(
      new Blob([bytes], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
      `${slugify(state.pageTitle)}-all-tables.xlsx`
    )
    showToast(`Downloaded ${tables.length}-sheet Excel workbook!`)
  })

  els.btnJson.addEventListener("click", () => {
    if (!requirePro("JSON export")) return
    const table = getActiveTable()
    if (!table) return
    const json = TableSnapFormatters.toJSON(table, { autoCast: true, pretty: true })
    downloadBlob(new Blob([json], { type: "application/json;charset=utf-8" }), `${slugify(table.title)}.json`)
    showToast("Downloaded JSON!")
  })

  els.btnSql.addEventListener("click", () => {
    if (!requirePro("SQL export")) return
    const table = getActiveTable()
    if (!table) return
    const sql = TableSnapFormatters.toSQL(table)
    downloadBlob(new Blob([sql], { type: "application/sql;charset=utf-8" }), `${slugify(table.title)}.sql`)
    showToast("Downloaded SQL script!")
  })

  els.btnActivate.addEventListener("click", async () => {
    const key = els.licenseInput.value.trim()
    els.licenseMsg.classList.add("hidden")
    els.btnActivate.disabled = true
    els.btnActivate.textContent = "..."
    try {
      const res = await TableSnapLicense.verifyGumroadLicense(key)
      if (!res.valid) {
        els.licenseMsg.textContent = res.error
        els.licenseMsg.classList.remove("hidden")
      } else {
        await TableSnapLicense.saveLicense(res)
        state.isPro = true
        updateProUI()
        showToast("TableSnap Pro activated! Enjoy!")
      }
    } catch {
      els.licenseMsg.textContent = "Network error verifying license. Please try again."
      els.licenseMsg.classList.remove("hidden")
    } finally {
      els.btnActivate.disabled = false
      els.btnActivate.textContent = "Activate"
    }
  })

  els.btnDeactivate.addEventListener("click", async () => {
    await TableSnapLicense.clearLicense()
    state.isPro = false
    els.optClean.checked = false
    updateProUI()
    renderPreview()
    showToast("Pro license removed.")
  })

  // Init
  ;(async () => {
    if (TableSnapLicense?.GUMROAD_CHECKOUT_URL) {
      els.buyLink.href = TableSnapLicense.GUMROAD_CHECKOUT_URL
    }
    const saved = await TableSnapLicense.getSavedLicense()
    state.isPro = Boolean(saved?.valid)
    updateProUI()
    await scanActiveTab()
  })()
})()
