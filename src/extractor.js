// Pure table extraction helpers (works both in browser DOM and unit tests).
// Supports standard HTML <table> (with full colspan/rowspan expansion)
// and modern ARIA/CSS-grid tables (Notion, Airtable, Stripe, GitHub, etc.).

(function (globalScope) {
  function expandHtmlGrid(rawRows) {
    // rawRows: Array<Array<{ text: string, colspan?: number, rowspan?: number, isHeader?: boolean }>>
    const grid = []
    const headerFlags = []

    for (let r = 0; r < rawRows.length; r++) {
      if (!grid[r]) grid[r] = []
      const rowCells = rawRows[r] || []
      let colCursor = 0
      let allHeaders = rowCells.length > 0

      for (const cell of rowCells) {
        while (grid[r][colCursor] !== undefined) {
          colCursor++
        }
        const colspan = Math.max(1, Number(cell.colspan) || 1)
        const rowspan = Math.max(1, Number(cell.rowspan) || 1)
        const text = String(cell.text ?? "")
          .replace(/\u00a0/g, " ")
          .replace(/\s+/g, " ")
          .trim()

        if (!cell.isHeader) allHeaders = false

        for (let dr = 0; dr < rowspan; dr++) {
          if (!grid[r + dr]) grid[r + dr] = []
          for (let dc = 0; dc < colspan; dc++) {
            grid[r + dr][colCursor + dc] = text
          }
        }
        colCursor += colspan
      }
      headerFlags[r] = allHeaders
    }

    const colCount = grid.reduce((m, row) => Math.max(m, row.length), 0)
    const normalized = grid.map((row) =>
      Array.from({ length: colCount }, (_, i) => row[i] ?? "")
    )

    if (normalized.length === 0) {
      return { headers: [], rows: [], rowCount: 0, colCount: 0 }
    }

    // Use first row as header if explicitly header cells or if there are >= 2 rows
    if (headerFlags[0] || normalized.length > 1) {
      return {
        headers: normalized[0],
        rows: normalized.slice(1),
        rowCount: normalized.length - 1,
        colCount,
      }
    }

    return {
      headers: [],
      rows: normalized,
      rowCount: normalized.length,
      colCount,
    }
  }

  function extractTablesFromDocument(doc, options = {}) {
    const { includeAriaGrids = true } = options
    const results = []
    let counter = 1

    function guessTitle(el, fallback) {
      const caption = el.querySelector?.("caption")?.textContent?.trim()
      if (caption) return caption.slice(0, 60)

      const ariaLabel = el.getAttribute?.("aria-label")?.trim()
      if (ariaLabel) return ariaLabel.slice(0, 60)

      // Look at preceding heading sibling
      let prev = el.previousElementSibling
      let hops = 0
      while (prev && hops < 3) {
        if (/^H[1-6]$/.test(prev.tagName)) {
          const t = prev.textContent?.trim()
          if (t) return t.slice(0, 60)
        }
        prev = prev.previousElementSibling
        hops++
      }
      return fallback
    }

    // 1. Standard HTML <table>
    const htmlTables = Array.from(doc.querySelectorAll("table"))
    for (const tableEl of htmlTables) {
      // Skip nested layout tables with < 2 cells
      const trs = Array.from(tableEl.querySelectorAll("tr")).filter(
        (tr) => tr.closest("table") === tableEl
      )
      if (trs.length === 0) continue

      const rawRows = trs.map((tr) => {
        const cells = Array.from(tr.children).filter(
          (c) => c.tagName === "TD" || c.tagName === "TH"
        )
        return cells.map((cell) => ({
          text: (cell.innerText || cell.textContent || "").trim(),
          colspan: parseInt(cell.getAttribute("colspan") || "1", 10) || 1,
          rowspan: parseInt(cell.getAttribute("rowspan") || "1", 10) || 1,
          isHeader: cell.tagName === "TH" || tr.parentElement?.tagName === "THEAD",
        }))
      })

      const parsed = expandHtmlGrid(rawRows)
      if (parsed.colCount === 0 || (parsed.headers.length === 0 && parsed.rows.length === 0)) {
        continue
      }
      if (parsed.colCount === 1 && parsed.rowCount === 0) continue

      results.push({
        id: `table-${counter}`,
        index: counter,
        kind: "html",
        title: guessTitle(tableEl, `Table ${counter}`),
        headers: parsed.headers,
        rows: parsed.rows,
        rowCount: parsed.rowCount,
        colCount: parsed.colCount,
      })
      counter++
    }

    // 2. Modern ARIA / CSS-Grid tables (Notion, Airtable, Stripe, GitHub, etc.)
    if (includeAriaGrids) {
      const ariaGrids = Array.from(
        doc.querySelectorAll('[role="table"], [role="grid"], [role="treegrid"]')
      ).filter((el) => el.tagName !== "TABLE")

      for (const gridEl of ariaGrids) {
        const rowEls = Array.from(gridEl.querySelectorAll('[role="row"]')).filter(
          (r) => r.closest('[role="table"], [role="grid"], [role="treegrid"]') === gridEl
        )
        if (rowEls.length < 2) continue

        const rawRows = rowEls
          .map((rowEl) => {
            const cellEls = Array.from(
              rowEl.querySelectorAll('[role="columnheader"], [role="rowheader"], [role="cell"], [role="gridcell"]')
            )
            return cellEls.map((c) => ({
              text: (c.innerText || c.textContent || "").trim(),
              colspan: parseInt(c.getAttribute("aria-colspan") || "1", 10) || 1,
              rowspan: parseInt(c.getAttribute("aria-rowspan") || "1", 10) || 1,
              isHeader: c.getAttribute("role") === "columnheader",
            }))
          })
          .filter((r) => r.length > 0)

        const parsed = expandHtmlGrid(rawRows)
        if (parsed.colCount < 2 || parsed.rowCount === 0) continue

        results.push({
          id: `aria-${counter}`,
          index: counter,
          kind: "aria",
          title: guessTitle(gridEl, `Web App Table ${counter}`),
          headers: parsed.headers,
          rows: parsed.rows,
          rowCount: parsed.rowCount,
          colCount: parsed.colCount,
        })
        counter++
      }
    }

    return results
  }

  const api = {
    expandHtmlGrid,
    extractTablesFromDocument,
  }

  globalScope.TableSnapExtractor = api
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api
  }
})(typeof globalThis !== "undefined" ? globalThis : window)
