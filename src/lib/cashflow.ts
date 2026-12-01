import { buildPaymentJobs, localIso, payMonthKey, type PaymentJob } from "./billing";
import type { AppData, Client, InvoiceBillingStatus, InvoiceTemplate } from "./types";

export interface IncomingItem {
  id: string;
  source: "invoice" | "expected";
  clientId: string;
  client: string;
  reference: string;
  detail: string;
  issued: string;
  netDays: number;
  netPaymentDate: string;
  currency: string;
  amount: number;
  status: InvoiceBillingStatus;
  month: string;
}

export interface CurrencyFlow {
  currency: string;
  incoming: number;
  outgoing: number;
  net: number;
  toCollect: number;
  toPay: number;
}

export interface MarginMonth {
  month: string;
  currency: string;
  revenue: number;
  cost: number;
  margin: number | null;
}

export function netPaymentDays(client?: Pick<Client, "invoiceTemplate"> | null) {
  const days = client?.invoiceTemplate?.dueDays;
  if (typeof days === "number" && Number.isFinite(days) && days >= 0) return days;
  return 30;
}

export function withNetPaymentDays(
  template: InvoiceTemplate,
  days: number,
): InvoiceTemplate {
  const netDays = Math.max(0, Math.round(days) || 0);
  const paymentTerms = /^net\s+\d+\b/i.test(template.paymentTerms)
    ? `Net ${netDays}`
    : template.paymentTerms;
  return { ...template, dueDays: netDays, paymentTerms };
}

export function addIsoDays(iso: string, days: number) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return "";
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  date.setDate(date.getDate() + days);
  return localIso(date);
}

export function isoDayDiff(from: string, to: string) {
  const start = /^(\d{4})-(\d{2})-(\d{2})/.exec(from);
  const end = /^(\d{4})-(\d{2})-(\d{2})/.exec(to);
  if (!start || !end) return 0;
  const a = new Date(Number(start[1]), Number(start[2]) - 1, Number(start[3]));
  const b = new Date(Number(end[1]), Number(end[2]) - 1, Number(end[3]));
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

export function monthKey(iso: string) {
  return iso.slice(0, 7);
}

export function shiftMonth(key: string, delta: number) {
  const [year, month] = key.split("-").map(Number);
  if (!year || !month) return key;
  return localIso(new Date(year, month - 1 + delta, 1)).slice(0, 7);
}

export function monthsEnding(end: string, count: number) {
  const size = Math.max(1, count);
  const months: string[] = [];
  for (let index = size - 1; index >= 0; index -= 1) {
    months.push(shiftMonth(end, -index));
  }
  return months;
}

export function daysInMonth(key: string) {
  const [year, month] = key.split("-").map(Number);
  if (!year || !month) return 30;
  return new Date(year, month, 0).getDate();
}

export function dayOfMonth(iso: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return match ? Number(match[3]) : 1;
}

function dateOnly(iso: string) {
  return iso.slice(0, 10);
}

function invoiceStatus(
  data: AppData,
  projectIds: string[],
): InvoiceBillingStatus {
  const projects = projectIds
    .map((id) => data.projects.find((project) => project.id === id))
    .filter((project) => project != null);
  if (!projects.length) return "invoiced";
  if (projects.every((project) => project.invoiceStatus === "paid")) return "paid";
  if (projects.some((project) => project.invoiceStatus === "overdue")) return "overdue";
  if (projects.some((project) => project.invoiceStatus === "invoiced")) return "invoiced";
  return "open";
}

export function incomingItems(data: AppData): IncomingItem[] {
  const items: IncomingItem[] = [];
  const covered = new Set<string>();

  for (const invoice of data.invoices) {
    const client = data.clients.find((item) => item.id === invoice.clientId);
    const issued = dateOnly(invoice.createdAt);
    const netPaymentDate = dateOnly(invoice.dueDate) || addIsoDays(issued, netPaymentDays(client));
    for (const line of invoice.lines) covered.add(line.projectId);
    const projectNames = invoice.lines
      .map((line) => data.projects.find((project) => project.id === line.projectId)?.name)
      .filter(Boolean)
      .join(", ");
    items.push({
      id: invoice.id,
      source: "invoice",
      clientId: invoice.clientId,
      client: client?.name ?? "",
      reference: invoice.number,
      detail: projectNames || invoice.lines.map((line) => line.description).join(", "),
      issued,
      netDays: isoDayDiff(issued, netPaymentDate) || netPaymentDays(client),
      netPaymentDate,
      currency: invoice.currency,
      amount: invoice.total,
      status: invoiceStatus(
        data,
        invoice.lines.map((line) => line.projectId),
      ),
      month: monthKey(netPaymentDate),
    });
  }

  for (const project of data.projects) {
    if (project.status === "cancelled" || project.status === "quote") continue;
    if (covered.has(project.id) || project.invoiceId) continue;
    if (!project.revenue) continue;
    const client = data.clients.find((item) => item.id === project.clientId);
    const issued = dateOnly(project.completedAt || project.deadline || project.startDate);
    if (!issued) continue;
    const days = netPaymentDays(client);
    const netPaymentDate = addIsoDays(issued, days);
    items.push({
      id: project.id,
      source: "expected",
      clientId: project.clientId,
      client: client?.name ?? "",
      reference: project.name,
      detail: "Not invoiced yet",
      issued,
      netDays: days,
      netPaymentDate,
      currency: project.currency,
      amount: project.revenue,
      status: project.invoiceStatus,
      month: monthKey(netPaymentDate),
    });
  }

  return items.sort((a, b) => a.netPaymentDate.localeCompare(b.netPaymentDate));
}

export function outgoingJobs(data: AppData): PaymentJob[] {
  return buildPaymentJobs(data);
}

export function flowsForMonth(
  incoming: IncomingItem[],
  outgoing: PaymentJob[],
  month: string,
): CurrencyFlow[] {
  const currencies = new Set<string>();
  const map = new Map<string, CurrencyFlow>();
  function row(currency: string) {
    const current = map.get(currency);
    if (current) return current;
    const created: CurrencyFlow = {
      currency,
      incoming: 0,
      outgoing: 0,
      net: 0,
      toCollect: 0,
      toPay: 0,
    };
    map.set(currency, created);
    currencies.add(currency);
    return created;
  }
  for (const item of incoming) {
    if (item.month !== month) continue;
    const flow = row(item.currency || "EUR");
    flow.incoming += item.amount;
    if (item.status !== "paid") flow.toCollect += item.amount;
  }
  for (const job of outgoing) {
    if (job.month !== month) continue;
    const flow = row(job.currency || "EUR");
    flow.outgoing += job.sum;
    if (!job.done) flow.toPay += job.sum;
  }
  return [...map.values()]
    .map((flow) => ({
      ...flow,
      incoming: round(flow.incoming),
      outgoing: round(flow.outgoing),
      net: round(flow.incoming - flow.outgoing),
      toCollect: round(flow.toCollect),
      toPay: round(flow.toPay),
    }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

export function marginSeries(data: AppData, months: string[]): MarginMonth[] {
  const revenue = new Map<string, number>();
  const cost = new Map<string, number>();
  const wanted = new Set(months);
  for (const project of data.projects) {
    if (project.status === "cancelled" || project.status === "quote") continue;
    const month = payMonthKey(project);
    if (!wanted.has(month)) continue;
    const currency = project.currency || "EUR";
    const revKey = `${month}|${currency}`;
    revenue.set(revKey, (revenue.get(revKey) ?? 0) + project.revenue);
    for (const assignment of project.assignments) {
      const costCurrency = assignment.currency || currency;
      const costKey = `${month}|${costCurrency}`;
      cost.set(costKey, (cost.get(costKey) ?? 0) + assignment.cost);
    }
  }
  const keys = new Set([...revenue.keys(), ...cost.keys()]);
  const rows: MarginMonth[] = [];
  for (const month of months) {
    const currencies = [...keys]
      .filter((key) => key.startsWith(`${month}|`))
      .map((key) => key.split("|")[1])
      .sort();
    for (const currency of currencies) {
      const rev = round(revenue.get(`${month}|${currency}`) ?? 0);
      const spent = round(cost.get(`${month}|${currency}`) ?? 0);
      rows.push({
        month,
        currency,
        revenue: rev,
        cost: spent,
        margin: rev > 0 ? round(((rev - spent) / rev) * 100) : null,
      });
    }
  }
  return rows;
}

export function latestCashMonth(data: AppData) {
  const incoming = incomingItems(data).map((item) => item.month);
  const outgoing = outgoingJobs(data).map((job) => job.month);
  const margins = data.projects
    .filter((project) => project.status !== "cancelled" && project.status !== "quote")
    .map((project) => payMonthKey(project));
  const months = [...incoming, ...outgoing, ...margins].filter(Boolean).sort();
  return months.at(-1) ?? localIso().slice(0, 7);
}

export function trackedByCurrency(data: AppData) {
  const revenue = new Map<string, number>();
  const cost = new Map<string, number>();
  for (const project of data.projects) {
    if (project.status !== "ongoing" && project.status !== "completed") continue;
    const currency = project.currency || "EUR";
    revenue.set(currency, (revenue.get(currency) ?? 0) + project.revenue);
    for (const assignment of project.assignments) {
      const costCurrency = assignment.currency || currency;
      cost.set(costCurrency, (cost.get(costCurrency) ?? 0) + assignment.cost);
    }
  }
  const currencies = [...new Set([...revenue.keys(), ...cost.keys()])].sort();
  return currencies.map((currency) => {
    const rev = round(revenue.get(currency) ?? 0);
    const spent = round(cost.get(currency) ?? 0);
    return {
      currency,
      revenue: rev,
      cost: spent,
      margin: rev > 0 ? round(((rev - spent) / rev) * 100) : 0,
    };
  });
}

function round(value: number) {
  return Math.round(value * 100) / 100;
}
