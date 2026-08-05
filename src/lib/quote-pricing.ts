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
