import type { GroceryItem, RawImport, Section } from "./types";

export const uid = () => Math.random().toString(36).slice(2, 10);

export const DAY = 86_400_000;
export const today = () => new Date(new Date().toDateString());
/** yyyy-mm-dd in the computer's own time zone (toISOString would give yesterday in India before 5:30 am) */
export const isoDate = (d: Date = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);
export const daysUntil = (iso: string) =>
  Math.round((new Date(iso + "T00:00:00").getTime() - today().getTime()) / DAY);

export const fmtDate = (iso: string) =>
  new Date(iso.length === 10 ? iso + "T00:00:00" : iso).toLocaleDateString("en-CA", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

export const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-CA", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

export const CURRENCY = "$";

/** $1,234 · $12.50 · $245.3K · $1.25M */
export function fmtMoney(n: number, currency = CURRENCY) {
  const abs = Math.abs(n);
  let s: string;
  if (abs >= 1e6) s = (abs / 1e6).toFixed(2) + "M";
  else if (abs >= 1e5) s = (abs / 1e3).toFixed(1) + "K";
  else if (abs >= 1000 || Number.isInteger(Math.round(abs * 100) / 100))
    s = abs.toLocaleString("en-CA", { maximumFractionDigits: 0 });
  else s = abs.toLocaleString("en-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (n < 0 ? "-" : "") + currency + s;
}

export const fmtNum = (n: number) => n.toLocaleString("en-CA", { maximumFractionDigits: 0 });

export const totalQty = (i: GroceryItem) => i.storeQty + i.shelfQty;
export const isLow = (i: GroceryItem) => totalQty(i) <= i.reorderLevel;

export const rawExpiry = (r: RawImport) =>
  isoDate(addDays(new Date(r.arrivalDate + "T00:00:00"), r.shelfLifeDays));

export const SECTION_META: Record<Section, { label: string; color: string; href: string; blurb: string }> = {
  grocery: {
    label: "Grocery",
    color: "#3cc6b4",
    href: "grocery",
    blurb: "Stock, shelf items, expiry, backlog & suspicious activity",
  },
  "bright-idea": {
    label: "Bright Idea",
    color: "#9585f2",
    href: "bright-idea",
    blurb: "Products by supplier & region with low-quantity alerts",
  },
  "raw-material": {
    label: "Raw Material",
    color: "#6cb8ef",
    href: "raw-material",
    blurb: "Unprocessed food — grain, pulse, vegetables, meat. Import & export",
  },
};

// chart colours
export const SERIES = [
  "#2a78d6",
  "#eb6834",
  "#1baf7a",
  "#eda100",
  "#e87ba4",
  "#008300",
  "#6250d6",
  "#e34948",
];

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function lastNMonths(n: number) {
  const d = today();
  const out: { key: string; label: string }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const m = new Date(d.getFullYear(), d.getMonth() - i, 1);
    out.push({
      key: `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, "0")}`,
      label: `${MONTHS[m.getMonth()]} ${String(m.getFullYear()).slice(2)}`,
    });
  }
  return out;
}

function saveBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** a real Excel workbook (.xlsx): bold frozen header row, filters, numbers kept as numbers */
export async function downloadXlsx(filename: string, rows: Record<string, unknown>[], sheet = "Report") {
  if (!rows.length) return;
  const { zipSync, strToU8 } = await import("fflate");
  const headers = Object.keys(rows[0]);
  const xml = (v: string) =>
    v.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const col = (i: number) => {
    let s = "";
    for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    return s;
  };
  const cell = (v: unknown, ref: string, style = 0) => {
    const st = style ? ` s="${style}"` : "";
    if (typeof v === "number" && Number.isFinite(v)) return `<c r="${ref}"${st}><v>${v}</v></c>`;
    if (typeof v === "boolean") return `<c r="${ref}" t="b"${st}><v>${v ? 1 : 0}</v></c>`;
    const s = String(v ?? "");
    return s ? `<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${xml(s)}</t></is></c>` : "";
  };
  const widths = headers.map((h) =>
    Math.min(60, Math.max(8, h.length + 2, ...rows.slice(0, 300).map((r) => String(r[h] ?? "").length + 2))),
  );
  const last = `${col(headers.length - 1)}${rows.length + 1}`;
  const sheetXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` +
    `<sheetData>` +
    `<row r="1">${headers.map((h, i) => cell(h, `${col(i)}1`, 1)).join("")}</row>` +
    rows
      .map(
        (r, j) =>
          `<row r="${j + 2}">${headers.map((h, i) => cell(r[h], `${col(i)}${j + 2}`)).join("")}</row>`,
      )
      .join("") +
    `</sheetData><autoFilter ref="A1:${last}"/></worksheet>`;
  const name = xml(sheet.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Report");
  const files = {
    "[Content_Types].xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    ),
    "_rels/.rels": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    "xl/workbook.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">'${name}'!$A$1:$${col(headers.length - 1)}$${rows.length + 1}</definedName></definedNames></workbook>`,
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ),
    "xl/styles.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF4F46E5"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    ),
    "xl/worksheets/sheet1.xml": strToU8(sheetXml),
  };
  const zipped = zipSync(files, { level: 6 });
  saveBlob(
    filename.replace(/\.(csv|xlsx)$/i, "") + ".xlsx",
    new Blob([zipped as BlobPart], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  );
}

export function downloadCsv(filename: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.join(","), ...rows.map((r) => headers.map((h) => esc(r[h])).join(","))].join("\n");
  // the byte-order mark lets Excel read accents and $ signs correctly
  saveBlob(
    filename.replace(/\.(csv|xlsx)$/i, "") + ".csv",
    new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }),
  );
}

/**
 * Sample data was first written in rupees. usd() turns one of those amounts into
 * dollars (about ₹60 = $1) with cents; usdR() gives a round figure for things like
 * rent, salaries and opening balances.
 */
export const FX_INR_PER_USD = 60;
export const usd = (inr: number) => Math.round((inr / FX_INR_PER_USD) * 100) / 100;
export const usdR = (inr: number, step = 10) =>
  Math.max(step, Math.round(inr / FX_INR_PER_USD / step) * step);
