import type {
  Assignment,
  Client,
  Linguist,
  Project,
  Quote,
} from "./types";
import { linguistName } from "./types";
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
