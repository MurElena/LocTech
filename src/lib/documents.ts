import type {
  Assignment,
  Client,
  ClientQuote,
  Linguist,
  Project,
  Quote,
} from "./types";
import { linguistName, primaryContact } from "./types";
import { formatDate, formatMoney } from "./format";

type ClientInfo = Pick<Client, "name"> & {
  contactName?: string;
  email?: string;
  contacts?: Client["contacts"];
};

function contactLabel(client: ClientInfo | undefined) {
  if (!client) return "—";
  if (client.contacts?.length) {
    const c = client.contacts[0];
    return c.name || "—";
  }
  return client.contactName ?? "—";
}

function contactEmail(client: ClientInfo | undefined) {
  if (!client) return "—";
  if (client.contacts?.length) return client.contacts[0].email ?? "—";
  return client.email ?? "—";
}

export function buildQuoteDocument(
  project: Project,
  client: ClientInfo | undefined,
  quote: Quote,
) {
  const lines = quote.lines
    .map(
      (l) =>
        `  ${l.description.padEnd(36)} ${String(l.quantity).padStart(8)} × ${formatMoney(l.unitPrice, quote.currency).padStart(10)} = ${formatMoney(l.amount, quote.currency)}`,
    )
    .join("\n");

  return `LOC TECH — QUOTE
========================================
Quote #:     ${quote.number}
Date:        ${formatDate(quote.createdAt)}
Valid until: ${formatDate(quote.validUntil)}

Client:      ${client?.name ?? "—"}
Contact:     ${contactLabel(client)}
Email:       ${contactEmail(client)}

Project:     ${project.name}
Languages:   ${project.sourceLang} → ${project.targetLangs.join(", ")}
Word count:  ${project.wordCount.toLocaleString()}

----------------------------------------
LINE ITEMS
${lines}

----------------------------------------
TOTAL: ${formatMoney(quote.total, quote.currency)}

${quote.notes ? `Notes:\n${quote.notes}\n` : ""}
Thank you for considering LocTech.
`;
}

export function buildClientQuoteDocument(client: Client, quote: ClientQuote) {
  const contact = primaryContact(client);
  const lines = quote.lines
    .map(
      (l) =>
        `  ${l.description.padEnd(36)} ${String(l.quantity).padStart(8)} × ${formatMoney(l.unitPrice, quote.currency).padStart(10)} = ${formatMoney(l.amount, quote.currency)}`,
    )
    .join("\n");

  return `LOC TECH — QUOTE
========================================
Quote #:     ${quote.number}
Date:        ${formatDate(quote.createdAt)}
Valid until: ${formatDate(quote.validUntil)}

Client:      ${client.name}
Contact:     ${contact?.name ?? "—"}
Email:       ${contact?.email ?? "—"}

Template:    ${quote.templateName}
Price list:  ${quote.priceListTag}
Languages:   ${quote.sourceLang} → ${quote.targetLang}
Mode:        ${quote.mode === "full" ? "Full" : "Total"}
${quote.analysisFileName ? `Analysis:    ${quote.analysisFileName}\n` : ""}
----------------------------------------
LINE ITEMS
${lines}

----------------------------------------
TOTAL: ${formatMoney(quote.total, quote.currency)}

${quote.notes ? `Notes:\n${quote.notes}\n` : ""}
Thank you for considering LocTech.
`;
}

export function buildClientQuoteHtml(client: Client, quote: ClientQuote) {
  const contact = primaryContact(client);
  const rows = quote.lines
    .map(
      (l) => `<tr>
      <td>${escapeHtml(l.description)}</td>
      <td style="text-align:right">${l.quantity.toLocaleString()}</td>
      <td style="text-align:right">${formatMoney(l.unitPrice, quote.currency)}</td>
      <td style="text-align:right">${formatMoney(l.amount, quote.currency)}</td>
    </tr>`,
    )
    .join("");

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(quote.number)}</title>
  <style>
    body { font-family: Georgia, serif; color: #13201b; margin: 40px; }
    h1 { font-size: 22px; margin: 0 0 4px; }
    .meta { color: #4a5c54; font-size: 13px; margin-bottom: 24px; }
    table { width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 13px; }
    th, td { border-bottom: 1px solid #c9d5ce; padding: 8px 6px; text-align: left; }
    th { font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #4a5c54; }
    .total { font-size: 18px; font-weight: 700; margin-top: 16px; }
    @media print { body { margin: 16px; } }
  </style>
</head>
<body>
  <h1>LocTech — Quote ${escapeHtml(quote.number)}</h1>
  <div class="meta">
    <div>Date: ${escapeHtml(formatDate(quote.createdAt))} · Valid until: ${escapeHtml(formatDate(quote.validUntil))}</div>
    <div>Client: ${escapeHtml(client.name)}${contact?.name ? ` · ${escapeHtml(contact.name)}` : ""}</div>
    <div>${escapeHtml(quote.sourceLang)} → ${escapeHtml(quote.targetLang)} · ${escapeHtml(quote.priceListTag)} · ${quote.mode === "full" ? "Full mode" : "Total mode"}</div>
  </div>
  <table>
    <thead>
      <tr>
        <th>Description</th>
        <th style="text-align:right">Qty</th>
        <th style="text-align:right">Unit</th>
        <th style="text-align:right">Amount</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="total">Total: ${formatMoney(quote.total, quote.currency)}</div>
  ${quote.notes ? `<p style="margin-top:20px;white-space:pre-wrap">${escapeHtml(quote.notes)}</p>` : ""}
  <p style="margin-top:28px;color:#4a5c54;font-size:12px">Thank you for considering LocTech.</p>
</body>
</html>`;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Open printable quote HTML so the user can save as PDF from the browser. */
export function downloadClientQuotePdf(client: Client, quote: ClientQuote) {
  const html = buildClientQuoteHtml(client, quote);
  const blob = new Blob([html], { type: "text/html" });
  const url = URL.createObjectURL(blob);
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);
  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        document.body.removeChild(iframe);
        URL.revokeObjectURL(url);
      }, 1000);
    }
  };
  iframe.src = url;
}

export function buildPODocument(
  project: Project,
  client: ClientInfo | undefined,
  linguist: Linguist,
  assignment: Assignment,
) {
  const volume =
    assignment.unit === "per_word"
      ? `${assignment.words.toLocaleString()} words`
      : assignment.unit === "per_hour"
        ? `${assignment.hours} hours`
        : "flat fee";

  return `LOC TECH — PURCHASE ORDER
========================================
PO #:        ${assignment.poNumber ?? "DRAFT"}
Date:        ${formatDate(assignment.poCreatedAt ?? new Date().toISOString())}

Vendor:      ${linguistName(linguist)}
Email:       ${linguist.email}
Country:     ${linguist.country}
Payment:     ${linguist.paymentMethod}${linguist.paymentDetails ? ` (${linguist.paymentDetails})` : ""}

Client job:  ${project.name} (${client?.name ?? "—"})
Role:        ${assignment.role}
Language:    ${assignment.sourceLang} → ${assignment.targetLang}
Volume:      ${volume}
Unit rate:   ${formatMoney(assignment.unitPrice, assignment.currency)}
----------------------------------------
AMOUNT DUE:  ${formatMoney(assignment.cost, assignment.currency)}

Deadline:    ${formatDate(project.deadline)}

Please confirm receipt of this PO and delivery timeline.
`;
}
