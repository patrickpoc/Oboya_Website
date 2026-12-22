import * as XLSX from "xlsx";

export const SPREADSHEET_MAX_BYTES = 5 * 1024 * 1024;
export const SPREADSHEET_MAX_ROWS = 5001;
export const SPREADSHEET_MAX_SHEETS = 5;

/** Error-code prefix; panels translate `limit:<key>` via admin.products.spreadsheetLimits. */
export const LIMIT_ERROR_PREFIX = "limit:";

export class SpreadsheetLimitError extends Error {
  constructor(public readonly key: "fileTooLarge" | "tooManySheets") {
    super(`${LIMIT_ERROR_PREFIX}${key}`);
  }
}

/** Size-capped read: bytes before parsing, rows via `sheetRows`, sheet count after. */
export function readCappedWorkbook(buffer: ArrayBuffer, fileName: string): XLSX.WorkBook {
  if (buffer.byteLength > SPREADSHEET_MAX_BYTES) throw new SpreadsheetLimitError("fileTooLarge");
  const opts = { sheetRows: SPREADSHEET_MAX_ROWS };
  const workbook = fileName.toLowerCase().endsWith(".csv")
    ? XLSX.read(new TextDecoder("utf-8").decode(buffer), { type: "string", ...opts })
    : XLSX.read(buffer, { type: "array", ...opts });
  if (workbook.SheetNames.length > SPREADSHEET_MAX_SHEETS) throw new SpreadsheetLimitError("tooManySheets");
  return workbook;
}

/** Runs the reader and turns a limit violation into a returnable error code. */
export function limitErrorOf(error: unknown): string | null {
  return error instanceof SpreadsheetLimitError ? error.message : null;
}
