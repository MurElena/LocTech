import type {
  Client,
  Linguist,
  PriceList,
  PriceListRate,
  PriceUnit,
  QuoteLine,
  Rate,
} from "./types";
import { roundMoney, uid } from "./types";

/** Map common aliases so linguist rates / tags match client price-list tags */
export function serviceAliases(tag: string): string[] {
  const t = tag.trim().toLowerCase();
  const map: Record<string, string[]> = {
    translation: ["translation"],
    "post-editing": ["post-editing", "postediting", "mtpe", "mt pe", "pe"],
    mtpe: ["post-editing", "postediting", "mtpe", "mt pe", "pe"],
    evaluation: ["evaluation", "lqa", "linguistic qa"],
    lqa: ["evaluation", "lqa", "linguistic qa"],
    editing: ["editing", "revision"],
    proofreading: ["proofreading", "proof"],
  };
  return map[t] ?? [t];
}

export function servicesMatch(a: string, b: string) {
  const left = serviceAliases(a);
  const right = serviceAliases(b);
  return left.some((x) => right.includes(x));
}

export function findPriceListRate(
  priceList: PriceList | undefined,
  sourceLang: string,
  targetLang: string,
): PriceListRate | undefined {
  if (!priceList) return undefined;
  return (
    priceList.rates.find(
      (r) =>
        r.sourceLang === sourceLang &&
        r.targetLang === targetLang &&
        r.unit === "per_word",
    ) ??
    priceList.rates.find(
      (r) => r.sourceLang === sourceLang && r.targetLang === targetLang,
    )
  );
}

export function buildQuoteLineFromAnalysis(opts: {
  serviceTag: string;
  sourceLang: string;
  targetLang: string;
  words: number;
  priceList?: PriceList;
  fallbackCurrency?: string;
}): QuoteLine {
  const rate = findPriceListRate(
    opts.priceList,
    opts.sourceLang,
    opts.targetLang,
  );
  const unit: PriceUnit = rate?.unit ?? "per_word";
  const unitPrice = rate?.amount ?? 0;
  const currency = rate?.currency ?? opts.fallbackCurrency ?? "EUR";
  const quantity = unit === "per_word" ? opts.words : 1;
  const amount =
    unit === "per_word"
      ? roundMoney(unitPrice * opts.words)
      : roundMoney(unitPrice);

  return {
    id: uid("ql"),
    description: `${opts.serviceTag} ${opts.sourceLang}→${opts.targetLang}`,
    serviceTag: opts.serviceTag,
    sourceLang: opts.sourceLang,
    targetLang: opts.targetLang,
    words: opts.words,
    unit,
    unitPrice,
    quantity,
    amount,
    currency,
  };
}

export function quoteTotal(lines: QuoteLine[]) {
  return roundMoney(lines.reduce((s, l) => s + l.amount, 0));
}

export function findLinguistRate(
  linguist: Linguist,
  serviceTag: string,
  sourceLang: string,
  targetLang: string,
): Rate | undefined {
  const pairRates = linguist.rates.filter(
    (r) => r.sourceLang === sourceLang && r.targetLang === targetLang,
  );
  return (
    pairRates.find((r) => servicesMatch(r.service, serviceTag)) ?? pairRates[0]
  );
}

export function linguistMatchesQuoteLine(
  linguist: Linguist,
  clientId: string,
  line: Pick<QuoteLine, "serviceTag" | "sourceLang" | "targetLang">,
) {
  if (linguist.status === "banned") return false;
  if ((linguist.bannedClientIds ?? []).includes(clientId)) return false;
  if (!linguist.approvedClientIds.includes(clientId)) return false;
  const hasPair = linguist.languagePairs.some(
    (p) =>
      p.sourceLang === line.sourceLang && p.targetLang === line.targetLang,
  );
  if (!hasPair) return false;
  const hasService =
    (linguist.serviceTags ?? []).some((t) =>
      servicesMatch(t, line.serviceTag),
    ) ||
    linguist.rates.some((r) => servicesMatch(r.service, line.serviceTag));
  return hasService;
}

export function clientCurrency(client: Client | undefined, lines: QuoteLine[]) {
  return (
    lines[0]?.currency ??
    client?.currency ??
    client?.priceLists[0]?.rates[0]?.currency ??
    "EUR"
  );
}

/** Compare match-band names from an analysis with a client's saved mapping. */
export function bandKey(label: string) {
  const repetition = /repeat|internal/i.test(label);
  let text = label
    .toLowerCase()
    .replace(/[%()]/g, " ")
    .replace(/fuzzy\s+repeats?|internal\s+fuzzy|fuzzy\s+matches?|repeats?|match(?:es|ing)?/gi, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (/^(ice|context|perfect)\b/.test(text) || text === "101") text = "101";
  if (text === "leveraged" || text === "100") text = "100";
  if (text === "no" || text.startsWith("no ") || text === "new") text = "new";
  if (repetition && text !== "new") text = `${text} rep`.trim();
  return text;
}

export function matchWeightPercent(
  category: string,
  items: { label: string; weightPercent: number }[],
) {
  const key = bandKey(category);
  if (!key) return undefined;
  const exact = items.find((item) => bandKey(item.label) === key);
  if (exact) return exact.weightPercent;
  const partial = items.find((item) => {
    const other = bandKey(item.label);
    return other.length >= 2 && (key.includes(other) || other.includes(key));
  });
  return partial?.weightPercent;
}

function normalizeBandLabel(label: string) {
  return label
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/–|—/g, "-");
}

function findAnalysisWords(
  bands: { label: string; words: number }[],
  mappingLabel: string,
): number {
  const target = normalizeBandLabel(mappingLabel);
  const exact = bands.find((b) => normalizeBandLabel(b.label) === target);
  if (exact) return exact.words;
  const partial = bands.find((b) => {
    const n = normalizeBandLabel(b.label);
    return n.includes(target) || target.includes(n);
  });
  return partial?.words ?? 0;
}

/**
 * Build quote lines from CAT match-band analysis + template mapping + price list.
 * Word counts come from the analysis; weights come from the mapping.
 */
export function buildQuoteLinesFromTemplate(opts: {
  analysisBands: { label: string; words: number }[];
  mappingItems: { label: string; weightPercent: number }[];
  mode: "full" | "total";
  priceList: PriceList;
  serviceTag: string;
  sourceLang: string;
  targetLang: string;
  fallbackCurrency?: string;
}): QuoteLine[] {
  const rate = findPriceListRate(
    opts.priceList,
    opts.sourceLang,
    opts.targetLang,
  );
  const unit: PriceUnit = rate?.unit ?? "per_word";
  const unitPrice = rate?.amount ?? 0;
  const currency =
    rate?.currency ?? opts.fallbackCurrency ?? "EUR";

  const weighted = opts.mappingItems.map((item) => {
    const rawWords = findAnalysisWords(opts.analysisBands, item.label);
    const billable = Math.round((rawWords * item.weightPercent) / 100);
    return { ...item, rawWords, billable };
  });

  if (opts.mode === "total") {
    const words = weighted.reduce((s, w) => s + w.billable, 0);
    const quantity = unit === "per_word" ? words : 1;
    const amount =
      unit === "per_word"
        ? roundMoney(unitPrice * words)
        : roundMoney(unitPrice);
    return [
      {
        id: uid("ql"),
        description: `${opts.serviceTag} ${opts.sourceLang}→${opts.targetLang} (weighted total)`,
        serviceTag: opts.serviceTag,
        sourceLang: opts.sourceLang,
        targetLang: opts.targetLang,
        words,
        unit,
        unitPrice,
        quantity,
        amount,
        currency,
      },
    ];
  }

  return weighted.map((w) => {
    const quantity = unit === "per_word" ? w.billable : 1;
    const amount =
      unit === "per_word"
        ? roundMoney(unitPrice * w.billable)
        : roundMoney(unitPrice);
    return {
      id: uid("ql"),
      description: `${w.label} (${w.weightPercent}%)`,
      serviceTag: opts.serviceTag,
      sourceLang: opts.sourceLang,
      targetLang: opts.targetLang,
      words: w.billable,
      unit,
      unitPrice,
      quantity,
      amount,
      currency,
    };
  });
}
