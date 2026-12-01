import * as XLSX from "xlsx";
import { unlinkSync } from "node:fs";
import { seedData } from "../src/lib/seed";
import {
  downloadDueGantt,
  downloadFlowComparison,
  downloadIncomingByCurrency,
  downloadInvoiceList,
  downloadMarginTrends,
  downloadPaymentsByClient,
  downloadPaymentsByCurrency,
} from "../src/lib/cashflow-exports";
import {
  flowsForMonth,
  incomingItems,
  marginSeries,
  monthsEnding,
  outgoingJobs,
} from "../src/lib/cashflow";

const incoming = incomingItems(seedData);
const outgoing = outgoingJobs(seedData);
const invoice = incoming.find((item) => item.reference === "INV-2026-0042");
const july = flowsForMonth(incoming, outgoing, "2026-07");
const margins = marginSeries(seedData, monthsEnding("2026-10", 8));
const june = margins.find((row) => row.month === "2026-06" && row.currency === "EUR");

const checks = {
  invoiceDue: invoice?.netPaymentDate === "2026-07-14",
  invoiceAmount: invoice?.amount === 1470,
  invoiceMonth: invoice?.month === "2026-07",
  julyIncoming: july.find((row) => row.currency === "EUR")?.incoming === 1470,
  juneRevenue: june?.revenue === 1470,
  juneCost: june?.cost === 882,
  hasWindow: monthsEnding("2026-10", 6)[0] === "2026-05",
};

const files = [
  "Invoices_2026-07.xlsx",
  "Incoming_by_currency_2026-07.xlsx",
  "Due_date_gantt_2026-07.xlsx",
  "Linguist_payments_by_currency_2026-06.xlsx",
  "Linguist_payments_by_client_2026-06.xlsx",
  "Incoming_vs_outgoing_2026-07.xlsx",
  "Margin_trends_2026-05_2026-10.xlsx",
];

downloadInvoiceList(
  "2026-07",
  incoming.filter((item) => item.source === "invoice" && item.month === "2026-07"),
);
downloadIncomingByCurrency("2026-07", incoming);
downloadDueGantt("2026-07", incoming);
downloadPaymentsByCurrency(
  "2026-06",
  outgoing.filter((job) => job.month === "2026-06"),
);
downloadPaymentsByClient(
  "2026-06",
  outgoing.filter((job) => job.month === "2026-06"),
);
downloadFlowComparison("2026-07", july);
downloadMarginTrends(monthsEnding("2026-10", 6), margins.filter((row) => row.month >= "2026-05"));

const invoiceBook = XLSX.readFile("Invoices_2026-07.xlsx");
const invoiceSheet = XLSX.utils.sheet_to_json<Record<string, string | number>>(
  invoiceBook.Sheets.Invoices,
);
const ganttBook = XLSX.readFile("Due_date_gantt_2026-07.xlsx");
const compareBook = XLSX.readFile("Incoming_vs_outgoing_2026-07.xlsx");
const compareSheet = XLSX.utils.sheet_to_json<Record<string, string | number>>(
  compareBook.Sheets.Comparison,
);

checks.workbookInvoice = invoiceSheet[0]?.Invoice === "INV-2026-0042";
checks.workbookDue = invoiceSheet[0]?.["Net payment date"] === "2026-07-14";
checks.ganttSheet = ganttBook.SheetNames.includes("Gantt");
checks.compareNet = compareSheet[0]?.Net === 1470;
checks.files = files.every((file) => {
  XLSX.readFile(file);
  return true;
});

console.log(checks);
for (const file of files) unlinkSync(file);
if (Object.values(checks).some((ok) => !ok)) {
  console.log({ invoice, july, june, invoiceSheet, compareSheet });
  process.exit(1);
}
