import type {
  AppData,
  Client,
  ClientContact,
  ClientRate,
  Invoice,
  InvoiceTemplate,
  LanguagePair,
  Linguist,
  PriceList,
  PriceListRate,
  Project,
  Rate,
  ServiceType,
  StoredTemplateFile,
} from "./types";
import { DEFAULT_INVOICE_TEMPLATE, SERVICES, uid } from "./types";

type LegacyLinguist = Linguist & {
  sourceLang?: string;
  targetLangs?: string[];
  serviceTags?: string[];
};

type LegacyClient = Partial<Client> & {
  id: string;
  name: string;
  contactName?: string;
  email?: string;
  rates?: ClientRate[];
  priceLists?: PriceList[];
  contacts?: ClientContact[];
};

type LegacyProject = Partial<Project> &
  Omit<Project, "invoiceStatus" | "invoiceId" | "quotes" | "assignments"> & {
    invoiceStatus?: Project["invoiceStatus"];
    invoiceId?: string;
    quotes?: Array<{
      id: string;
      number: string;
      createdAt: string;
      validUntil: string;
      currency: string;
      total: number;
      notes?: string;
      lines?: Array<Partial<Project["quotes"][0]["lines"][0]> & { id: string; description: string }>;
    }>;
    assignments?: Array<
      Partial<Project["assignments"][0]> & {
        id: string;
        linguistId: string;
        words: number;
        hours: number;
        unit: Project["assignments"][0]["unit"];
        unitPrice: number;
        currency: string;
        cost: number;
      }
    >;
  };

function migratePairs(l: LegacyLinguist): LanguagePair[] {
  if (l.languagePairs?.length) return l.languagePairs;
  const source = l.sourceLang ?? "EN";
  const targets = l.targetLangs?.length ? l.targetLangs : ["DE"];
  return targets.map((targetLang) => ({
    id: uid("pair"),
    sourceLang: source,
    targetLang,
  }));
}

function migrateLinguist(l: LegacyLinguist): Linguist {
  const languagePairs = migratePairs(l);
  const rates = (l.rates ?? []) as Rate[];
  const serviceTags = l.serviceTags?.length
    ? l.serviceTags
    : (() => {
        const tags = new Set<string>();
        for (const r of rates) {
          if (!r.service) continue;
          tags.add(r.service);
          if (r.service === "MTPE") tags.add("Post-editing");
          if (r.service === "LQA") tags.add("Evaluation");
        }
        return [...tags];
      })();
  return {
    id: l.id,
    firstName: l.firstName,
    lastName: l.lastName,
    email: l.email,
    phone: l.phone,
    country: l.country,
    languagePairs,
    serviceTags,
    rates,
    status: l.status,
    approvedClientIds: l.approvedClientIds ?? [],
    previousProjects: l.previousProjects ?? [],
    qualityScore: l.qualityScore ?? 0,
    deadlineScore: l.deadlineScore ?? 0,
    paymentMethod: l.paymentMethod,
    paymentDetails: l.paymentDetails,
    notes: l.notes,
    createdAt: l.createdAt,
  };
}

function migrateTemplate(
  template?: Partial<InvoiceTemplate>,
): InvoiceTemplate {
  return {
    ...DEFAULT_INVOICE_TEMPLATE,
    ...template,
  };
}

function ratesToPriceLists(
  rates: ClientRate[],
  currency: string,
): PriceList[] {
  const byTag = new Map<string, PriceListRate[]>();
  for (const rate of rates) {
    const tag = rate.service || "Translation";
    const list = byTag.get(tag) ?? [];
    list.push({
      id: rate.id || uid("pr"),
      sourceLang: rate.sourceLang,
      targetLang: rate.targetLang,
      unit: rate.unit,
      amount: rate.amount,
      currency: rate.currency || currency,
    });
    byTag.set(tag, list);
  }
  const today = new Date().toISOString().slice(0, 10);
  return [...byTag.entries()].map(([serviceTag, rows]) => ({
    id: uid("pl"),
    serviceTag,
    rates: rows,
    createdAt: today,
    updatedAt: today,
  }));
}

function migrateContacts(c: LegacyClient): ClientContact[] {
  if (c.contacts?.length) return c.contacts;
  if (c.contactName || c.email) {
    return [
      {
        id: uid("ct"),
        name: c.contactName || "Primary contact",
        email: c.email,
      },
    ];
  }
  return [];
}

function migrateClient(c: LegacyClient): Client {
  const currency = c.currency ?? "EUR";
  const priceLists =
    c.priceLists?.length
      ? c.priceLists
      : ratesToPriceLists((c.rates ?? []) as ClientRate[], currency);

  return {
    id: c.id,
    name: c.name,
    contacts: migrateContacts(c),
    currency,
    priceLists,
    invoiceTemplate: migrateTemplate(c.invoiceTemplate),
    quoteTemplateFile: (c.quoteTemplateFile ?? null) as StoredTemplateFile | null,
    invoiceTemplateFile: (c.invoiceTemplateFile ??
      null) as StoredTemplateFile | null,
  };
}

function migrateProject(p: LegacyProject): Project {
  const quotes = (p.quotes ?? []).map((q) => ({
    ...q,
    lines: (q.lines ?? []).map((line) => ({
      id: line.id,
      description: line.description,
      serviceTag: line.serviceTag ?? "Translation",
      sourceLang: line.sourceLang ?? p.sourceLang ?? "EN",
      targetLang:
        line.targetLang ??
        p.targetLangs?.[0] ??
        "DE",
      words: line.words ?? line.quantity ?? 0,
      unit: line.unit ?? "per_word",
      unitPrice: line.unitPrice ?? 0,
      quantity: line.quantity ?? line.words ?? 0,
      amount: line.amount ?? 0,
      currency: line.currency ?? q.currency ?? p.currency ?? "EUR",
    })),
  }));

  const assignments = (p.assignments ?? []).map((a) => ({
    ...a,
    role: String(a.role ?? "Translation"),
    sourceLang: a.sourceLang ?? p.sourceLang ?? "EN",
    targetLang: a.targetLang ?? p.targetLangs?.[0] ?? "DE",
  }));

  return {
    ...p,
    quotes,
    assignments,
    invoiceStatus: p.invoiceStatus ?? (p.invoiceId ? "invoiced" : "open"),
    invoiceId: p.invoiceId,
  };
}

export function migrateAppData(raw: unknown): AppData {
  const data = raw as AppData;
  return {
    clients: (data.clients ?? []).map(migrateClient),
    linguists: (data.linguists ?? []).map(migrateLinguist),
    projects: (data.projects ?? []).map(migrateProject),
    invoices: (data.invoices ?? []) as Invoice[],
  };
}

export function parseService(value: string): ServiceType {
  const match = SERVICES.find(
    (s) => s.toLowerCase() === value.trim().toLowerCase(),
  );
  return match ?? "Other";
}

export function parseUnit(value: string): "per_word" | "per_hour" {
  const v = value.trim().toLowerCase();
  if (v.includes("hour") || v === "h" || v === "per_hour") return "per_hour";
  return "per_word";
}
