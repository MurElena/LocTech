import * as XLSX from "xlsx";
import { matchWeightPercent } from "./quote-pricing";
import type { PriceList, QuoteLine, StoredXtmAnalysis } from "./types";
import { roundMoney, uid } from "./types";

export type QuoteWeightItem = { label: string; weightPercent: number };

/**
 * XTM quoting, ported from ASICS_XTM_quoting.py / xtm_analysis.py / xtm_quote.py.
 * Match weights and the delivery-day formula follow that script.
 * Per-word prices come from the client's price lists instead of LANGUAGE_RATES.
 */

const CATEGORY_LABELS: Record<string, string> = {
  "total count": "Total count",
  "non-translatable": "Non-translatable",
  "ice match": "ICE match",
  "101% (perfect) match": "ICE match",
  "leveraged match": "Leveraged match",
  "100% match": "Leveraged match",
  "95-99 fuzzy match": "95-99 Fuzzy match",
  "85-94 fuzzy match": "85-94 Fuzzy match",
  "75-84 fuzzy match": "75-84 Fuzzy match",
  "machine translation": "Machine translation",
  repeat: "Repeat",
  "101% repetition": "Repeat",
  "100% repetition": "Repeat",
  "95-99 fuzzy repeat": "95-99 Fuzzy repeats",
  "85-94 fuzzy repeat": "85-94 Fuzzy repeats",
  "75-84 fuzzy repeat": "75-84 Fuzzy repeats",
  "95-99 internal fuzzy": "95-99 Fuzzy repeats",
  "85-94 internal fuzzy": "85-94 Fuzzy repeats",
  "75-84 internal fuzzy": "75-84 Fuzzy repeats",
  "no matching": "No matching",
};

/** Pay weight for each match type. Same percentages as the analysis script. */
const WEIGHTS: Record<string, number> = {
  "ICE match": 0,
  "Leveraged match": 0.1,
  "95-99 Fuzzy match": 0.25,
  "85-94 Fuzzy match": 0.5,
  "75-84 Fuzzy match": 0.75,
  "Machine translation": 1,
  Repeat: 0.1,
  "95-99 Fuzzy repeats": 1,
  "85-94 Fuzzy repeats": 1,
  "75-84 Fuzzy repeats": 1,
  "No matching": 1,
};

const CATEGORY_ORDER = [
  "Total count",
  "Non-translatable",
  "ICE match",
  "Leveraged match",
  "95-99 Fuzzy match",
  "85-94 Fuzzy match",
  "75-84 Fuzzy match",
  "Machine translation",
  "Repeat",
  "95-99 Fuzzy repeats",
  "85-94 Fuzzy repeats",
  "75-84 Fuzzy repeats",
  "No matching",
];

const SCRIPT_WORDS = new Set(["latin", "cyrillic", "simplified", "traditional"]);

/** Short names printed on the quote, from xtm_quote.QUOTE_LANGUAGE_NAMES. */
const QUOTE_LANGUAGE_NAMES: Record<string, string> = {
  korean: "KR",
  "chinese (taiwan)": "TW",
  "chinese (traditional)": "TW",
  "chinese (hong kong)": "HK",
  "chinese (simplified)": "CN",
  turkish: "TR",
};

const LANGUAGE_ALIASES: Record<string, string> = {
  "italian (italy)": "italian",
  norwegian: "norwegian (bokmal)",
  "norwegian (bokmål)": "norwegian (bokmal)",
  "serbian (latin)": "serbian latin",
  "serbian (latin script)": "serbian latin",
  "serbian (serbia) latin": "serbian latin",
};

/** XTM target name -> price-list language code. */
const XTM_TO_CODE: Record<string, string> = {
  "french (france)": "FR",
  french: "FR",
  "german (germany)": "DE",
  german: "DE",
  italian: "IT",
  "spanish (spain)": "ES",
  spanish: "ES",
  dutch: "NL",
  polish: "PL",
  "portuguese (portugal)": "PT",
  portuguese: "PT",
  "portuguese, brazilian": "PT-BR",
  "brazilian portuguese": "PT-BR",
  swedish: "SV",
  danish: "DA",
  finnish: "FI",
  "norwegian (bokmal)": "NO",
  turkish: "TR",
  korean: "KO",
  japanese: "JA",
  "chinese (simplified)": "ZH",
  "chinese simplified": "ZH",
  "chinese (taiwan)": "ZH-TW",
  "chinese (traditional)": "ZH-TW",
  "chinese (hong kong)": "ZH-HK",
  thai: "TH",
  "bosnian (latin)": "BS",
  bulgarian: "BG",
  croatian: "HR",
  czech: "CS",
  greek: "EL",
  hungarian: "HU",
  romanian: "RO",
  "serbian latin": "SR",
  slovak: "SK",
  slovenian: "SL",
  macedonian: "MK",
  "montenegrin (montenegro)": "ME",
  arabic: "AR",
  russian: "RU",
  hindi: "HI",
  english: "EN",
  "english (united kingdom)": "EN",
  "english (us)": "EN",
  "english (united states)": "EN",
};

export type XtmCounts = Record<string, { segments: number; words: number }>;

export type XtmBasisLanguage = {
  xtmName: string;
  quoteName: string;
  file: string;
  counts: XtmCounts;
  weightedWords: number;
};

export type XtmParseResult = {
  fileName: string;
  projectName: string;
  basisLabel: string;
  languages: XtmBasisLanguage[];
  warnings: string[];
};

export type XtmBreakdownRow = {
  label: string;
  segments: number;
  words: number;
  weightPercent: number | null;
  weighted: number | null;
};

export type XtmBuiltQuote = {
  lines: QuoteLine[];
  breakdown: { language: XtmBasisLanguage; rows: XtmBreakdownRow[] }[];
  warnings: string[];
  deliveryDays: number;
};

type RawBlock = {
  file: string;
  isAll: boolean;
  lang: string;
  counts: XtmCounts;
};

function normalise(value: unknown) {
  return value == null ? "" : String(value).trim().toLowerCase();
}

function normaliseCategory(value: unknown) {
  let text = normalise(value);
  if (text.endsWith("repeats")) text = text.slice(0, -1);
  return text;
}

function asNumber(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const cleaned = value.trim().replace(/\s/g, "");
    const n = Number(cleaned.replace(/,/g, ""));
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function mainLanguage(name: string) {
  const text = String(name).replace(/\s*\([^)]*\)/g, " ");
  const words = text.split(/\s+/).filter(Boolean);
  while (words.length > 1 && SCRIPT_WORDS.has(words[words.length - 1].toLowerCase())) {
    words.pop();
  }
  return words.join(" ") || String(name).trim();
}

function quoteNameFor(fullName: string, allFullNames: string[]) {
  const full = fullName.trim();
  const short = mainLanguage(full);
  const custom =
    QUOTE_LANGUAGE_NAMES[full.toLowerCase()] ??
    QUOTE_LANGUAGE_NAMES[short.toLowerCase()];
  if (custom) return custom;
  const shorts = allFullNames.map((name) => mainLanguage(name));
  return shorts.filter((name) => name === short).length === 1 ? short : full;
}

function languageCodeCandidates(xtmName: string, quoteName: string) {
  const key = normalise(xtmName);
  const aliased = LANGUAGE_ALIASES[key] ?? key;
  const mainKey = normalise(mainLanguage(xtmName));
  const mapped =
    XTM_TO_CODE[aliased] ?? XTM_TO_CODE[key] ?? XTM_TO_CODE[mainKey];
  const codes: string[] = [];
  const push = (value?: string) => {
    const code = value?.trim().toUpperCase();
    if (code && !codes.includes(code)) codes.push(code);
  };
  push(mapped);
  if (mapped?.includes("-")) push(mapped.split("-")[0]);
  const paren = xtmName.match(/\(([^)]+)\)\s*$/);
  if (paren && /^[a-z]{2}(?:-[a-z0-9]+)?$/i.test(paren[1])) push(paren[1]);
  push(quoteName);
  const main = mainLanguage(xtmName);
  push(main.length <= 3 ? main : main.slice(0, 2));
  return codes;
}

export function categoryWeight(label: string, items?: QuoteWeightItem[]) {
  if (label === "Total count") return null;
  if (items?.length) {
    const percent = matchWeightPercent(label, items);
    return percent == null ? null : percent / 100;
  }
  const builtIn = WEIGHTS[label];
  return builtIn == null ? null : builtIn;
}

export function weightedWords(counts: XtmCounts, items?: QuoteWeightItem[]) {
  let total = 0;
  for (const [label, count] of Object.entries(counts)) {
    const weight = categoryWeight(label, items);
    if (weight == null) continue;
    total += (count?.words ?? 0) * weight;
  }
  return total;
}

/** Working days: words rounded up, / 1500, nearest whole (.5 up), then + 3. */
export function deliveryWorkingDays(maxWords: number) {
  const words = Math.ceil(maxWords - 1e-9);
  return Math.floor(words / 1500 + 0.5) + 3;
}

export function deliverySentence(days: number) {
  return `Estimated delivery time: ${days} working days from order confirmation.`;
}

export function maxWordsByLanguage(lines: QuoteLine[]) {
  const byLang = new Map<string, number>();
  for (const line of lines) {
    byLang.set(line.targetLang, Math.max(byLang.get(line.targetLang) ?? 0, line.words));
  }
  let max = 0;
  for (const words of byLang.values()) max = Math.max(max, words);
  return max;
}

function readMatrix(sheet: XLSX.WorkSheet) {
  const ref = sheet["!ref"];
  if (!ref) return [];
  const range = XLSX.utils.decode_range(ref);
  const rows: unknown[][] = [];
  for (let r = range.s.r; r <= range.e.r; r++) {
    const row: unknown[] = [];
    for (let c = range.s.c; c <= range.e.c; c++) {
      const cell = sheet[XLSX.utils.encode_cell({ r, c })];
      row.push(cell ? cell.v : null);
    }
    rows.push(row);
  }
  return rows;
}

function rowText(row: unknown[] | undefined, index: number) {
  const value = row?.[index];
  return value == null ? "" : String(value).trim();
}

function findHeaderColumns(row: unknown[]) {
  const headers = new Map<string, number>();
  row.forEach((value, index) => {
    const label = value == null ? "" : String(value).trim().toLowerCase();
    if (label) headers.set(label, index);
  });
  return headers;
}

function parseSheet(rows: unknown[][], warnings: string[], sheetName: string): RawBlock[] {
  const headerRows: number[] = [];
  rows.forEach((row, index) => {
    if (row.some((cell) => normalise(cell) === "target language")) headerRows.push(index);
  });

  const blocks: RawBlock[] = [];
  headerRows.forEach((headerIndex, blockIndex) => {
    const row = rows[headerIndex] ?? [];
    const langIndex = row.findIndex((cell) => normalise(cell) === "target language");
    const lang = rowText(row, langIndex + 1);
    if (!lang || normalise(lang) === "all") return;

    let file = "";
    row.forEach((cell, index) => {
      const label = normalise(cell);
      if ((label === "file" || label === "project") && !file) {
        file = rowText(row, index + 1);
      }
    });

    const nextHeader = headerRows[blockIndex + 1] ?? rows.length;
    const columnHeader = rows[headerIndex + 1] ?? [];
    const headers = findHeaderColumns(columnHeader);
    const colInitial = headers.get("initial");
    const colSegments = headers.get("segments") ?? headers.get("strings");
    const colWords = headers.get("words");
    if (colInitial == null || colWords == null) {
      warnings.push(
        `No Initial/Words columns for ${lang} on sheet "${sheetName}". That block was skipped.`,
      );
      return;
    }

    const counts: XtmCounts = {};
    for (let r = headerIndex + 2; r < nextHeader; r++) {
      const label = rows[r]?.[colInitial];
      if (label == null || !String(label).trim()) continue;
      const canon = CATEGORY_LABELS[normaliseCategory(label)];
      if (!canon) continue;
      const prev = counts[canon] ?? { segments: 0, words: 0 };
      counts[canon] = {
        segments:
          prev.segments +
          (colSegments == null ? 0 : asNumber(rows[r]?.[colSegments])),
        words: prev.words + asNumber(rows[r]?.[colWords]),
      };
      if (canon === "No matching") break;
    }

    blocks.push({
      file,
      isAll: normalise(file) === "all",
      lang,
      counts,
    });
  });
  return blocks;
}

function cloneCounts(counts: XtmCounts): XtmCounts {
  const next: XtmCounts = {};
  for (const [label, count] of Object.entries(counts)) {
    next[label] = { segments: count.segments, words: count.words };
  }
  return next;
}

function sumBlocks(blocks: RawBlock[]): RawBlock[] {
  const order: string[] = [];
  const merged = new Map<string, RawBlock>();
  for (const block of blocks) {
    const current = merged.get(block.lang);
    if (!current) {
      merged.set(block.lang, {
        ...block,
        counts: cloneCounts(block.counts),
      });
      order.push(block.lang);
      continue;
    }
    for (const [label, count] of Object.entries(block.counts)) {
      const prev = current.counts[label] ?? { segments: 0, words: 0 };
      current.counts[label] = {
        segments: prev.segments + count.segments,
        words: prev.words + count.words,
      };
    }
  }
  return order.map((lang) => merged.get(lang)!);
}

function selectBasis(blocks: RawBlock[]) {
  const files: string[] = [];
  for (const block of blocks) {
    if (!block.isAll && block.file && !files.includes(block.file)) files.push(block.file);
  }
  const fileBlocks = blocks.filter((block) => !block.isAll);
  const allBlocks = blocks.filter((block) => block.isAll);
  const order = new Map<string, number>();
  for (const block of fileBlocks) {
    if (!order.has(block.lang)) order.set(block.lang, order.size);
  }
  allBlocks.sort(
    (a, b) => (order.get(a.lang) ?? order.size) - (order.get(b.lang) ?? order.size),
  );

  if (files.length >= 2 && allBlocks.length) {
    return {
      blocks: sumBlocks(allBlocks),
      label: "All files (cross-file analysis)",
    };
  }
  if (files.length >= 2) {
    return {
      blocks: sumBlocks(fileBlocks),
      label: "Sum of the individual files",
    };
  }
  if (files.length === 1) {
    return { blocks: sumBlocks(fileBlocks), label: "Single file" };
  }
  return { blocks: sumBlocks(allBlocks), label: "All files" };
}

function readProjectName(matrices: unknown[][][]) {
  for (const rows of matrices) {
    for (const row of rows) {
      for (let c = 0; c < row.length; c++) {
        if (normalise(row[c]) !== "project") continue;
        const text = rowText(row, c + 1);
        if (text && text.toLowerCase() !== "all") return text;
      }
    }
  }
  return "";
}

export function parseXtmAnalysis(data: ArrayBuffer, fileName: string): XtmParseResult {
  const workbook = XLSX.read(data, { type: "array" });
  const warnings: string[] = [];
  const matrices = workbook.SheetNames.map((name) => readMatrix(workbook.Sheets[name]));
  const raw = workbook.SheetNames.flatMap((name, index) =>
    parseSheet(matrices[index] ?? [], warnings, name),
  );
  if (!raw.length) {
    throw new Error(
      "No language blocks found. Upload an XTM analysis export (.xlsx) with a Target language column.",
    );
  }
  const basis = selectBasis(raw);
  const names = basis.blocks.map((block) => block.lang);
  const languages = basis.blocks.map((block) => ({
    xtmName: block.lang,
    quoteName: quoteNameFor(block.lang, names),
    file: block.file,
    counts: block.counts,
    weightedWords: weightedWords(block.counts),
  }));
  return {
    fileName,
    projectName: readProjectName(matrices),
    basisLabel: basis.label,
    languages,
    warnings,
  };
}

function findListRate(list: PriceList | undefined, source: string, target: string) {
  if (!list) return undefined;
  const sourceKey = source.toUpperCase();
  const targetKey = target.toUpperCase();
  const matches = list.rates.filter(
    (rate) =>
      rate.sourceLang.toUpperCase() === sourceKey &&
      rate.targetLang.toUpperCase() === targetKey,
  );
  return matches.find((rate) => rate.unit === "per_word") ?? matches[0];
}

function breakdownFor(language: XtmBasisLanguage, items?: QuoteWeightItem[]): XtmBreakdownRow[] {
  return CATEGORY_ORDER.map((label) => {
    const count = language.counts[label] ?? { segments: 0, words: 0 };
    const weight = categoryWeight(label, items);
    const weightPercent = weight == null ? null : Math.round(weight * 100);
    const weighted =
      label === "Total count"
        ? language.weightedWords
        : weight == null
          ? null
          : count.words * weight;
    return {
      label,
      segments: count.segments,
      words: count.words,
      weightPercent,
      weighted,
    };
  });
}

export function buildXtmQuote(opts: {
  parsed: XtmParseResult;
  includedLangs: string[];
  serviceTags: string[];
  priceLists: PriceList[];
  sourceLang: string;
  fallbackCurrency?: string;
  /** Client analysis-mapping bands. When set, these replace the built-in weights. */
  weightItems?: QuoteWeightItem[];
}): XtmBuiltQuote {
  const warnings = [...opts.parsed.warnings];
  const included = new Set(opts.includedLangs);
  const languages = opts.parsed.languages.filter((language) =>
    included.has(language.xtmName),
  );
  if (!languages.length) {
    throw new Error("Select at least one target language.");
  }
  if (!opts.serviceTags.length) {
    throw new Error("Select at least one service.");
  }

  const source = opts.sourceLang.trim().toUpperCase() || "EN";
  const lines: QuoteLine[] = [];
  const priced = languages.map((language) => ({
    ...language,
    weightedWords: weightedWords(language.counts, opts.weightItems),
  }));
  if (opts.weightItems?.length) {
    const missing = new Set<string>();
    for (const language of priced) {
      for (const [label, count] of Object.entries(language.counts)) {
        if (!count.words || label === "Total count") continue;
        if (categoryWeight(label, opts.weightItems) == null) missing.add(label);
      }
    }
    for (const label of missing) {
      warnings.push(
        `No weight in the analysis mapping for “${label}”. Those words are not billed.`,
      );
    }
  }

  for (const language of priced) {
    const codes = languageCodeCandidates(language.xtmName, language.quoteName);
    const words = Math.round(language.weightedWords * 100) / 100;
    for (const serviceTag of opts.serviceTags) {
      const list = opts.priceLists.find((item) => item.serviceTag === serviceTag);
      let matched = codes
        .map((code) => ({ code, rate: findListRate(list, source, code) }))
        .find((item) => item.rate);
      if (!matched) {
        matched = { code: codes[0] ?? language.quoteName, rate: undefined };
        warnings.push(
          `No ${serviceTag} rate for ${source}→${matched.code} (${language.xtmName}). That line is priced at 0.`,
        );
      }
      const unitPrice = matched.rate?.amount ?? 0;
      const currency = matched.rate?.currency ?? opts.fallbackCurrency ?? "EUR";
      const unit = matched.rate?.unit ?? "per_word";
      const amount =
        unit === "per_word" ? roundMoney(unitPrice * words) : roundMoney(unitPrice);
      lines.push({
        id: uid("ql"),
        description: `${serviceTag}, ${language.quoteName}`,
        serviceTag,
        sourceLang: source,
        targetLang: matched.code,
        words,
        unit,
        unitPrice,
        quantity: unit === "per_word" ? words : 1,
        amount,
        currency,
      });
    }
  }

  const deliveryDays = deliveryWorkingDays(
    Math.max(...priced.map((language) => language.weightedWords), 0),
  );

  return {
    lines,
    breakdown: priced.map((language) => ({
      language,
      rows: breakdownFor(language, opts.weightItems),
    })),
    warnings,
    deliveryDays,
  };
}

export function originalStem(fileName: string) {
  let stem = fileName.replace(/\.[^.]+$/, "");
  if (stem.toLowerCase().endsWith("_analysis")) {
    stem = stem.slice(0, -"_analysis".length);
  }
  return stem || "quote";
}

function sheetFromRows(rows: (string | number | null)[][]) {
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet["!cols"] = rows[0]?.map((_, index) => {
    const width = rows.reduce((max, row) => {
      const value = row[index];
      const len = value == null ? 0 : String(value).length;
      return Math.max(max, len);
    }, 12);
    return { wch: Math.min(Math.max(width + 2, 14), 42) };
  });
  return sheet;
}

export function buildCalculationsWorkbook(opts: {
  parsed: XtmParseResult;
  built: XtmBuiltQuote;
  projectName: string;
  clientName: string;
  sourceLang: string;
}) {
  const summary: (string | number | null)[][] = [
    ["Calculations"],
    ["Project", opts.projectName],
    ["Client", opts.clientName],
    ["Source language", opts.sourceLang],
    ["XTM file", opts.parsed.fileName],
    ["XTM project", opts.parsed.projectName || ""],
    ["Quoted basis", opts.parsed.basisLabel],
    ["Delivery", deliverySentence(opts.built.deliveryDays)],
    [],
    ["Item", "Pair", "Weighted words", "Unit price", "Amount", "Currency"],
  ];
  for (const line of opts.built.lines) {
    summary.push([
      line.description,
      `${line.sourceLang}→${line.targetLang}`,
      line.words,
      line.unitPrice,
      line.amount,
      line.currency,
    ]);
  }
  const total = roundMoney(opts.built.lines.reduce((sum, line) => sum + line.amount, 0));
  summary.push([]);
  summary.push(["Total", "", "", "", total, opts.built.lines[0]?.currency ?? ""]);
  if (opts.built.warnings.length) {
    summary.push([]);
    summary.push(["Notes"]);
    for (const warning of opts.built.warnings) summary.push([warning]);
  }

  const breakdown: (string | number | null)[][] = [
    ["Language", "Quote name", "Category", "Segments", "Words", "Weight %", "Weighted words"],
  ];
  for (const block of opts.built.breakdown) {
    for (const row of block.rows) {
      breakdown.push([
        block.language.xtmName,
        block.language.quoteName,
        row.label,
        row.segments,
        row.words,
        row.weightPercent,
        row.weighted,
      ]);
    }
  }

  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheetFromRows(summary), "Summary");
  XLSX.utils.book_append_sheet(book, sheetFromRows(breakdown), "Breakdown");
  return book;
}

export function buildQuoteWorkbook(opts: {
  quoteNumber: string;
  projectName: string;
  clientName: string;
  contactName?: string;
  createdAt: string;
  lines: QuoteLine[];
  deliveryDays: number | null;
  notes?: string;
}) {
  const rows: (string | number | null)[][] = [
    [`Quote ${opts.quoteNumber}`],
    ["Date", opts.createdAt],
    ["Client", opts.clientName],
    ["To the attention of", opts.contactName || opts.clientName],
    ["Project", opts.projectName],
    [],
    ["#", "Item", "Quantity (words)", "Unit price", "Amount", "Currency"],
  ];
  opts.lines.forEach((line, index) => {
    rows.push([
      index + 1,
      line.description,
      line.words,
      line.unitPrice,
      line.amount,
      line.currency,
    ]);
  });
  const total = roundMoney(opts.lines.reduce((sum, line) => sum + line.amount, 0));
  rows.push([]);
  rows.push(["", "TOTAL AMOUNT", "", "", total, opts.lines[0]?.currency ?? ""]);
  if (opts.deliveryDays != null) {
    rows.push([]);
    rows.push([deliverySentence(opts.deliveryDays)]);
  }
  if (opts.notes) {
    rows.push([]);
    rows.push([opts.notes]);
  }

  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheetFromRows(rows), "Quote");
  return book;
}

export function downloadWorkbook(book: XLSX.WorkBook, filename: string) {
  XLSX.writeFile(book, filename);
}

export function calculationsWorkbookFromSnapshot(opts: {
  snapshot: StoredXtmAnalysis;
  lines: QuoteLine[];
  projectName: string;
  clientName: string;
  sourceLang: string;
}) {
  const languages = opts.snapshot.languages;
  const built: XtmBuiltQuote = {
    lines: opts.lines,
    warnings: opts.snapshot.warnings ?? [],
    deliveryDays: deliveryWorkingDays(maxWordsByLanguage(opts.lines)),
    breakdown: languages.map((language) => ({
      language,
      rows: breakdownFor(language),
    })),
  };
  return buildCalculationsWorkbook({
    parsed: {
      fileName: opts.snapshot.fileName,
      projectName: opts.snapshot.projectName,
      basisLabel: opts.snapshot.basisLabel,
      languages,
      warnings: opts.snapshot.warnings ?? [],
    },
    built,
    projectName: opts.projectName,
    clientName: opts.clientName,
    sourceLang: opts.sourceLang,
  });
}
