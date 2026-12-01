import * as XLSX from "xlsx";

export type CatPairRow = {
  sourceLang: string;
  targetLang: string;
  words: number;
};

function normalizeHeader(value: unknown) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ");
}

function pick(row: Record<string, unknown>, aliases: string[]) {
  const keys = Object.keys(row);
  const found = keys.find((k) => aliases.includes(normalizeHeader(k)));
  return found ? row[found] : undefined;
}

function parseNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const cleaned = String(value ?? "")
    .replace(/,/g, "")
    .trim();
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : NaN;
}

function heuristicMatchRows(
  rows: Record<string, unknown>[],
): CatMatchExtract[] {
  const totals = new Map<string, number>();

  for (const row of rows) {
    const entries = Object.entries(row).filter(
      ([, v]) => v !== null && v !== undefined && String(v).trim() !== "",
    );
    if (!entries.length) continue;

    let label = "";
    let words = NaN;

    for (const [key, value] of entries) {
      const n = parseNumber(value);
      if (!label && typeof value === "string" && Number.isNaN(n)) {
        label = String(value).trim();
        continue;
      }
      if (Number.isFinite(n) && n > 0 && (Number.isNaN(words) || n > words)) {
        words = n;
      }
    }

    if (!label) {
      const first = entries[0];
      label = String(first[1]).trim();
      if (entries.length > 1) {
        words = parseNumber(entries[entries.length - 1][1]);
      }
    }

    if (!label || !Number.isFinite(words) || words <= 0) continue;
    totals.set(label, (totals.get(label) ?? 0) + words);
  }

  return [...totals.entries()]
    .map(([label, words]) => ({
      label,
      words,
      suggestedWeight: suggestMatchWeight(label),
    }))
    .sort((a, b) => b.words - a.words);
}

function languagePairFallback(
  rows: Record<string, unknown>[],
): CatMatchExtract[] {
  const totals = new Map<string, number>();

  for (const row of rows) {
    const sourceRaw = pick(row, [
      "source",
      "source lang",
      "source language",
      "src",
      "from",
    ]);
    const targetRaw = pick(row, [
      "target",
      "target lang",
      "target language",
      "tgt",
      "to",
      "language",
    ]);
    const wordsRaw = pick(row, [
      "words",
      "word count",
      "total words",
      "weighted words",
      "volume",
      "segments words",
      "new words",
      "count",
    ]);

    const sourceLang = normalizeLang(sourceRaw) || "EN";
    const targetLang = normalizeLang(targetRaw);
    const words = parseNumber(wordsRaw);
    if (!targetLang || !Number.isFinite(words) || words <= 0) continue;

    const label = `${sourceLang} → ${targetLang}`;
    totals.set(label, (totals.get(label) ?? 0) + words);
  }

  return [...totals.entries()].map(([label, words]) => ({
    label,
    words,
    suggestedWeight: 100,
  }));
}

function normalizeLang(value: unknown) {
  const raw = String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z-]/g, "");
  if (!raw) return "";
  // EN-US → EN, de_DE → DE (take primary subtag when long)
  const primary = raw.split(/[-_]/)[0];
  return primary.slice(0, 3);
}

/**
 * Parse CAT tool analysis exports (Trados / memoQ-style Excel or CSV).
 * Expected columns (flexible headers): Source, Target, Words.
 * Optional: rows per match band are summed per language pair.
 */
const MATCH_HEADERS = [
  "match",
  "match type",
  "match band",
  "match category",
  "type",
  "segment type",
  "category",
  "analysis",
  "band",
  "fuzzy",
];

export type CatQuotePair = CatPairRow & {
  bands: { label: string; words: number }[];
};

/** Language pairs, plus match bands when the file has a match column. */
export async function parseCatQuoteFile(file: File): Promise<CatQuotePair[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
  if (!rows.length) throw new Error("Analysis file is empty.");

  const hasMatch = rows.some((row) => String(pick(row, MATCH_HEADERS) ?? "").trim());
  if (!hasMatch) {
    const pairs = await parseCatAnalysisFile(file);
    return pairs.map((pair) => ({ ...pair, bands: [] }));
  }

  const grouped = new Map<string, CatQuotePair>();
  for (const row of rows) {
    const sourceLang = normalizeLang(pick(row, [
      "source", "source lang", "source language", "src", "from", "source locale",
    ])) || "EN";
    const targetLang = normalizeLang(pick(row, [
      "target", "target lang", "target language", "tgt", "to", "target locale", "language",
    ]));
    const label = String(pick(row, MATCH_HEADERS) ?? "").trim();
    const words = parseNumber(pick(row, [
      "words", "word count", "total words", "segments words", "volume", "count",
    ]));
    if (!targetLang || !label || !Number.isFinite(words) || words <= 0) continue;
    const key = `${sourceLang}|${targetLang}`;
    const pair = grouped.get(key) ?? { sourceLang, targetLang, words: 0, bands: [] };
    const band = pair.bands.find((item) => item.label === label);
    if (band) band.words += words;
    else pair.bands.push({ label, words });
    pair.words += words;
    grouped.set(key, pair);
  }
  const result = [...grouped.values()];
  if (!result.length) {
    throw new Error("No language pairs found. Use columns: Source, Target, Match, Words.");
  }
  return result;
}

export async function parseCatAnalysisFile(file: File): Promise<CatPairRow[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: "",
  });
  if (!rows.length) {
    throw new Error("Analysis file is empty.");
  }

  const totals = new Map<string, CatPairRow>();

  for (const row of rows) {
    const sourceRaw = pick(row, [
      "source",
      "source lang",
      "source language",
      "src",
      "from",
      "source locale",
    ]);
    const targetRaw = pick(row, [
      "target",
      "target lang",
      "target language",
      "tgt",
      "to",
      "target locale",
      "language",
    ]);
    const wordsRaw = pick(row, [
      "words",
      "word count",
      "total words",
      "weighted words",
      "volume",
      "segments words",
      "new words",
    ]);

    const sourceLang = normalizeLang(sourceRaw) || "EN";
    const targetLang = normalizeLang(targetRaw);
    const words = Number(wordsRaw);
    if (!targetLang || !Number.isFinite(words) || words <= 0) continue;

    const key = `${sourceLang}|${targetLang}`;
    const existing = totals.get(key);
    if (existing) {
      existing.words += words;
    } else {
      totals.set(key, { sourceLang, targetLang, words });
    }
  }

  const result = [...totals.values()];
  if (!result.length) {
    throw new Error(
      "No language pairs found. Use columns: Source, Target, Words.",
    );
  }
  return result;
}

export function downloadCatAnalysisTemplate() {
  const rows = [
    { Source: "EN", Target: "DE", Words: 4200 },
    { Source: "EN", Target: "FR", Words: 4100 },
    { Source: "EN", Target: "ES", Words: 4000 },
  ];
  const sheet = XLSX.utils.json_to_sheet(rows);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Analysis");
  XLSX.writeFile(book, "loctech-cat-analysis-template.xlsx");
}

export type CatMatchExtract = {
  label: string;
  words: number;
  suggestedWeight: number;
};

function suggestMatchWeight(label: string): number {
  const n = label.trim().toLowerCase();
  if (n.includes("rep")) return 0;
  if (n.includes("100%") || n.includes("exact") || n.includes("context")) return 0;
  if (n.includes("95") || n.includes("99")) return 20;
  if (n.includes("85") || n.includes("94")) return 40;
  if (n.includes("75") || n.includes("84")) return 60;
  if (n.includes("50") || n.includes("74")) return 80;
  if (n.includes("no match") || n.includes("new") || n.includes("0%")) return 100;
  return 100;
}

/**
 * Parse CAT match-band analysis (.csv / .xlsx).
 * Expects columns like Match / Match type + Words (flexible headers).
 */
export async function parseCatMatchMappingFile(
  file: File,
): Promise<CatMatchExtract[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: "",
    raw: false,
  });
  if (!rows.length) {
    throw new Error("Analysis file is empty.");
  }

  const totals = new Map<string, number>();

  for (const row of rows) {
    const matchRaw = pick(row, [
      "match",
      "match type",
      "match band",
      "match category",
      "type",
      "segment type",
      "category",
      "analysis",
      "band",
      "fuzzy",
    ]);
    const wordsRaw = pick(row, [
      "words",
      "word count",
      "total words",
      "segments words",
      "volume",
      "count",
      "segments",
      "weighted words",
      "w",
    ]);

    const label = String(matchRaw ?? "").trim();
    const words = parseNumber(wordsRaw);
    if (!label || !Number.isFinite(words) || words <= 0) continue;

    totals.set(label, (totals.get(label) ?? 0) + words);
  }

  let result = [...totals.entries()]
    .map(([label, words]) => ({
      label,
      words,
      suggestedWeight: suggestMatchWeight(label),
    }))
    .sort((a, b) => b.words - a.words);

  if (!result.length) {
    result = heuristicMatchRows(rows);
  }

  if (!result.length) {
    result = languagePairFallback(rows);
  }

  if (!result.length) {
    throw new Error(
      "No match bands found. Expected columns like Match type + Words, or Source + Target + Words.",
    );
  }
  return result;
}

export function downloadCatMatchMappingTemplate() {
  const rows = [
    { "Match type": "Context", Words: 120 },
    { "Match type": "Repetitions", Words: 85 },
    { "Match type": "100%", Words: 2100 },
    { "Match type": "95% - 99%", Words: 640 },
    { "Match type": "85% - 94%", Words: 520 },
    { "Match type": "75% - 84%", Words: 380 },
    { "Match type": "50% - 74%", Words: 290 },
    { "Match type": "No match", Words: 1850 },
  ];
  const sheet = XLSX.utils.json_to_sheet(rows);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Match analysis");
  XLSX.writeFile(book, "loctech-cat-match-mapping-template.xlsx");
}
