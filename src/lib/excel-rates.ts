import * as XLSX from "xlsx";
import type { PriceListRate, PriceUnit } from "./types";
import { parseUnit } from "./migrate";
import { uid } from "./types";

const HEADER_ALIASES: Record<string, string[]> = {
  sourceLang: ["source", "source lang", "source language", "src", "from"],
  targetLang: ["target", "target lang", "target language", "tgt", "to"],
  unit: ["unit", "units", "uom", "billing unit"],
  amount: ["amount", "price", "rate", "unit price", "sell rate"],
  currency: ["currency", "curr", "ccy"],
  service: ["service", "services", "service type", "activity", "tag"],
};

function normalizeHeader(value: unknown) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ");
}

function mapHeaders(row: Record<string, unknown>) {
  const keys = Object.keys(row);
  const mapped: Record<string, string> = {};
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    const found = keys.find((k) => aliases.includes(normalizeHeader(k)));
    if (found) mapped[field] = found;
  }
  return mapped;
}

function rowToRate(
  row: Record<string, unknown>,
  headers: Record<string, string>,
  fallbackCurrency: string,
): PriceListRate | null {
  const sourceRaw = headers.sourceLang ? row[headers.sourceLang] : undefined;
  const targetRaw = headers.targetLang ? row[headers.targetLang] : undefined;
  const amountRaw = headers.amount ? row[headers.amount] : undefined;
  if (sourceRaw == null || targetRaw == null || amountRaw == null) {
    return null;
  }

  const amount = Number(amountRaw);
  if (!Number.isFinite(amount)) return null;

  const unit: PriceUnit = headers.unit
    ? parseUnit(String(row[headers.unit] ?? "words"))
    : "per_word";

  return {
    id: uid("pr"),
    sourceLang: String(sourceRaw).trim().toUpperCase(),
    targetLang: String(targetRaw).trim().toUpperCase(),
    unit,
    amount,
    currency: headers.currency
      ? String(row[headers.currency] ?? fallbackCurrency)
          .trim()
          .toUpperCase() || fallbackCurrency
      : fallbackCurrency,
  };
}

export async function parsePriceListRatesFile(
  file: File,
  fallbackCurrency = "EUR",
): Promise<{ rates: PriceListRate[]; serviceTag?: string }> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array" });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: "",
  });
  if (!rows.length) return { rates: [] };

  const headers = mapHeaders(rows[0]);
  if (!headers.sourceLang || !headers.targetLang || !headers.amount) {
    throw new Error(
      "Excel needs columns: Source, Target, Amount (optional: Unit, Currency, Service).",
    );
  }

  const rates = rows
    .map((row) => rowToRate(row, headers, fallbackCurrency))
    .filter((r): r is PriceListRate => r != null);

  let serviceTag: string | undefined;
  if (headers.service) {
    const first = String(rows[0][headers.service] ?? "").trim();
    if (first) serviceTag = first;
  }

  return { rates, serviceTag };
}

export function downloadRatesTemplate() {
  const rows = [
    {
      Service: "Post-editing",
      Source: "EN",
      Target: "DE",
      Unit: "words",
      Amount: 0.06,
      Currency: "EUR",
    },
    {
      Service: "Evaluation",
      Source: "EN",
      Target: "DE",
      Unit: "hours",
      Amount: 45,
      Currency: "EUR",
    },
  ];
  const sheet = XLSX.utils.json_to_sheet(rows);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Price list");
  XLSX.writeFile(book, "loctech-price-list-template.xlsx");
}

export function exportPriceListRates(
  serviceTag: string,
  rates: PriceListRate[],
  filename: string,
) {
  const rows = rates.map((r) => ({
    Service: serviceTag,
    Source: r.sourceLang,
    Target: r.targetLang,
    Unit: r.unit === "per_hour" ? "hours" : "words",
    Amount: r.amount,
    Currency: r.currency,
  }));
  const sheet = XLSX.utils.json_to_sheet(rows);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Price list");
  XLSX.writeFile(book, filename);
}
