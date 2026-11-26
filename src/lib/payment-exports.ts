import * as XLSX from "xlsx";
import type { PaymentJob } from "./billing";
import type { PaymentMethod } from "./types";

function excelDate(iso: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return "";
  return `${match[3]}.${match[2]}.${match[1].slice(2)}`;
}

function purpose(job: PaymentJob) {
  return `${job.client} - ${job.project} - ${job.service} ${job.source}-${job.target}`;
}

/** PayPal and Garna tabs: email, sum, payment_purpose */
function simpleRows(jobs: PaymentJob[]) {
  return [
    ["email", "sum", "payment_purpose"],
    ...jobs.map((job) => [job.email, job.sum, purpose(job)]),
  ];
}

/** Smartcat tab column order */
function smartcatRows(jobs: PaymentJob[]) {
  return [
    [
      "Contact email",
      "Supplier name",
      "Service",
      "Description",
      "Source language",
      "Target language",
      "Unit type",
      "Unit count",
      "Rate per unit",
      "Sum",
      "Currency",
      "Start date",
      "Done date",
      "External ID",
      "Supplier type",
    ],
    ...jobs.map((job) => [
      job.email,
      job.supplierName,
      job.service,
      job.description,
      job.source,
      job.target,
      job.unitType,
      job.unitCount,
      job.rate,
      job.sum,
      job.currency,
      excelDate(job.startDate),
      excelDate(job.doneDate),
      job.externalId,
      job.supplierType,
    ]),
  ];
}

/** Jobs to Pay tab, used for methods that have no dedicated sheet */
function jobsToPayRows(jobs: PaymentJob[]) {
  return [
    [
      "Client",
      "Project",
      "Supplier name",
      "Supplier email",
      "Service",
      "Description",
      "Source language",
      "Target language",
      "Unit type",
      "Unit count",
      "Rate per unit",
      "Sum",
      "Currency",
      "Start date",
      "Done date",
      "",
      "Supplier type",
      "Payment Method",
      "Status",
    ],
    ...jobs.map((job) => [
      job.client,
      job.project,
      job.supplierName,
      job.email,
      job.service,
      job.description,
      job.source,
      job.target,
      job.unitType,
      job.unitCount,
      job.rate,
      job.sum,
      job.currency,
      excelDate(job.startDate),
      excelDate(job.doneDate),
      "",
      job.supplierType,
      job.paymentMethodLabel,
      job.done ? "Done" : "",
    ]),
  ];
}

export function paymentSheetName(method: PaymentMethod) {
  if (method === "paypal") return "Paypal";
  if (method === "garna") return "Garna";
  if (method === "smartcat") return "Smartcat";
  return "Jobs to Pay";
}

export function paymentWorkbook(method: PaymentMethod, jobs: PaymentJob[]) {
  const rows =
    method === "paypal" || method === "garna"
      ? simpleRows(jobs)
      : method === "smartcat"
        ? smartcatRows(jobs)
        : jobsToPayRows(jobs);
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, paymentSheetName(method));
  return book;
}

export function downloadPaymentWorkbook(
  method: PaymentMethod,
  jobs: PaymentJob[],
  filename: string,
) {
  XLSX.writeFile(paymentWorkbook(method, jobs), filename);
}
