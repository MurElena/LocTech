import {
  Document,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import ExcelJS from "exceljs";

export const runtime = "nodejs";

const RED = "FF0000";

const PLACEHOLDERS = [
  ["{{ClientName}}", "Client the quote is for"],
  ["{{ProjectName}}", "Project name"],
  ["{{QuoteNumber}}", "Quote number"],
  ["{{Date}}", "Quote date"],
  ["{{ValidUntil}}", "Quote valid until"],
  ["{{Currency}}", "Currency code"],
  ["{{LineDescription}}", "Line description. Repeat this row per language."],
  ["{{Service}}", "Service, such as Translation or MTPE"],
  ["{{SourceLanguage}}", "Source language"],
  ["{{TargetLanguage}}", "Target language"],
  ["{{Words}}", "Word or unit count"],
  ["{{UnitPrice}}", "Rate"],
  ["{{LineAmount}}", "Line amount"],
  ["{{Total}}", "Quote total"],
  ["{{Notes}}", "Notes"],
] as const;

function redRun(text: string) {
  return new TextRun({ text, color: RED, bold: true });
}

function labelRun(text: string) {
  return new TextRun({ text });
}

function cell(text: string, red = false) {
  return new TableCell({
    width: { size: 1800, type: WidthType.DXA },
    children: [
      new Paragraph({
        children: [red ? redRun(text) : labelRun(text)],
      }),
    ],
  });
}

async function buildDocx() {
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            children: [new TextRun({ text: "LocTech quote template", bold: true, size: 32 })],
          }),
          new Paragraph({
            spacing: { before: 200, after: 200 },
            children: [
              labelRun(
                "Text in red is a placeholder. Keep the braces, change the layout around them for the client, then upload this file on the client's quote template.",
              ),
            ],
          }),
          new Paragraph({ children: [labelRun("Client: "), redRun("{{ClientName}}")] }),
          new Paragraph({ children: [labelRun("Project: "), redRun("{{ProjectName}}")] }),
          new Paragraph({ children: [labelRun("Quote number: "), redRun("{{QuoteNumber}}")] }),
          new Paragraph({ children: [labelRun("Date: "), redRun("{{Date}}")] }),
          new Paragraph({ children: [labelRun("Valid until: "), redRun("{{ValidUntil}}")] }),
          new Paragraph({ children: [labelRun("Currency: "), redRun("{{Currency}}")] }),
          new Paragraph({ spacing: { before: 300 }, children: [labelRun("Lines")] }),
          new Table({
            rows: [
              new TableRow({
                children: [
                  "{{LineDescription}}",
                  "{{Service}}",
                  "{{SourceLanguage}}",
                  "{{TargetLanguage}}",
                  "{{Words}}",
                  "{{UnitPrice}}",
                  "{{LineAmount}}",
                ].map((value, index) =>
                  cell(
                    index === 0
                      ? "Description"
                      : ["Service", "Source", "Target", "Words", "Unit price", "Amount"][
                          index - 1
                        ],
                  ),
                ),
              }),
              new TableRow({
                children: [
                  "{{LineDescription}}",
                  "{{Service}}",
                  "{{SourceLanguage}}",
                  "{{TargetLanguage}}",
                  "{{Words}}",
                  "{{UnitPrice}}",
                  "{{LineAmount}}",
                ].map((value) => cell(value, true)),
              }),
            ],
          }),
          new Paragraph({
            spacing: { before: 300 },
            children: [labelRun("Total: "), redRun("{{Total}}")],
          }),
          new Paragraph({ children: [labelRun("Notes: "), redRun("{{Notes}}")] }),
          new Paragraph({
            spacing: { before: 400 },
            children: [labelRun("Placeholders")],
          }),
          ...PLACEHOLDERS.map(
            ([token, meaning]) =>
              new Paragraph({
                children: [redRun(token), labelRun(`  ${meaning}`)],
              }),
          ),
        ],
      },
    ],
  });
  return Packer.toBuffer(doc);
}

function paint(cell: ExcelJS.Cell, value: string, red = false) {
  cell.value = value;
  cell.font = red
    ? { color: { argb: `FF${RED}` }, bold: true, name: "Calibri" }
    : { name: "Calibri", color: { argb: "FF1F2933" } };
}

async function buildXlsx() {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet("Quote");
  sheet.columns = [
    { width: 28 },
    { width: 36 },
    { width: 22 },
    { width: 22 },
    { width: 16 },
    { width: 16 },
    { width: 18 },
  ];

  paint(sheet.getCell("A1"), "LocTech quote template");
  sheet.getCell("A1").font = { bold: true, size: 16, name: "Calibri" };
  sheet.mergeCells("A2:G2");
  paint(
    sheet.getCell("A2"),
    "Text in red is a placeholder. Keep the braces, change the layout for the client, then upload this file on the client's quote template.",
  );

  const fields: [string, string][] = [
    ["Client", "{{ClientName}}"],
    ["Project", "{{ProjectName}}"],
    ["Quote number", "{{QuoteNumber}}"],
    ["Date", "{{Date}}"],
    ["Valid until", "{{ValidUntil}}"],
    ["Currency", "{{Currency}}"],
  ];
  fields.forEach(([label, token], index) => {
    const row = 4 + index;
    paint(sheet.getCell(`A${row}`), label);
    paint(sheet.getCell(`B${row}`), token, true);
  });

  const headers = [
    "Description",
    "Service",
    "Source",
    "Target",
    "Words",
    "Unit price",
    "Amount",
  ];
  const tokens = [
    "{{LineDescription}}",
    "{{Service}}",
    "{{SourceLanguage}}",
    "{{TargetLanguage}}",
    "{{Words}}",
    "{{UnitPrice}}",
    "{{LineAmount}}",
  ];
  headers.forEach((header, index) => {
    paint(sheet.getCell(12, index + 1), header);
    sheet.getCell(12, index + 1).font = { bold: true, name: "Calibri" };
    paint(sheet.getCell(13, index + 1), tokens[index], true);
  });

  paint(sheet.getCell("A15"), "Total");
  paint(sheet.getCell("B15"), "{{Total}}", true);
  paint(sheet.getCell("A16"), "Notes");
  paint(sheet.getCell("B16"), "{{Notes}}", true);

  paint(sheet.getCell("A18"), "Placeholder");
  paint(sheet.getCell("B18"), "Meaning");
  sheet.getCell("A18").font = { bold: true, name: "Calibri" };
  sheet.getCell("B18").font = { bold: true, name: "Calibri" };
  PLACEHOLDERS.forEach(([token, meaning], index) => {
    paint(sheet.getCell(19 + index, 1), token, true);
    paint(sheet.getCell(19 + index, 2), meaning);
  });

  const buffer = await book.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export async function GET(request: Request) {
  const format = new URL(request.url).searchParams.get("format");
  if (format === "xlsx") {
    const body = await buildXlsx();
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition":
          'attachment; filename="LocTech-quote-template.xlsx"',
      },
    });
  }
  if (format === "docx") {
    const body = await buildDocx();
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition":
          'attachment; filename="LocTech-quote-template.docx"',
      },
    });
  }
  return Response.json({ error: "Use format=xlsx or format=docx" }, { status: 400 });
}
