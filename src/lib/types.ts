export type LinguistStatus = "approved" | "tested" | "banned";
export type PaymentMethod = "paypal" | "wise" | "bank_transfer" | "payoneer";
export type ProjectStatus = "quote" | "ongoing" | "completed" | "cancelled";
export type RateUnit = "per_word" | "per_hour" | "flat";
export type PriceUnit = "per_word" | "per_hour";
export type ServiceType =
  | "Translation"
  | "Editing"
  | "Proofreading"
  | "MTPE"
  | "LQA"
  | "Other";

export interface Rate {
  id: string;
  service: string;
  sourceLang: string;
  targetLang: string;
  unit: RateUnit;
  amount: number;
  currency: string;
}

export interface LanguagePair {
  id: string;
  sourceLang: string;
  targetLang: string;
}

export interface Linguist {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  country: string;
  languagePairs: LanguagePair[];
  /** Service tags this linguist is cleared for (e.g. Translation, Post-editing) */
  serviceTags: string[];
  rates: Rate[];
  status: LinguistStatus;
  approvedClientIds: string[];
  previousProjects: string[];
  qualityScore: number;
  deadlineScore: number;
  paymentMethod: PaymentMethod;
  paymentDetails?: string;
  notes?: string;
  createdAt: string;
}

/** Client sell-side price list row */
export interface PriceListRate {
  id: string;
  sourceLang: string;
  targetLang: string;
  unit: PriceUnit;
  amount: number;
  currency: string;
}

/** @deprecated migrated into PriceList */
export interface ClientRate {
  id: string;
  service: string;
  sourceLang: string;
  targetLang: string;
  unit: PriceUnit;
  amount: number;
  currency: string;
}

export interface PriceList {
  id: string;
  serviceTag: string;
  rates: PriceListRate[];
  createdAt: string;
  updatedAt: string;
}

export interface ClientContact {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  role?: string;
}

export type TemplateKind = "quote" | "invoice";

export interface StoredTemplateFile {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  uploadedAt: string;
  dataUrl: string;
  kind: TemplateKind;
}

export type InvoiceBillingStatus = "open" | "invoiced";

export interface InvoiceTemplate {
  billFrom: string;
  paymentTerms: string;
  footerNote: string;
  dueDays: number;
}

export interface Client {
  id: string;
  name: string;
  contacts: ClientContact[];
  currency: string;
  priceLists: PriceList[];
  invoiceTemplate: InvoiceTemplate;
  quoteTemplateFile?: StoredTemplateFile | null;
  invoiceTemplateFile?: StoredTemplateFile | null;
}

export const SERVICE_TAG_SUGGESTIONS = [
  "Translation",
  "Post-editing",
  "Evaluation",
  "Editing",
  "Proofreading",
  "MTPE",
  "LQA",
  "Other",
] as const;

export function primaryContact(client: Client): ClientContact | undefined {
  return client.contacts[0];
}

export interface Assignment {
  id: string;
  quoteLineId?: string;
  linguistId: string;
  /** Service tag from the quote line */
  role: string;
  rateId?: string;
  sourceLang: string;
  targetLang: string;
  words: number;
  hours: number;
  unit: RateUnit;
  unitPrice: number;
  currency: string;
  cost: number;
  poNumber?: string;
  poCreatedAt?: string;
}

export interface QuoteLine {
  id: string;
  description: string;
  serviceTag: string;
  sourceLang: string;
  targetLang: string;
  words: number;
  unit: PriceUnit;
  unitPrice: number;
  quantity: number;
  amount: number;
  currency: string;
}

export interface Quote {
  id: string;
  number: string;
  createdAt: string;
  validUntil: string;
  currency: string;
  lines: QuoteLine[];
  total: number;
  notes?: string;
  templateFileId?: string;
  templateName?: string;
}

export interface Project {
  id: string;
  name: string;
  clientId: string;
  status: ProjectStatus;
  sourceLang: string;
  targetLangs: string[];
  wordCount: number;
  deadline: string;
  startDate: string;
  description?: string;
  revenue: number;
  currency: string;
  quotes: Quote[];
  assignments: Assignment[];
  tags: string[];
  createdAt: string;
  completedAt?: string;
  /** Billing status for the Invoicing page */
  invoiceStatus: InvoiceBillingStatus;
  invoiceId?: string;
}

export interface InvoiceLine {
  id: string;
  projectId: string;
  description: string;
  amount: number;
}

export interface Invoice {
  id: string;
  number: string;
  clientId: string;
  createdAt: string;
  dueDate: string;
  currency: string;
  lines: InvoiceLine[];
  total: number;
  paymentTerms: string;
  footerNote: string;
  billFrom: string;
  notes?: string;
}

export interface AppData {
  clients: Client[];
  linguists: Linguist[];
  projects: Project[];
  invoices: Invoice[];
}

export const DEFAULT_INVOICE_TEMPLATE: InvoiceTemplate = {
  billFrom:
    "LocTech Localization\nVat ID: EU-LOC-0001\nops@loctech.example",
  paymentTerms: "Net 30",
  footerNote:
    "Thank you for your business. Please reference the invoice number on payment.",
  dueDays: 30,
};

export function linguistName(l: Pick<Linguist, "firstName" | "lastName">) {
  return `${l.firstName} ${l.lastName}`;
}

export function formatPairs(pairs: LanguagePair[]) {
  if (!pairs?.length) return "—";
  return pairs.map((p) => `${p.sourceLang}→${p.targetLang}`).join(", ");
}

export function assignmentCost(
  a: Pick<Assignment, "unit" | "unitPrice" | "words" | "hours">,
) {
  if (a.unit === "per_word") return roundMoney(a.unitPrice * a.words);
  if (a.unit === "per_hour") return roundMoney(a.unitPrice * a.hours);
  return roundMoney(a.unitPrice);
}

export function projectCost(project: Project) {
  return roundMoney(project.assignments.reduce((sum, a) => sum + a.cost, 0));
}

export function projectMargin(project: Project) {
  if (!project.revenue) return 0;
  return roundMoney(
    ((project.revenue - projectCost(project)) / project.revenue) * 100,
  );
}

export function roundMoney(n: number) {
  return Math.round(n * 100) / 100;
}

export function uid(prefix = "id") {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function unitLabel(unit: RateUnit | PriceUnit) {
  if (unit === "per_word") return "words";
  if (unit === "per_hour") return "hours";
  return "flat";
}

export const LANGUAGES = [
  "EN",
  "DE",
  "FR",
  "ES",
  "IT",
  "PT",
  "NL",
  "PL",
  "CS",
  "SV",
  "DA",
  "FI",
  "NO",
  "JA",
  "KO",
  "ZH",
  "AR",
  "RU",
  "TR",
  "HI",
] as const;

export const SERVICES: ServiceType[] = [
  "Translation",
  "Editing",
  "Proofreading",
  "MTPE",
  "LQA",
  "Other",
];

export const PAYMENT_METHODS: { value: PaymentMethod; label: string }[] = [
  { value: "paypal", label: "PayPal" },
  { value: "wise", label: "Wise" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "payoneer", label: "Payoneer" },
];

export const PROJECT_STATUSES: { value: ProjectStatus; label: string }[] = [
  { value: "quote", label: "Quote" },
  { value: "ongoing", label: "Ongoing" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

export const LINGUIST_STATUSES: { value: LinguistStatus; label: string }[] = [
  { value: "approved", label: "Approved" },
  { value: "tested", label: "Tested" },
  { value: "banned", label: "Banned" },
];
