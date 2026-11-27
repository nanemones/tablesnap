// Pure-JS, zero-dependency OOXML (.xlsx) workbook builder for TableSnap.
// Generates valid multi-sheet Excel workbooks locally in the browser with
// bold headers, automatic numeric typing, XML escaping, and auto column widths.

(function (globalScope) {
  const CRC_TABLE = (() => {
    const table = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      }
      table[n] = c >>> 0
    }
    return table
  })()

  function crc32(bytes) {
    let c = 0xffffffff
    for (let i = 0; i < bytes.length; i++) {
      c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
    }
    return (c ^ 0xffffffff) >>> 0
  }

  function encodeUTF8(str) {
    return new TextEncoder().encode(str)
  }

  function buildZip(entries) {
    // entries: Array<{ name: string, data: Uint8Array }>
    const localParts = []
    const centralParts = []
    let offset = 0

    for (const entry of entries) {
      const nameBytes = encodeUTF8(entry.name)
      const data = entry.data
      const crc = crc32(data)
      const size = data.length

      // Local file header (30 bytes + name)
      const localHeader = new Uint8Array(30 + nameBytes.length)
      const lv = new DataView(localHeader.buffer)
      lv.setUint32(0, 0x04034b50, true) // signature
      lv.setUint16(4, 20, true) // version needed
      lv.setUint16(6, 0x0800, true) // UTF-8 flag
      lv.setUint16(8, 0, true) // compression: store
      lv.setUint16(10, 0, true) // mod time
      lv.setUint16(12, 0x5421, true) // mod date
      lv.setUint32(14, crc, true)
      lv.setUint32(18, size, true)
      lv.setUint32(22, size, true)
      lv.setUint16(26, nameBytes.length, true)
      lv.setUint16(28, 0, true) // extra len
      localHeader.set(nameBytes, 30)

      localParts.push(localHeader, data)

      // Central directory header (46 bytes + name)
      const centralHeader = new Uint8Array(46 + nameBytes.length)
      const cv = new DataView(centralHeader.buffer)
      cv.setUint32(0, 0x02014b50, true)
      cv.setUint16(4, 20, true) // version made by
      cv.setUint16(6, 20, true) // version needed
      cv.setUint16(8, 0x0800, true) // UTF-8 flag
      cv.setUint16(10, 0, true) // store
      cv.setUint16(12, 0, true)
      cv.setUint16(14, 0x5421, true)
      cv.setUint32(16, crc, true)
      cv.setUint32(20, size, true)
      cv.setUint32(24, size, true)
      cv.setUint16(28, nameBytes.length, true)
      cv.setUint16(30, 0, true)
      cv.setUint16(32, 0, true)
      cv.setUint16(34, 0, true)
      cv.setUint16(36, 0, true)
      cv.setUint32(38, 0, true)
      cv.setUint32(42, offset, true)
      centralHeader.set(nameBytes, 46)

      centralParts.push(centralHeader)
      offset += localHeader.length + data.length
    }

    const centralOffset = offset
    let centralSize = 0
    for (const part of centralParts) centralSize += part.length

    const eocd = new Uint8Array(22)
    const ev = new DataView(eocd.buffer)
    ev.setUint32(0, 0x06054b50, true)
    ev.setUint16(4, 0, true)
    ev.setUint16(6, 0, true)
    ev.setUint16(8, entries.length, true)
    ev.setUint16(10, entries.length, true)
    ev.setUint32(12, centralSize, true)
    ev.setUint32(16, centralOffset, true)
    ev.setUint16(20, 0, true)

    const totalLength = offset + centralSize + eocd.length
    const out = new Uint8Array(totalLength)
    let pos = 0
    for (const part of localParts) {
      out.set(part, pos)
      pos += part.length
    }
    for (const part of centralParts) {
      out.set(part, pos)
      pos += part.length
    }
    out.set(eocd, pos)
    return out
  }

  function escapeXml(value) {
    return String(value ?? "")
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&apos;")
  }

  function colIndexToLetter(index) {
    let letter = ""
    let n = index + 1
    while (n > 0) {
      const rem = (n - 1) % 26
      letter = String.fromCharCode(65 + rem) + letter
      n = Math.floor((n - 1) / 26)
    }
    return letter
  }

  function sanitizeSheetName(name, fallbackIndex, usedNames) {
    let clean = String(name || `Table ${fallbackIndex}`)
      .replace(/[\\/?*[\]:]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
    if (!clean) clean = `Table ${fallbackIndex}`
    clean = clean.slice(0, 31)

    let candidate = clean
    let suffix = 2
    while (usedNames.has(candidate.toLowerCase())) {
      const tag = ` (${suffix++})`
      candidate = clean.slice(0, 31 - tag.length) + tag
    }
    usedNames.add(candidate.toLowerCase())
    return candidate
  }

  function parseNumeric(val) {
    if (typeof val === "number" && Number.isFinite(val)) return val
    if (typeof val !== "string") return null
    const trimmed = val.trim()
    if (!trimmed) return null
    // Match strict plain numbers (not leading-zero IDs like "00123")
    if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(trimmed)) {
      const num = Number(trimmed)
      if (Number.isFinite(num)) return num
    }
    return null
  }

  function buildWorksheetXml(headers, rows) {
    const allRows = []
    if (headers && headers.length > 0) {
      allRows.push({ cells: headers, isHeader: true })
    }
    for (const row of rows || []) {
      allRows.push({ cells: row, isHeader: false })
    }

    const maxCols = allRows.reduce((m, r) => Math.max(m, r.cells.length), 0)
    const colWidths = new Array(maxCols).fill(10)

    for (const r of allRows) {
      for (let c = 0; c < r.cells.length; c++) {
        const len = String(r.cells[c] ?? "").length
        if (len + 3 > colWidths[c]) {
          colWidths[c] = Math.min(48, len + 3)
        }
      }
    }

    const colsXml =
      maxCols > 0
        ? `<cols>${colWidths
            .map(
              (w, i) =>
                `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`
            )
            .join("")}</cols>`
        : ""

    const rowsXml = allRows
      .map((rowObj, rIdx) => {
        const rowNum = rIdx + 1
        const cellsXml = rowObj.cells
          .map((cellVal, cIdx) => {
            const ref = `${colIndexToLetter(cIdx)}${rowNum}`
            const styleAttr = rowObj.isHeader ? ' s="1"' : ""
            if (!rowObj.isHeader) {
              const num = parseNumeric(cellVal)
              if (num !== null) {
                return `<c r="${ref}"${styleAttr}><v>${num}</v></c>`
              }
            }
            const text = escapeXml(cellVal)
            return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t xml:space="preserve">${text}</t></is></c>`
          })
          .join("")
        return `<row r="${rowNum}">${cellsXml}</row>`
      })
      .join("")

    return (
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      colsXml +
      `<sheetData>${rowsXml}</sheetData>` +
      `</worksheet>`
    )
  }

  function buildStylesXml() {
    return (
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      `<fonts count="2">` +
      `<font><sz val="11"/><name val="Calibri"/></font>` +
      `<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>` +
      `</fonts>` +
      `<fills count="3">` +
      `<fill><patternFill patternType="none"/></fill>` +
      `<fill><patternFill patternType="gray125"/></fill>` +
      `<fill><patternFill patternType="solid"><fgColor rgb="FF0F766E"/><bgColor indexed="64"/></patternFill></fill>` +
      `</fills>` +
      `<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>` +
      `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
      `<cellXfs count="2">` +
      `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` +
      `<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>` +
      `</cellXfs>` +
      `</styleSheet>`
    )
  }

  function buildWorkbookXlsx(tables) {
    // tables: Array<{ title?: string, headers: string[], rows: string[][] }>
    const safeTables = Array.isArray(tables) && tables.length > 0
      ? tables
      : [{ title: "Sheet1", headers: [], rows: [] }]

    const usedNames = new Set()
    const sheets = safeTables.map((t, idx) => ({
      id: idx + 1,
      name: sanitizeSheetName(t.title, idx + 1, usedNames),
      xml: buildWorksheetXml(t.headers || [], t.rows || []),
    }))

    const contentTypesXml =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
      `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
      sheets
        .map(
          (s) =>
            `<Override PartName="/xl/worksheets/sheet${s.id}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
        )
        .join("") +
      `</Types>`

    const rootRelsXml =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
      `</Relationships>`

    const workbookXml =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      `<sheets>` +
      sheets
        .map(
          (s) =>
            `<sheet name="${escapeXml(s.name)}" sheetId="${s.id}" r:id="rId${s.id}"/>`
        )
        .join("") +
      `</sheets>` +
      `</workbook>`

    const workbookRelsXml =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      sheets
        .map(
          (s) =>
            `<Relationship Id="rId${s.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${s.id}.xml"/>`
        )
        .join("") +
      `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
      `</Relationships>`

    const entries = [
      { name: "[Content_Types].xml", data: encodeUTF8(contentTypesXml) },
      { name: "_rels/.rels", data: encodeUTF8(rootRelsXml) },
      { name: "xl/workbook.xml", data: encodeUTF8(workbookXml) },
      { name: "xl/_rels/workbook.xml.rels", data: encodeUTF8(workbookRelsXml) },
      { name: "xl/styles.xml", data: encodeUTF8(buildStylesXml()) },
      ...sheets.map((s) => ({
        name: `xl/worksheets/sheet${s.id}.xml`,
        data: encodeUTF8(s.xml),
      })),
    ]

    return buildZip(entries)
  }

  const api = {
    buildWorkbookXlsx,
    colIndexToLetter,
    sanitizeSheetName,
    crc32,
  }

  globalScope.TableSnapXlsx = api
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api
  }
})(typeof globalThis !== "undefined" ? globalThis : window)
