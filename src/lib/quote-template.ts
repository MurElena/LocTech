import JSZip from "jszip";
import { deliverySentence } from "./xtm-quoting";

export interface QuoteTemplateLine {
  service: string;
  language: string;
  quantity: number;
  unitPrice: number;
}

export interface QuoteTemplateData {
  quoteNumber: string;
  projectName: string;
  clientName: string;
  contactName?: string;
  contactDetails?: string;
  userName?: string;
  currency?: string;
  createdAt: string;
  lines: QuoteTemplateLine[];
  deliveryDays: number;
}

const CELL_PATTERN = /<c r="[A-Z]+\d+"[^>]*\/>|<c r="[A-Z]+\d+"[\s\S]*?<\/c>/g;

export async function fillQuoteTemplate(
  template: ArrayBuffer | Uint8Array,
  data: QuoteTemplateData,
) {
  const zip = await JSZip.loadAsync(template);
  const sheetPath = await firstSheetPath(zip);
  const sheetFile = zip.file(sheetPath);
  if (!sheetFile) throw new Error("Quote template has no worksheet.");
  const sharedXml = (await zip.file("xl/sharedStrings.xml")?.async("string")) ?? "";
  const strings = readSharedStrings(sharedXml);
  let sheet = await sheetFile.async("string");

  const rows = readRows(sheet);
  const itemRow = findRow(rows, strings, (text) => /<units>/i.test(text) || /<service>/i.test(text));
  const totalRow = findRow(rows, strings, (text) => /TOTAL AMOUNT/i.test(text));
  if (itemRow == null || totalRow == null || totalRow <= itemRow) {
    throw new Error("Quote template is missing the <placeholder> line row.");
  }

  const lines = data.lines.length
    ? data.lines
    : [{ service: "", language: "", quantity: 0, unitPrice: 0 }];
  const delta = lines.length - 1;
  const itemTemplate = rows.get(itemRow)!;
  const built = new Map<number, string>();

  for (const [row, xml] of rows) {
    if (row < itemRow) built.set(row, mapCells(xml, (cell) => fillHeaderCell(cell, strings, data)));
  }

  lines.forEach((line, index) => {
    const row = itemRow + index;
    let xml = renumberRow(itemTemplate, itemRow, row);
    xml = mapCells(xml, (cell) => fillLineCell(cell, strings, line, index, row, itemRow));
    built.set(row, xml);
  });

  const newTotal = totalRow + delta;
  for (const [row, xml] of rows) {
    if (row < totalRow) continue;
    const to = row + delta;
    let next = renumberRow(xml, row, to);
    next = mapCells(next, (cell) => fillTailCell(cell, strings, data, itemRow, lines.length));
    built.set(to, next);
  }

  const sheetData = [...built.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([, xml]) => xml)
    .join("");
  sheet = sheet.replace(/<sheetData>[\s\S]*?<\/sheetData>/, `<sheetData>${sheetData}</sheetData>`);
  sheet = sheet.replace(
    /<mergeCells[\s\S]*?<\/mergeCells>/,
    shiftedMerges(sheet, itemRow, totalRow, lines.length),
  );
  zip.file(sheetPath, sheet);

  if (delta !== 0) {
    const drawingPath = await drawingPathFor(zip, sheetPath);
    const drawingFile = drawingPath ? zip.file(drawingPath) : null;
    if (drawingFile) {
      const drawing = await drawingFile.async("string");
      zip.file(
        drawingPath!,
        drawing.replace(/<(?:\w+:)?row>(\d+)<\/(?:\w+:)?row>/g, (tag, value) => {
          const row = Number(value);
          if (row < itemRow - 1) return tag;
          return tag.replace(/>\d+</, `>${row + delta}<`);
        }),
      );
    }
  }

  await applyCurrencyFormat(zip, data.currency);
  await dropCalcChain(zip);
  return zip.generateAsync({ type: "uint8array" });
}

export async function downloadFilledQuote(
  filename: string,
  data: QuoteTemplateData,
  uploadedDataUrl?: string,
) {
  const template = await loadTemplate(uploadedDataUrl);
  const bytes = await fillQuoteTemplate(template, data);
  const blob = new Blob([bytes.slice()], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

async function loadTemplate(uploadedDataUrl?: string) {
  if (uploadedDataUrl?.includes("base64,")) {
    const bytes = dataUrlBytes(uploadedDataUrl);
    try {
      if (await hasPlaceholders(bytes)) return bytes;
    } catch {
      /* Use the built-in example when the upload is not this layout. */
    }
  }
  const response = await fetch("/templates/Quote_example.xlsx");
  if (!response.ok) throw new Error("Could not load the quote example.");
  return new Uint8Array(await response.arrayBuffer());
}

async function hasPlaceholders(bytes: Uint8Array) {
  const zip = await JSZip.loadAsync(bytes);
  const shared = (await zip.file("xl/sharedStrings.xml")?.async("string")) ?? "";
  const sheet = (await readSheet(zip)) ?? "";
  const blob = `${shared}\n${sheet}`;
  return /TOTAL AMOUNT/.test(blob) && /(?:&lt;|<)(?:units|service|quote)/i.test(blob);
}

function dataUrlBytes(dataUrl: string) {
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function readSheet(zip: JSZip) {
  const path = await firstSheetPath(zip);
  return zip.file(path)?.async("string");
}

async function firstSheetPath(zip: JSZip) {
  const rels = await zip.file("xl/_rels/workbook.xml.rels")?.async("string");
  const target = rels?.match(/Target="([^"]*worksheets\/[^"]+)"/)?.[1];
  if (!target) return "xl/worksheets/sheet1.xml";
  return target.startsWith("/") ? target.slice(1) : `xl/${target.replace(/^\.\.\//, "")}`;
}

async function drawingPathFor(zip: JSZip, sheetPath: string) {
  const relPath = sheetPath.replace(/worksheets\/([^/]+)$/, "worksheets/_rels/$1.rels");
  const rels = await zip.file(relPath)?.async("string");
  const target = rels?.match(/Target="([^"]*drawings\/[^"]+)"/)?.[1];
  if (!target) return null;
  if (target.startsWith("/")) return target.slice(1);
  const base = sheetPath.slice(0, sheetPath.lastIndexOf("/"));
  return normalizeZipPath(`${base}/${target}`);
}

function normalizeZipPath(path: string) {
  const parts: string[] = [];
  for (const part of path.split("/")) {
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  }
  return parts.join("/");
}

function readRows(sheet: string) {
  const rows = new Map<number, string>();
  for (const match of sheet.matchAll(/<row r="(\d+)"[^>]*>[\s\S]*?<\/row>/g)) {
    rows.set(Number(match[1]), match[0]);
  }
  return rows;
}

function findRow(
  rows: Map<number, string>,
  strings: string[],
  test: (text: string) => boolean,
) {
  for (const [row, xml] of rows) {
    const texts = cellTexts(xml, strings);
    if (texts.some(test)) return row;
  }
  return null;
}

function cellTexts(rowXml: string, strings: string[]) {
  return [...rowXml.matchAll(CELL_PATTERN)]
    .map((match) => cellText(match[0], strings))
    .filter((text): text is string => text != null);
}

function mapCells(rowXml: string, visit: (cell: string) => string) {
  return rowXml.replace(CELL_PATTERN, (cell) => visit(cell));
}

function fillHeaderCell(cell: string, strings: string[], data: QuoteTemplateData) {
  const text = cellText(cell, strings);
  if (text == null || !text.includes("<")) return cell;
  if (/^<creation\s*date>$/i.test(text.trim())) {
    return setNumeric(cell, excelSerial(data.createdAt));
  }
  return setInline(
    cell,
    text
      .replace(/<quote\s*n>/gi, data.quoteNumber)
      .replace(/<contact\s*name>/gi, data.contactName || data.clientName)
      .replace(/<user\s*name>/gi, data.userName || "")
      .replace(/<client\s*name>/gi, data.clientName)
      .replace(/<client\s*contacts>/gi, data.contactDetails || "")
      .replace(/<project\s*name>/gi, data.projectName),
  );
}

function fillLineCell(
  cell: string,
  strings: string[],
  line: QuoteTemplateLine,
  index: number,
  row: number,
  prototypeRow: number,
) {
  const formula = cell.match(/<f[^>]*>([\s\S]*?)<\/f>/)?.[1];
  if (formula) {
    let next = shiftFormula(formula, prototypeRow, row);
    if (/^I\d+\*J\d+$/i.test(next.replace(/\s/g, ""))) next = `J${row}`;
    return setFormula(cell, next);
  }
  const column = cell.match(/r="([A-Z]+)/)?.[1];
  const text = cellText(cell, strings);
  if (column === "A" && (text == null || text === "1")) return setNumeric(cell, index + 1);
  if (text == null) return cell;
  if (/^<units>$/i.test(text.trim())) return setNumeric(cell, round2(line.quantity));
  if (/<amount>/i.test(text) && text.replace(/<[^>]+>/g, "").trim() === "") {
    return setNumeric(cell, round2(line.unitPrice));
  }
  if (!text.includes("<")) return cell;
  return setInline(
    cell,
    text
      .replace(/<service>/gi, line.service)
      .replace(/<language\s*com[b]?ination>/gi, line.language),
  );
}

function fillTailCell(
  cell: string,
  strings: string[],
  data: QuoteTemplateData,
  itemRow: number,
  lineCount: number,
) {
  const formula = cell.match(/<f[^>]*>([\s\S]*?)<\/f>/)?.[1];
  if (formula && /SUM\(/i.test(formula)) {
    const column = formula.match(/SUM\(\s*([A-Z]+)/i)?.[1] ?? "K";
    const start = itemRow;
    const end = itemRow + lineCount - 1;
    const next = end === start ? `SUM(${column}${start})` : `SUM(${column}${start}:${column}${end})`;
    return setFormula(cell, next);
  }
  const text = cellText(cell, strings);
  if (text && /estimated delivery|working days/i.test(text)) {
    return setInline(cell, deliverySentence(data.deliveryDays));
  }
  return cell;
}

function shiftedMerges(sheet: string, itemRow: number, totalRow: number, lineCount: number) {
  const delta = lineCount - 1;
  const merges: string[] = [];
  for (const match of sheet.matchAll(/<mergeCell ref="([A-Z]+)(\d+):([A-Z]+)(\d+)"\/>/g)) {
    const startCol = match[1];
    const start = Number(match[2]);
    const endCol = match[3];
    const end = Number(match[4]);
    if (end < itemRow) {
      merges.push(match[0]);
      continue;
    }
    if (start === itemRow && end === itemRow) {
      for (let index = 0; index < lineCount; index++) {
        const row = itemRow + index;
        merges.push(`<mergeCell ref="${startCol}${row}:${endCol}${row}"/>`);
      }
      continue;
    }
    if (start >= totalRow) {
      merges.push(
        `<mergeCell ref="${startCol}${start + delta}:${endCol}${end + delta}"/>`,
      );
    }
  }
  return `<mergeCells count="${merges.length}">${merges.join("")}</mergeCells>`;
}

function renumberRow(rowXml: string, from: number, to: number) {
  if (from === to) return rowXml;
  return rowXml
    .replace(/<row r="\d+"/, `<row r="${to}"`)
    .replace(new RegExp(`r="([A-Z]+)${from}"`, "g"), `r="$1${to}"`);
}

function shiftFormula(formula: string, from: number, to: number) {
  return formula.replace(/(\$?[A-Z]{1,3})(\$?)(\d+)/g, (all, col, abs, row) => {
    if (abs || Number(row) !== from) return all;
    return `${col}${to}`;
  });
}

function cellText(cell: string, strings: string[]) {
  if (cell.includes("<f")) return null;
  const type = cell.match(/\bt="([^"]+)"/)?.[1];
  if (type === "s") {
    const index = Number(cell.match(/<v>(\d+)<\/v>/)?.[1]);
    return strings[index] ?? "";
  }
  if (type === "inlineStr") {
    return decodeXml(
      [...cell.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((match) => match[1]).join(""),
    );
  }
  return null;
}

function setInline(cell: string, value: string) {
  return `<c ${cellAttrs(cell)} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
}

function setNumeric(cell: string, value: number) {
  return `<c ${cellAttrs(cell)}><v>${value}</v></c>`;
}

function setFormula(cell: string, formula: string) {
  return `<c ${cellAttrs(cell)}><f>${escapeXml(formula)}</f></c>`;
}

function cellAttrs(cell: string) {
  const ref = cell.match(/r="[^"]+"/)?.[0] ?? "";
  const style = cell.match(/\ss="[^"]+"/)?.[0] ?? "";
  return `${ref}${style}`;
}

function readSharedStrings(xml: string) {
  return [...xml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((match) =>
    decodeXml(
      [...match[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((part) => part[1]).join(""),
    ),
  );
}

async function applyCurrencyFormat(zip: JSZip, currency: string | undefined) {
  const code = currency?.trim().toUpperCase();
  if (!code || code === "EUR") return;
  const file = zip.file("xl/styles.xml");
  if (!file) return;
  const styles = await file.async("string");
  const symbol = code === "USD" ? "$" : code === "GBP" ? "£" : code;
  zip.file("xl/styles.xml", styles.replace(/\[\$€\]/g, `[$${symbol}]`));
}

async function dropCalcChain(zip: JSZip) {
  zip.remove("xl/calcChain.xml");
  const rels = zip.file("xl/_rels/workbook.xml.rels");
  const types = zip.file("[Content_Types].xml");
  if (rels) {
    const xml = await rels.async("string");
    zip.file("xl/_rels/workbook.xml.rels", xml.replace(/<Relationship[^>]*calcChain[^>]*\/>/g, ""));
  }
  if (types) {
    const xml = await types.async("string");
    zip.file("[Content_Types].xml", xml.replace(/<Override[^>]*calcChain[^>]*\/>/g, ""));
  }
}

function excelSerial(iso: string) {
  const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
  if (!year || !month || !day) return excelSerial(new Date().toISOString().slice(0, 10));
  const utc = Date.UTC(year, month - 1, day);
  const epoch = Date.UTC(1899, 11, 30);
  return Math.round((utc - epoch) / 86400000);
}

function round2(value: number) {
  return Math.round((Number(value) || 0) * 100) / 100;
}

function decodeXml(value: string) {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#10;/g, "\n")
    .replace(/&#13;/g, "\r")
    .replace(/&amp;/g, "&");
}

function escapeXml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
