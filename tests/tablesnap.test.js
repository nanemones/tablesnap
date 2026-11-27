import { describe, expect, test } from "bun:test"
import extractor from "../src/extractor.js"
import formatters from "../src/formatters.js"
import xlsxBuilder from "../src/xlsx-builder.js"
import license from "../src/license.js"

describe("TableSnap Extractor", () => {
  test("expands colspan and rowspan accurately", () => {
    const rawRows = [
      [
        { text: "Region", isHeader: true },
        { text: "Q1 Sales", colspan: 2, isHeader: true },
      ],
      [
        { text: "APAC", rowspan: 2 },
        { text: "Taiwan" },
        { text: "$1,200" },
      ],
      [
        { text: "Japan" },
        { text: "$3,400" },
      ],
    ]

    const parsed = extractor.expandHtmlGrid(rawRows)
    expect(parsed.headers).toEqual(["Region", "Q1 Sales", "Q1 Sales"])
    expect(parsed.rows).toEqual([
      ["APAC", "Taiwan", "$1,200"],
      ["APAC", "Japan", "$3,400"],
    ])
    expect(parsed.rowCount).toBe(2)
    expect(parsed.colCount).toBe(3)
  })
})

describe("TableSnap Formatters", () => {
  const sample = {
    title: "Revenue Q4",
    headers: ["Product", "Price", "Units", "Notes"],
    rows: [
      ["ChatVault", "$9.99", "42", 'Great, "fast" tool'],
      ["TableSnap", "$9.99", "18", "Exports | Excel"],
      ["", "", "", ""],
      ["TableSnap", "$9.99", "18", "Exports | Excel"],
    ],
  }

  test("cleanTable removes empty rows, deduplicates, and cleans currency", () => {
    const cleaned = formatters.cleanTable(sample, {
      removeEmptyRows: true,
      deduplicateRows: true,
      cleanNumbers: true,
    })
    expect(cleaned.rowCount).toBe(2)
    expect(cleaned.rows[0][1]).toBe("9.99")
    expect(cleaned.rows[1][1]).toBe("9.99")
  })

  test("toCSV produces RFC 4180 compliant output with UTF-8 BOM", () => {
    const cleaned = formatters.cleanTable(sample, { deduplicateRows: true })
    const csv = formatters.toCSV(cleaned, { includeBom: true })
    expect(csv.startsWith("\uFEFF")).toBe(true)
    expect(csv).toContain('"Great, ""fast"" tool"')
  })

  test("toMarkdown escapes pipe characters cleanly", () => {
    const cleaned = formatters.cleanTable(sample, { deduplicateRows: true })
    const md = formatters.toMarkdown(cleaned)
    expect(md).toContain("| Product | Price | Units | Notes |")
    expect(md).toContain("Exports \\| Excel")
  })

  test("toJSON casts numbers and handles duplicate headers", () => {
    const cleaned = formatters.cleanTable(sample, {
      deduplicateRows: true,
      cleanNumbers: true,
    })
    const parsed = JSON.parse(formatters.toJSON(cleaned))
    expect(parsed.length).toBe(2)
    expect(parsed[0].Price).toBe(9.99)
    expect(parsed[0].Units).toBe(42)
  })

  test("toSQL generates CREATE TABLE and properly escaped INSERT statements", () => {
    const sql = formatters.toSQL({
      title: "User Orders",
      headers: ["Name", "Qty", "Total"],
      rows: [["O'Brien", "3", "29.97"]],
    })
    expect(sql).toContain("CREATE TABLE user_orders")
    expect(sql).toContain("qty INTEGER")
    expect(sql).toContain("total REAL")
    expect(sql).toContain("VALUES ('O''Brien', 3, 29.97);")
  })
})

describe("TableSnap Pure-JS .xlsx Builder", () => {
  test("colIndexToLetter converts 0, 25, 26, 27 properly", () => {
    expect(xlsxBuilder.colIndexToLetter(0)).toBe("A")
    expect(xlsxBuilder.colIndexToLetter(25)).toBe("Z")
    expect(xlsxBuilder.colIndexToLetter(26)).toBe("AA")
    expect(xlsxBuilder.colIndexToLetter(27)).toBe("AB")
  })

  test("generates a valid multi-sheet ZIP/OOXML workbook", () => {
    const bytes = xlsxBuilder.buildWorkbookXlsx([
      {
        title: "Sales / 2026: Q4?",
        headers: ["Item", "Amount"],
        rows: [
          ["Pro Plan", "9.99"],
          ["Team <A&B>", "49"],
        ],
      },
      {
        title: "Sales / 2026: Q4?",
        headers: ["Metric", "Value"],
        rows: [["Conversion", "4.5"]],
      },
    ])

    // Valid ZIP local file header magic bytes: PK\x03\x04
    expect(bytes[0]).toBe(0x50)
    expect(bytes[1]).toBe(0x4b)
    expect(bytes[2]).toBe(0x03)
    expect(bytes[3]).toBe(0x04)

    const decoded = new TextDecoder().decode(bytes)
    expect(decoded).toContain("[Content_Types].xml")
    expect(decoded).toContain("xl/worksheets/sheet1.xml")
    expect(decoded).toContain("xl/worksheets/sheet2.xml")
    expect(decoded).toContain("Team &lt;A&amp;B&gt;")
    expect(decoded).toContain("<v>9.99</v>")
    expect(decoded).toContain("<v>49</v>")
    expect(decoded).toContain("Sales 2026 Q4 (2)")
  })
})

describe("TableSnap License Verifier", () => {
  test("rejects empty key", async () => {
    const res = await license.verifyGumroadLicense("   ")
    expect(res.valid).toBe(false)
  })

  test("accepts valid Gumroad license", async () => {
    const fakeFetch = async () => ({
      ok: true,
      json: async () => ({
        success: true,
        purchase: { email: "buyer@example.com", refunded: false },
      }),
    })
    const res = await license.verifyGumroadLicense("TEST-KEY-123", fakeFetch)
    expect(res.valid).toBe(true)
    expect(res.email).toBe("buyer@example.com")
  })

  test("rejects refunded license", async () => {
    const fakeFetch = async () => ({
      ok: true,
      json: async () => ({
        success: true,
        purchase: { email: "buyer@example.com", refunded: true },
      }),
    })
    const res = await license.verifyGumroadLicense("REFUNDED-KEY", fakeFetch)
    expect(res.valid).toBe(false)
  })
})
