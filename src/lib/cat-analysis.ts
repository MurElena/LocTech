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
