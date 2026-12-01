import { exampleCrowdinWorkbook } from "../src/lib/crowdin";
import { parseXtmAnalysis } from "../src/lib/xtm-quoting";

const bytes = exampleCrowdinWorkbook();
const buffer = bytes.buffer.slice(
  bytes.byteOffset,
  bytes.byteOffset + bytes.byteLength,
) as ArrayBuffer;
const parsed = parseXtmAnalysis(buffer, "demo.xlsx");
const language = parsed.languages[0];
const weighted = language?.weightedWords ?? -1;
const ice = language?.counts["ICE match"]?.words ?? -1;
const leveraged = language?.counts["Leveraged match"]?.words ?? -1;
const repeat = language?.counts.Repeat?.words ?? -1;
const fuzzy = language?.counts["95-99 Fuzzy repeats"]?.words ?? -1;
const fresh = language?.counts["No matching"]?.words ?? -1;
const segments = language?.counts["ICE match"]?.segments ?? -1;

const checks = {
  language: language?.xtmName === "German",
  weighted: Math.abs(weighted - 58.5) < 0.001,
  ice: ice === 10,
  leveraged: leveraged === 20,
  repeat: repeat === 10,
  fuzzy: fuzzy === 8,
  fresh: fresh === 40,
  segments: segments === 10,
  warnings: parsed.warnings.length === 0,
};

console.log(JSON.stringify({ weighted, ice, leveraged, repeat, fuzzy, fresh, segments, checks }));
if (Object.values(checks).some((ok) => !ok)) process.exit(1);
