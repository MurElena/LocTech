export type LinguistStatus = "approved" | "tested" | "banned";
export type PaymentMethod =
  | "paypal"
  | "wise"
  | "bank_transfer"
  | "payoneer"
  | "smartcat"
  | "garna";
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
  /** Clients this linguist must not be offered for */
  bannedClientIds: string[];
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

export type InvoiceBillingStatus = "open" | "invoiced" | "paid" | "overdue";

export interface InvoiceTemplate {
  billFrom: string;
  paymentTerms: string;
  footerNote: string;
  /** Days after the invoice date when payment is expected. */
  dueDays: number;
}

/** One match band in a saved CAT mapping */
export interface CatMatchItem {
  id: string;
  label: string;
  /** Billable weight 0–100 (% of words charged) */
  weightPercent: number;
}

export interface CatMapping {
  id: string;
  name: string;
  sourceFileName?: string;
  items: CatMatchItem[];
  createdAt: string;
  updatedAt: string;
}

export type QuoteTemplateMode = "full" | "total";

/** Quote layout linked to a CAT mapping */
export interface QuoteTemplateConfig {
  id: string;
  name: string;
  mappingId: string;
  mode: QuoteTemplateMode;
  /** Optional uploaded quote document (.xlsx, .docx, .pdf) */
  templateFile?: StoredTemplateFile | null;
  createdAt: string;
}

export interface Client {
  id: string;
  name: string;
  contacts: ClientContact[];
  currency: string;
  priceLists: PriceList[];
  invoiceTemplate: InvoiceTemplate;
  catMappings: CatMapping[];
  quoteTemplates: QuoteTemplateConfig[];
  quotes: ClientQuote[];
  /** @deprecated use quoteTemplates */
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
  /** Set when the month's payments are confirmed */
  paymentDone?: boolean;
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

/** Standalone quote saved on a client Quotes tab */
export interface ClientQuote {
  id: string;
  number: string;
  createdAt: string;
  validUntil: string;
  currency: string;
  lines: QuoteLine[];
  total: number;
  notes?: string;
  templateId: string;
  templateName: string;
  priceListId: string;
  priceListTag: string;
  sourceLang: string;
  targetLang: string;
  mode: QuoteTemplateMode;
  analysisFileName?: string;
  updatedAt: string;
}

/** Match-band counts kept so an XTM calculations file can be downloaded later. */
export interface StoredXtmLanguage {
  xtmName: string;
  quoteName: string;
  file: string;
  weightedWords: number;
  counts: Record<string, { segments: number; words: number }>;
}

export interface StoredXtmAnalysis {
  fileName: string;
  projectName: string;
  basisLabel: string;
  warnings: string[];
  languages: StoredXtmLanguage[];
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
  /** Present when the quote was built from an XTM analysis. */
  xtm?: StoredXtmAnalysis;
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

export type WorkspaceRole = "admin" | "project_manager" | "finance" | "viewer";

/** Crowdin personal access token. The organization is empty for crowdin.com. */
export interface CrowdinCredentials {
  organization: string;
  token: string;
}

export interface WorkspaceUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: WorkspaceRole;
  active: boolean;
  passwordSalt: string;
  passwordHash: string;
  crowdin?: CrowdinCredentials;
}

export interface ActivityEntry {
  id: string;
  userId: string;
  userName: string;
  at: string;
  action: string;
  detail: string;
}

/** The company and people who operate this LocTech workspace. */
export interface WorkspaceAccount {
  companyName: string;
  email: string;
  phone: string;
  /** Default sender block for new client invoices. */
  billFrom: string;
  users: WorkspaceUser[];
}

export const WORKSPACE_ROLES: { value: WorkspaceRole; label: string }[] = [
  { value: "admin", label: "Admin" },
  { value: "project_manager", label: "Project manager" },
  { value: "finance", label: "Finance" },
  { value: "viewer", label: "Viewer" },
];

export interface AppData {
  clients: Client[];
  linguists: Linguist[];
  projects: Project[];
  invoices: Invoice[];
  /** User-added quoting systems. Manual, Upload, XTM, and Crowdin are always available. */
  quotingSystems: string[];
  account: WorkspaceAccount;
  /** Who changed workspace data, newest first. */
  activity: ActivityEntry[];
}

export const BUILTIN_QUOTING_SYSTEMS = ["Manual", "Upload", "XTM", "Crowdin"] as const;

export type QuotingSystemKind = "manual" | "upload" | "xtm" | "crowdin" | "custom";

export function quotingSystemKind(name: string): QuotingSystemKind {
  const key = name.trim().toLowerCase();
  if (key === "manual") return "manual";
  if (key === "upload") return "upload";
  if (key === "xtm") return "xtm";
  if (key === "crowdin") return "crowdin";
  return "custom";
}

export const DEFAULT_ACCOUNT: WorkspaceAccount = {
  companyName: "LocTech Localization",
  email: "ops@loctech.example",
  phone: "",
  billFrom:
    "LocTech Localization\nVat ID: EU-LOC-0001\nops@loctech.example",
  users: [
    {
      id: "usr_elena",
      firstName: "Elena",
      lastName: "Varga",
      email: "elena.varga@loctech.example",
      role: "admin",
      active: true,
      passwordSalt: "loctech",
      passwordHash:
        "f60d52f292abf69041ae79d22b5b261a553703dd8679cdcc4b087f2f5888b491",
    },
    {
      id: "usr_jonas",
      firstName: "Jonas",
      lastName: "Meier",
      email: "jonas.meier@loctech.example",
      role: "project_manager",
      active: true,
      passwordSalt: "loctech",
      passwordHash:
        "f60d52f292abf69041ae79d22b5b261a553703dd8679cdcc4b087f2f5888b491",
    },
    {
      id: "usr_priya",
      firstName: "Priya",
      lastName: "Shah",
      email: "priya.shah@loctech.example",
      role: "finance",
      active: true,
      passwordSalt: "loctech",
      passwordHash:
        "f60d52f292abf69041ae79d22b5b261a553703dd8679cdcc4b087f2f5888b491",
    },
  ],
};

export const DEFAULT_INVOICE_TEMPLATE: InvoiceTemplate = {
  billFrom: DEFAULT_ACCOUNT.billFrom,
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
  { value: "smartcat", label: "Smartcat" },
  { value: "garna", label: "Garna" },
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
