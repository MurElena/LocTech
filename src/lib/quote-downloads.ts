import type { QuoteLine } from "./types";
import { roundMoney } from "./types";
import { deliverySentence } from "./xtm-quoting";

function money(amount: number, currency: string) {
  return `${currency} ${amount.toLocaleString("en-GB", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function pdfEscape(value: string) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)")
    .replace(/[^\x20-\x7E]/g, " ");
}

function wrapLine(value: string, width: number) {
  if (value.length <= width) return [value];
  const lines: string[] = [];
  let rest = value;
  while (rest.length > width) {
    let cut = rest.lastIndexOf(" ", width);
    if (cut < 12) cut = width;
    lines.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  if (rest) lines.push(rest);
  return lines;
}

/** Minimal PDF (Helvetica) so the quote downloads without a PDF package. */
export function buildTextPdf(lines: string[]) {
  const wrapped = lines.flatMap((line) => wrapLine(line, 95));
  const perPage = 46;
  const pages: string[][] = [];
  for (let i = 0; i < wrapped.length; i += perPage) {
    pages.push(wrapped.slice(i, i + perPage));
  }
  if (!pages.length) pages.push([""]);

  const encoder = new TextEncoder();
  const objects: { id: number; body: string }[] = [];
  const fontId = 3;
  const pageIds = pages.map((_, index) => 4 + index * 2);
  const contentIds = pages.map((_, index) => 5 + index * 2);

  objects.push({
    id: 1,
    body: "<< /Type /Catalog /Pages 2 0 R >>",
  });
  objects.push({
    id: 2,
    body: `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`,
  });
  objects.push({
    id: fontId,
    body: "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  });

  pages.forEach((pageLines, index) => {
    const commands = ["BT", "/F1 11 Tf", "48 800 Td", "15 TL"];
    for (const line of pageLines) {
      commands.push(`(${pdfEscape(line)}) Tj`, "T*");
    }
    commands.push("ET");
    const stream = commands.join("\n");
    objects.push({
      id: contentIds[index],
      body: `<< /Length ${encoder.encode(stream).length} >>\nstream\n${stream}\nendstream`,
    });
    objects.push({
      id: pageIds[index],
      body: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${contentIds[index]} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>`,
    });
  });

  objects.sort((a, b) => a.id - b.id);
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const object of objects) {
    offsets[object.id] = encoder.encode(pdf).length;
    pdf += `${object.id} 0 obj\n${object.body}\nendobj\n`;
  }
  const xrefAt = encoder.encode(pdf).length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let id = 1; id <= objects.length; id++) {
    pdf += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF`;
  return encoder.encode(pdf);
}

function downloadBytes(filename: string, bytes: Uint8Array, mime: string) {
  const blob = new Blob([bytes as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export async function downloadQuotePdf(opts: {
  filename: string;
  quoteNumber: string;
  projectName: string;
  clientName: string;
  contactName?: string;
  createdAt: string;
  lines: QuoteLine[];
  deliveryDays: number | null;
  notes?: string;
}) {
  const currency = opts.lines[0]?.currency ?? "EUR";
  const total = roundMoney(opts.lines.reduce((sum, line) => sum + line.amount, 0));
  const header = ["#", "Item", "Words", "Unit price", "Amount"].join("  ");
  const body = opts.lines.map((line, index) =>
    [
      String(index + 1).padEnd(3),
      line.description.padEnd(28).slice(0, 28),
      line.words.toLocaleString("en-GB", { maximumFractionDigits: 2 }).padStart(12),
      money(line.unitPrice, line.currency).padStart(14),
      money(line.amount, line.currency).padStart(14),
    ].join(" "),
  );
  const text = [
    `Quote ${opts.quoteNumber}`,
    `Date: ${opts.createdAt}`,
    `Client: ${opts.clientName}`,
    `To the attention of: ${opts.contactName || opts.clientName}`,
    `Project: ${opts.projectName}`,
    "",
    header,
    ...body,
    "",
    `TOTAL AMOUNT  ${money(total, currency)}`,
    opts.deliveryDays != null ? deliverySentence(opts.deliveryDays) : "",
    opts.notes ? "" : "",
    opts.notes ?? "",
  ].filter((line, index, all) => line !== "" || all[index - 1] !== "");

  downloadBytes(opts.filename, buildTextPdf(text), "application/pdf");
}
