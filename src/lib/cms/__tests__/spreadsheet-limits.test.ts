import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { parseSpreadsheetBuffer } from "@/lib/cms/bulk-update/spreadsheet";
import { parseImportSpreadsheetBuffer } from "@/lib/cms/bulk-import/parse-spreadsheet";
import { SPREADSHEET_MAX_BYTES } from "@/lib/cms/spreadsheet-limits";

const toBuffer = (wb: XLSX.WorkBook) => {
  const out = XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
  return out;
};

describe("spreadsheet limits", () => {
  it("rejects oversized files before parsing", () => {
    const big = new ArrayBuffer(SPREADSHEET_MAX_BYTES + 1);
    expect(parseSpreadsheetBuffer(big, "a.xlsx").errors).toEqual(["limit:fileTooLarge"]);
    expect(parseImportSpreadsheetBuffer(big, "a.csv").errors).toEqual(["limit:fileTooLarge"]);
  });

  it("rejects workbooks with more than 5 sheets", () => {
    const wb = XLSX.utils.book_new();
    for (let i = 0; i < 6; i += 1) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["sku"], ["A"]]), `S${i}`);
    }
    expect(parseSpreadsheetBuffer(toBuffer(wb), "a.xlsx").errors).toEqual(["limit:tooManySheets"]);
    expect(parseImportSpreadsheetBuffer(toBuffer(wb), "a.xlsx").errors).toEqual(["limit:tooManySheets"]);
  });

  it("caps rows read with sheetRows", () => {
    const rows = [["sku"], ...Array.from({ length: 6000 }, (_, i) => [`S${i}`])];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "One");
    const { records } = parseImportSpreadsheetBuffer(toBuffer(wb), "a.xlsx");
    expect(records.length).toBeLessThanOrEqual(5000);
  });
});
