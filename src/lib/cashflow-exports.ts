import * as XLSX from "xlsx";
import type { PaymentJob } from "./billing";
import { daysInMonth, type CurrencyFlow, type IncomingItem, type MarginMonth } from "./cashflow";

function book(sheets: { name: string; rows: (string | number)[][] }[]) {
  const workbook = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const name = sheet.name.slice(0, 31);
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(sheet.rows), name);
  }
  return workbook;
}

function save(filename: string, sheets: { name: string; rows: (string | number)[][] }[]) {
  XLSX.writeFile(book(sheets), filename);
}

function invoiceRows(items: IncomingItem[]) {
  return [
    [
      "Client",
      "Invoice",
      "Projects",
      "Issued",
      "Net payment days",
      "Net payment date",
      "Currency",
      "Amount",
      "Status",
    ],
    ...items.map((item) => [
      item.client,
      item.reference,
      item.detail,
      item.issued,
      item.netDays,
      item.netPaymentDate,
      item.currency,
      item.amount,
      item.status,
    ]),
  ];
}

export function downloadInvoiceList(month: string, items: IncomingItem[]) {
  save(`Invoices_${month}.xlsx`, [
    { name: "Invoices", rows: invoiceRows(items.filter((item) => item.source === "invoice")) },
  ]);
}

export function downloadIncomingByCurrency(month: string, items: IncomingItem[]) {
  const rows = items.filter((item) => item.month === month);
  const currencies = [...new Set(rows.map((item) => item.currency))].sort();
  const summary: (string | number)[][] = [
    ["Currency", "Incoming", "Still to collect"],
    ...currencies.map((currency) => {
      const group = rows.filter((item) => item.currency === currency);
      const incoming = group.reduce((sum, item) => sum + item.amount, 0);
      const open = group
        .filter((item) => item.status !== "paid")
        .reduce((sum, item) => sum + item.amount, 0);
      return [currency, round(incoming), round(open)];
    }),
  ];
  save(`Incoming_by_currency_${month}.xlsx`, [
    { name: "By currency", rows: summary },
    {
      name: "Lines",
      rows: [
        [
          "Currency",
          "Client",
          "Reference",
          "Source",
          "Issued",
          "Net payment date",
          "Amount",
          "Status",
        ],
        ...rows.map((item) => [
          item.currency,
          item.client,
          item.reference,
          item.source === "invoice" ? "Invoice" : "Expected",
          item.issued,
          item.netPaymentDate,
          item.amount,
          item.status,
        ]),
      ],
    },
  ]);
}

export function downloadDueGantt(month: string, items: IncomingItem[]) {
  const due = items.filter((item) => item.month === month);
  const days = daysInMonth(month);
  const header = [
    "Client",
    "Reference",
    "Issued",
    "Net payment date",
    "Currency",
    "Amount",
    "Status",
    ...Array.from({ length: days }, (_, index) => String(index + 1)),
  ];
  const monthStart = `${month}-01`;
  const monthEnd = `${month}-${String(days).padStart(2, "0")}`;
  const rows = due.map((item) => {
    const marks = Array.from({ length: days }, (_, index) => {
      const day = `${month}-${String(index + 1).padStart(2, "0")}`;
      const start = item.issued < monthStart ? monthStart : item.issued;
      const end = item.netPaymentDate > monthEnd ? monthEnd : item.netPaymentDate;
      if (day < start || day > end) return "";
      return day === item.netPaymentDate ? "Due" : "—";
    });
    return [
      item.client,
      item.reference,
      item.issued,
      item.netPaymentDate,
      item.currency,
      item.amount,
      item.status,
      ...marks,
    ];
  });
  save(`Due_date_gantt_${month}.xlsx`, [
    {
      name: "Due dates",
      rows: [
        [
          "Client",
          "Reference",
          "Source",
          "Issued",
          "Net payment days",
          "Net payment date",
          "Currency",
          "Amount",
          "Status",
        ],
        ...due.map((item) => [
          item.client,
          item.reference,
          item.source === "invoice" ? "Invoice" : "Expected",
          item.issued,
          item.netDays,
          item.netPaymentDate,
          item.currency,
          item.amount,
          item.status,
        ]),
      ],
    },
    { name: "Gantt", rows: [header, ...rows] },
  ]);
}

function paymentRows(jobs: PaymentJob[]) {
  return [
    [
      "Currency",
      "Client",
      "Supplier",
      "Email",
      "Project",
      "Service",
      "Pair",
      "Amount",
      "Month",
      "Status",
      "Method",
    ],
    ...jobs.map((job) => [
      job.currency,
      job.client,
      job.supplierName,
      job.email,
      job.project,
      job.service,
      `${job.source}→${job.target}`,
      job.sum,
      job.month,
      job.done ? "Done" : "To pay",
      job.paymentMethodLabel,
    ]),
  ];
}

export function downloadPaymentsByCurrency(month: string, jobs: PaymentJob[]) {
  const rows = jobs
    .filter((job) => job.month === month)
    .sort((a, b) => a.currency.localeCompare(b.currency) || a.supplierName.localeCompare(b.supplierName));
  const currencies = [...new Set(rows.map((job) => job.currency))].sort();
  save(`Linguist_payments_by_currency_${month}.xlsx`, [
    {
      name: "By currency",
      rows: [
        ["Currency", "To pay", "Done", "Total"],
        ...currencies.map((currency) => {
          const group = rows.filter((job) => job.currency === currency);
          const open = group.filter((job) => !job.done).reduce((sum, job) => sum + job.sum, 0);
          const done = group.filter((job) => job.done).reduce((sum, job) => sum + job.sum, 0);
          return [currency, round(open), round(done), round(open + done)];
        }),
      ],
    },
    { name: "Jobs", rows: paymentRows(rows) },
  ]);
}

export function downloadPaymentsByClient(month: string, jobs: PaymentJob[]) {
  const rows = jobs
    .filter((job) => job.month === month)
    .sort(
      (a, b) =>
        a.client.localeCompare(b.client) ||
        a.currency.localeCompare(b.currency) ||
        a.supplierName.localeCompare(b.supplierName),
    );
  const groups = new Map<string, { client: string; currency: string; total: number; open: number }>();
  for (const job of rows) {
    const key = `${job.client}|${job.currency}`;
    const current = groups.get(key) ?? {
      client: job.client,
      currency: job.currency,
      total: 0,
      open: 0,
    };
    current.total += job.sum;
    if (!job.done) current.open += job.sum;
    groups.set(key, current);
  }
  save(`Linguist_payments_by_client_${month}.xlsx`, [
    {
      name: "By client",
      rows: [
        ["Client", "Currency", "To pay", "Total"],
        ...[...groups.values()]
          .sort((a, b) => a.client.localeCompare(b.client) || a.currency.localeCompare(b.currency))
          .map((group) => [group.client, group.currency, round(group.open), round(group.total)]),
      ],
    },
    { name: "Jobs", rows: paymentRows(rows) },
  ]);
}

export function downloadFlowComparison(month: string, flows: CurrencyFlow[]) {
  save(`Incoming_vs_outgoing_${month}.xlsx`, [
    {
      name: "Comparison",
      rows: [
        ["Month", "Currency", "Incoming", "Outgoing", "Net", "Still to collect", "Still to pay"],
        ...flows.map((flow) => [
          month,
          flow.currency,
          flow.incoming,
          flow.outgoing,
          flow.net,
          flow.toCollect,
          flow.toPay,
        ]),
      ],
    },
  ]);
}

export function downloadMarginTrends(months: string[], rows: MarginMonth[]) {
  const from = months[0] ?? "";
  const to = months.at(-1) ?? "";
  save(`Margin_trends_${from}_${to}.xlsx`, [
    {
      name: "Margin trends",
      rows: [
        ["Month", "Currency", "Revenue", "Linguist cost", "Margin %"],
        ...rows.map((row) => [
          row.month,
          row.currency,
          row.revenue,
          row.cost,
          row.margin == null ? "" : row.margin,
        ]),
      ],
    },
  ]);
}

function round(value: number) {
  return Math.round(value * 100) / 100;
}
