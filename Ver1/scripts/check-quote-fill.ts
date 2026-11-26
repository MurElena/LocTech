import fs from "node:fs";
import JSZip from "jszip";
import { fillQuoteTemplate } from "../src/lib/quote-template";

async function main() {
  const template = fs.readFileSync("public/templates/Quote_example.xlsx");
  const filled = await fillQuoteTemplate(template, {
    quoteNumber: "Q-2026-1001",
    projectName: "Autumn Catalog",
    clientName: "Acme Medical",
    contactName: "Sarah Chen",
    contactDetails: "sarah.chen@acmemedical.com",
    userName: "Elena Varga",
    currency: "EUR",
    createdAt: "2026-11-26",
    deliveryDays: 9,
    lines: [
      { service: "MTPE", language: "EN-DE", quantity: 9087.54, unitPrice: 0.12 },
      { service: "Translation", language: "EN-FR", quantity: 1200, unitPrice: 0.18 },
    ],
  });

  const zip = await JSZip.loadAsync(filled);
  const sheet = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
  const shared = await zip.file("xl/sharedStrings.xml")!.async("string");
  const drawing = await zip.file("xl/drawings/drawing1.xml")!.async("string");

  function cell(ref: string) {
    const match = sheet.match(new RegExp(`<c r="${ref}"[\\s\\S]*?</c>`));
    return match?.[0] ?? "";
  }
  function text(ref: string) {
    return cell(ref).replace(/<[^>]+>/g, "");
  }
  function formula(ref: string) {
    return cell(ref).match(/<f>([^<]*)<\/f>/)?.[1] ?? "";
  }

  const checks = {
    title: text("A5") === "Quote Q-2026-1001",
    date: text("B7") === "46352",
    attention: text("A9").includes("Sarah Chen"),
    prepared: text("I9").includes("Elena Varga"),
    client: text("A12") === "Acme Medical",
    contacts: text("A13").includes("sarah.chen"),
    project: text("A20") === "Autumn Catalog",
    line1: text("B23") === "MTPE - EN-DE",
    units: text("H23") === "9087.54",
    rate: text("I23") === "0.12",
    perItem: formula("J23") === "H23*I23",
    subtotal: formula("K23") === "J23",
    line2: text("B24") === "Translation - EN-FR",
    perItem2: formula("J24") === "H24*I24",
    total: formula("K25") === "SUM(K23:K24)",
    delivery: text("A29").includes("9 working days"),
    branded: shared.includes("Custom.MT"),
    noPlaceholder: !sheet.includes("&lt;units&gt;") && !text("B23").includes("<"),
    logo: drawing.includes(">0</"),
  };
  console.log(checks);
  const failed = Object.entries(checks).filter(([, value]) => !value);
  if (failed.length) {
    console.error("FAILED", failed.map(([key]) => key).join(", "));
    process.exit(1);
  }
}

main();
