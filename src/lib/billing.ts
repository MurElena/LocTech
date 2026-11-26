import type { AppData, Assignment, PaymentMethod, Project } from "./types";
import { PAYMENT_METHODS } from "./types";

export function localIso(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** The 10th of the month after the project due date, as YYYY-MM-DD. */
export function overdueCutoff(deadline: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(deadline);
  if (!match) return null;
  const cutoff = new Date(Number(match[1]), Number(match[2]) - 1 + 1, 10);
  return localIso(cutoff);
}

/** Open work becomes overdue after that 10th (from the 11th onward). */
export function shouldMarkOverdue(deadline: string, todayIso: string) {
  const cutoff = overdueCutoff(deadline);
  if (!cutoff) return false;
  return todayIso > cutoff;
}

export function applyOpenOverdue(data: AppData, today = new Date()): AppData {
  const todayIso = localIso(today);
  let changed = false;
  const projects = data.projects.map((project) => {
    if (project.invoiceStatus !== "open") return project;
    if (project.status === "cancelled" || project.status === "quote") return project;
    if (!shouldMarkOverdue(project.deadline, todayIso)) return project;
    changed = true;
    return { ...project, invoiceStatus: "overdue" as const };
  });
  if (!changed) return data;
  return { ...data, projects };
}

export function payMonthKey(project: Pick<Project, "deadline" | "startDate">) {
  const iso = project.deadline || project.startDate || "";
  return iso.slice(0, 7);
}

/** Previous calendar month first, then older months, then the current month. */
export function orderPayMonths(keys: string[], today = new Date()) {
  const current = localIso(today).slice(0, 7);
  const previousDate = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const previous = localIso(previousDate).slice(0, 7);
  const unique = [...new Set(keys.filter(Boolean))];
  return [
    ...(unique.includes(previous) ? [previous] : []),
    ...unique.filter((key) => key < previous).sort((a, b) => b.localeCompare(a)),
    ...unique
      .filter((key) => key > previous && key < current)
      .sort((a, b) => b.localeCompare(a)),
    ...(unique.includes(current) ? [current] : []),
    ...unique.filter((key) => key > current).sort((a, b) => a.localeCompare(b)),
  ];
}

export function formatMonthLabel(key: string) {
  const [year, month] = key.split("-").map(Number);
  if (!year || !month) return key;
  return new Date(year, month - 1, 1).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
  });
}

const LANGUAGE_NAMES: Record<string, string> = {
  EN: "English",
  DE: "German",
  FR: "French",
  ES: "Spanish",
  IT: "Italian",
  NL: "Dutch",
  JA: "Japanese",
  PT: "Portuguese",
  DA: "Danish",
  FI: "Finnish",
  PL: "Polish",
  SV: "Swedish",
  NO: "Norwegian",
  ZH: "Chinese",
  KO: "Korean",
  AR: "Arabic",
  TR: "Turkish",
  CS: "Czech",
  HU: "Hungarian",
  RO: "Romanian",
  UK: "Ukrainian",
  RU: "Russian",
};

export function languageName(code: string) {
  if (!code) return "";
  return LANGUAGE_NAMES[code.toUpperCase()] ?? code;
}

export function paymentMethodLabel(method: PaymentMethod) {
  return PAYMENT_METHODS.find((item) => item.value === method)?.label ?? method;
}

export function assignmentUnitType(unit: Assignment["unit"]) {
  if (unit === "per_hour") return "Hour";
  if (unit === "flat") return "Flat";
  return "Word";
}

export function assignmentUnitCount(assignment: Assignment) {
  if (assignment.unit === "per_hour") return assignment.hours;
  if (assignment.unit === "flat") return 1;
  return assignment.words;
}

export interface PaymentJob {
  projectId: string;
  assignmentId: string;
  month: string;
  client: string;
  project: string;
  supplierName: string;
  email: string;
  service: string;
  description: string;
  source: string;
  target: string;
  unitType: string;
  unitCount: number;
  rate: number;
  sum: number;
  currency: string;
  startDate: string;
  doneDate: string;
  supplierType: string;
  paymentMethod: PaymentMethod;
  paymentMethodLabel: string;
  done: boolean;
  externalId: string;
}

export function buildPaymentJobs(data: AppData): PaymentJob[] {
  const jobs: PaymentJob[] = [];
  for (const project of data.projects) {
    if (project.status === "cancelled") continue;
    const client = data.clients.find((item) => item.id === project.clientId);
    const month = payMonthKey(project);
    if (!month) continue;
    for (const assignment of project.assignments) {
      const linguist = data.linguists.find((item) => item.id === assignment.linguistId);
      const method = linguist?.paymentMethod ?? "bank_transfer";
      jobs.push({
        projectId: project.id,
        assignmentId: assignment.id,
        month,
        client: client?.name ?? "",
        project: project.name,
        supplierName: linguist
          ? `${linguist.firstName} ${linguist.lastName}`.trim()
          : "",
        email: linguist?.email ?? "",
        service: assignment.role,
        description: project.description ?? "",
        source: languageName(assignment.sourceLang),
        target: languageName(assignment.targetLang),
        unitType: assignmentUnitType(assignment.unit),
        unitCount: assignmentUnitCount(assignment),
        rate: assignment.unitPrice,
        sum: assignment.cost,
        currency: assignment.currency,
        startDate: project.startDate,
        doneDate: project.completedAt || project.deadline,
        supplierType: "Freelancer",
        paymentMethod: method,
        paymentMethodLabel: paymentMethodLabel(method),
        done: assignment.paymentDone === true,
        externalId: assignment.id,
      });
    }
  }
  return jobs;
}
