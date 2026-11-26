import * as XLSX from "xlsx";
import type { PriceList } from "../src/lib/types";
import { buildTextPdf } from "../src/lib/quote-downloads";
import {
  buildXtmQuote,
  deliveryWorkingDays,
  parseXtmAnalysis,
} from "../src/lib/xtm-quoting";

function assert(condition: unknown, message: string) {
  if (!condition) throw new Error(message);
}

function workbook(rows: unknown[][]) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "Analysis");
  return XLSX.write(book, { type: "array" }) as ArrayBuffer;
}

const french = [
  ["Target language", "French (France)", "File", "catalog.docx", "Date", new Date()],
  ["Initial", "Segments", "Words", "Word %", "Characters", "Characters %", "Characters excluding spaces"],
  ["Total count", 100, 1000, "", "", "", ""],
  ["Non-translatable", 10, 50],
  ["ICE match", 20, 200],
  ["Leveraged match", 5, 100],
  ["95-99 Fuzzy match", 5, 100],
  ["85-94 Fuzzy match", 5, 100],
  ["75-84 Fuzzy match", 5, 100],
  ["Machine translation", 5, 50],
  ["Repeats", 5, 100],
  ["95-99 Fuzzy repeats", 1, 10],
  ["85-94 Fuzzy repeats", 1, 10],
  ["75-84 Fuzzy repeats", 1, 10],
  ["No matching", 10, 170],
  ["Progress - post-editing", 1, 9999],
];

const allLang = [
  [],
  ["Target language", "All", "File", "catalog.docx"],
  ["Initial", "Segments", "Words"],
  ["No matching", 1, 5000],
];

const allFile = [
  [],
  ["Target language", "French (France)", "File", "All"],
  ["Initial", "Segments", "Words"],
  ["No matching", 1, 999],
];

const korean = [
  [],
  ["Target language", "Korean", "File", "catalog.docx"],
  ["Initial", "Segments", "Words"],
  ["No matching", 8, 100],
];

const single = workbook([...french, ...allLang, ...allFile, ...korean]);
const parsed = parseXtmAnalysis(single, "catalog.xlsx");
assert(parsed.languages.length === 2, `expected 2 languages, got ${parsed.languages.map((l) => l.xtmName).join(", ")}`);
assert(parsed.basisLabel === "Single file", parsed.basisLabel);
const fr = parsed.languages.find((language) => language.xtmName === "French (France)");
const ko = parsed.languages.find((language) => language.xtmName === "Korean");
assert(fr && Math.abs(fr.weightedWords - 420) < 0.001, `french weighted ${fr?.weightedWords}`);
assert(ko && ko.quoteName === "KR" && Math.abs(ko.weightedWords - 100) < 0.001, "korean quote name");

const lists: PriceList[] = [
  {
    id: "pl1",
    serviceTag: "Translation",
    createdAt: "",
    updatedAt: "",
    rates: [
      { id: "r1", sourceLang: "en", targetLang: "fr", unit: "per_word", amount: 0.11, currency: "EUR" },
      { id: "r2", sourceLang: "EN", targetLang: "KO", unit: "per_word", amount: 0.12, currency: "EUR" },
      { id: "r5", sourceLang: "EN", targetLang: "ZH", unit: "per_word", amount: 0.09, currency: "EUR" },
    ],
  },
  {
    id: "pl2",
    serviceTag: "MTPE",
    createdAt: "",
    updatedAt: "",
    rates: [
      { id: "r3", sourceLang: "EN", targetLang: "FR", unit: "per_word", amount: 0.05, currency: "EUR" },
      { id: "r4", sourceLang: "EN", targetLang: "KO", unit: "per_word", amount: 0.06, currency: "EUR" },
    ],
  },
];

const built = buildXtmQuote({
  parsed,
  includedLangs: parsed.languages.map((language) => language.xtmName),
  serviceTags: ["Translation", "MTPE"],
  priceLists: lists,
  sourceLang: "EN",
  fallbackCurrency: "EUR",
});
assert(built.lines.length === 4, `expected 4 lines, got ${built.lines.length}`);
const frTranslation = built.lines.find((line) => line.description === "Translation, French");
const frMtpe = built.lines.find((line) => line.description === "MTPE, French");
const koLine = built.lines.find((line) => line.description === "MTPE, KR");
assert(frTranslation?.amount === 46.2 && frTranslation.targetLang === "FR", JSON.stringify(frTranslation));
assert(frMtpe?.amount === 21, JSON.stringify(frMtpe));
assert(koLine?.targetLang === "KO" && koLine.amount === 6, JSON.stringify(koLine));
assert(built.deliveryDays === 3, `delivery ${built.deliveryDays}`);
assert(deliveryWorkingDays(9087.54) === 9, "delivery formula");

const multi = workbook([
  ["Project", "Spring drop"],
  ["Target language", "French (France)", "File", "a.docx"],
  ["Initial", "Segments", "Words"],
  ["No matching", 1, 100],
  [],
  ["Target language", "French (France)", "File", "b.docx"],
  ["Initial", "Segments", "Words"],
  ["No matching", 1, 50],
  [],
  ["Target language", "French (France)", "File", "All"],
  ["Initial", "Segments", "Words"],
  ["No matching", 1, 120],
]);
const multiParsed = parseXtmAnalysis(multi, "multi.xlsx");
assert(multiParsed.basisLabel.startsWith("All files"), multiParsed.basisLabel);
assert(multiParsed.projectName === "Spring drop", multiParsed.projectName);
assert(Math.abs(multiParsed.languages[0].weightedWords - 120) < 0.001, `multi weighted ${multiParsed.languages[0]?.weightedWords}`);

const chinese = workbook([
  ["Target language", "Chinese (Taiwan)", "File", "c.docx"],
  ["Initial", "Segments", "Words"],
  ["No matching", 1, 10],
]);
const zh = buildXtmQuote({
  parsed: parseXtmAnalysis(chinese, "zh.xlsx"),
  includedLangs: ["Chinese (Taiwan)"],
  serviceTags: ["Translation"],
  priceLists: lists,
  sourceLang: "EN",
});
assert(zh.lines[0]?.description === "Translation, TW", zh.lines[0]?.description ?? "");
assert(zh.lines[0]?.targetLang === "ZH" && zh.lines[0].amount === 0.9, JSON.stringify(zh.lines[0]));
assert(zh.warnings.length === 0, zh.warnings.join("; "));

const pdf = new TextDecoder().decode(
  buildTextPdf(["Quote Q-1", "Translation, French", "TOTAL AMOUNT  EUR 46.20"]),
);
assert(pdf.startsWith("%PDF-1.4"), "pdf header");
assert(pdf.includes("Quote Q-1") && pdf.includes("TOTAL AMOUNT"), "pdf body");
assert(pdf.includes("%%EOF"), "pdf trailer");

console.log("xtm quoting checks passed");
