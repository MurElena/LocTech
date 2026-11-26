"use client";

import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui";
import {
  downloadCatMatchMappingTemplate,
  parseCatMatchMappingFile,
} from "@/lib/cat-analysis";
import {
  buildClientQuoteDocument,
  downloadClientQuotePdf,
} from "@/lib/documents";
import { downloadStoredFile } from "@/lib/files";
import { downloadText, formatDate, formatMoney } from "@/lib/format";
import {
  buildQuoteLinesFromTemplate,
  quoteTotal,
} from "@/lib/quote-pricing";
import {
  LANGUAGES,
  roundMoney,
  uid,
  type Client,
  type ClientQuote,
  type QuoteLine,
} from "@/lib/types";

type AnalysisBand = { label: string; words: number };

export function ClientQuotesTab({
  draft,
  setDraft,
  onPersist,
}: {
  draft: Client;
  setDraft: (c: Client) => void;
  onPersist: (next: Client) => void;
}) {
  const [wizardOpen, setWizardOpen] = useState(false);
  const [editing, setEditing] = useState<ClientQuote | null>(null);

  const quotes = draft.quotes ?? [];
  const canCreate =
    draft.quoteTemplates.length > 0 && draft.priceLists.length > 0;

  function deleteQuote(id: string) {
    if (!confirm("Delete this quote?")) return;
    const next = {
      ...draft,
      quotes: quotes.filter((q) => q.id !== id),
    };
    setDraft(next);
    onPersist(next);
  }

  function saveQuote(quote: ClientQuote) {
    const exists = quotes.some((q) => q.id === quote.id);
    const next = {
      ...draft,
      quotes: exists
        ? quotes.map((q) => (q.id === quote.id ? quote : q))
        : [quote, ...quotes],
    };
    setDraft(next);
    onPersist(next);
    setWizardOpen(false);
    setEditing(null);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-[var(--ink-soft)]">
          Build quotes from CAT analysis, a quote template, and a price list.
        </p>
        <Button
          type="button"
          onClick={() => {
            setEditing(null);
            setWizardOpen(true);
          }}
          disabled={!canCreate}
        >
          New quote
        </Button>
      </div>

      {!draft.quoteTemplates.length ? (
        <div className="panel p-4 text-sm text-[var(--ink-soft)]">
          Create a quote template under Templates → Quotes first.
        </div>
      ) : null}
      {!draft.priceLists.length ? (
        <div className="panel p-4 text-sm text-[var(--ink-soft)]">
          Add a price list before creating quotes.
        </div>
      ) : null}

      {quotes.length === 0 ? (
        <div className="panel p-8 text-center text-[var(--ink-soft)]">
          No quotes yet.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {quotes.map((quote) => (
            <QuoteCard
              key={quote.id}
              client={draft}
              quote={quote}
              onEdit={() => {
                setEditing(quote);
                setWizardOpen(true);
              }}
              onDelete={() => deleteQuote(quote.id)}
            />
          ))}
        </div>
      )}

      {wizardOpen ? (
        <QuoteWizard
          client={draft}
          initial={editing}
          onClose={() => {
            setWizardOpen(false);
            setEditing(null);
          }}
          onSave={saveQuote}
        />
      ) : null}
    </div>
  );
}

function QuoteCard({
  client,
  quote,
  onEdit,
  onDelete,
}: {
  client: Client;
  quote: ClientQuote;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const template = client.quoteTemplates.find((t) => t.id === quote.templateId);

  function downloadOriginal() {
    if (template?.templateFile) {
      downloadStoredFile(template.templateFile);
    }
    downloadText(
      `${quote.number}.txt`,
      buildClientQuoteDocument(client, quote),
    );
  }

  return (
    <div className="panel p-5">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">{quote.number}</h3>
          <p className="mt-0.5 text-xs text-[var(--ink-soft)]">
            {quote.templateName} · {quote.mode === "full" ? "Full" : "Total"}
          </p>
        </div>
        <p className="text-lg font-semibold text-[var(--accent)]">
          {formatMoney(quote.total, quote.currency)}
        </p>
      </div>

      <dl className="space-y-1 text-sm">
        <div className="flex justify-between gap-2">
          <dt className="text-[var(--ink-soft)]">Languages</dt>
          <dd>
            {quote.sourceLang} → {quote.targetLang}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-[var(--ink-soft)]">Price list</dt>
          <dd>{quote.priceListTag}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-[var(--ink-soft)]">Lines</dt>
          <dd>{quote.lines.length}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-[var(--ink-soft)]">Created</dt>
          <dd>{formatDate(quote.createdAt)}</dd>
        </div>
      </dl>

      <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--line)] pt-3">
        <Button type="button" variant="secondary" onClick={onEdit}>
          Edit
        </Button>
        <Button type="button" variant="secondary" onClick={downloadOriginal}>
          Download
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => downloadClientQuotePdf(client, quote)}
        >
          PDF
        </Button>
        <Button type="button" variant="ghost" onClick={onDelete}>
          Delete
        </Button>
      </div>
    </div>
  );
}

function QuoteWizard({
  client,
  initial,
  onClose,
  onSave,
}: {
  client: Client;
  initial: ClientQuote | null;
  onClose: () => void;
  onSave: (quote: ClientQuote) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isEdit = Boolean(initial);
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(isEdit ? 5 : 1);

  const [analysisFileName, setAnalysisFileName] = useState(
    initial?.analysisFileName ?? "",
  );
  const [analysisBands, setAnalysisBands] = useState<AnalysisBand[]>([]);
  const [loading, setLoading] = useState(false);
  const [parseError, setParseError] = useState("");

  const [templateId, setTemplateId] = useState(
    initial?.templateId ?? client.quoteTemplates[0]?.id ?? "",
  );
  const [priceListId, setPriceListId] = useState(
    initial?.priceListId ?? client.priceLists[0]?.id ?? "",
  );
  const [sourceLang, setSourceLang] = useState(initial?.sourceLang ?? "EN");
  const [targetLang, setTargetLang] = useState(initial?.targetLang ?? "DE");
  const [lines, setLines] = useState<QuoteLine[]>(initial?.lines ?? []);
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [validUntil, setValidUntil] = useState(() => {
    if (initial?.validUntil) return initial.validUntil;
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return d.toISOString().slice(0, 10);
  });

  const template = client.quoteTemplates.find((t) => t.id === templateId);
  const mapping = client.catMappings.find((m) => m.id === template?.mappingId);
  const priceList = client.priceLists.find((p) => p.id === priceListId);

  const langOptions = useMemo(() => {
    const fromRates = new Set<string>();
    for (const r of priceList?.rates ?? []) {
      fromRates.add(r.sourceLang);
      fromRates.add(r.targetLang);
    }
    return fromRates.size
      ? [...fromRates]
      : [...LANGUAGES];
  }, [priceList]);

  const currency = lines[0]?.currency ?? client.currency ?? "EUR";
  const total = quoteTotal(lines);

  async function onFileUpload(file: File | null): Promise<AnalysisBand[]> {
    if (!file) return [];
    setLoading(true);
    setParseError("");
    try {
      const extracted = await parseCatMatchMappingFile(file);
      const bands = extracted.map((row) => ({
        label: row.label,
        words: row.words,
      }));
      setAnalysisBands(bands);
      setAnalysisFileName(file.name);
      return bands;
    } catch (err) {
      setAnalysisBands([]);
      setAnalysisFileName("");
      setParseError(
        err instanceof Error ? err.message : "Could not parse file.",
      );
      return [];
    } finally {
      setLoading(false);
    }
  }

  function rebuildLines(bandsOverride?: AnalysisBand[]) {
    if (!template || !mapping || !priceList) {
      alert("Select a template with a CAT mapping and a price list.");
      return false;
    }
    const bands =
      bandsOverride ??
      (analysisBands.length > 0
        ? analysisBands
        : mapping.items.map((item) => {
            const line = lines.find((l) =>
              l.description.startsWith(item.label),
            );
            const weight = item.weightPercent || 100;
            const billable = line?.words ?? 0;
            return {
              label: item.label,
              words: weight ? Math.round((billable * 100) / weight) : billable,
            };
          }));

    if (!bands.length) {
      alert("Upload a CAT analysis first.");
      return false;
    }

    const next = buildQuoteLinesFromTemplate({
      analysisBands: bands,
      mappingItems: mapping.items,
      mode: template.mode,
      priceList,
      serviceTag: priceList.serviceTag,
      sourceLang,
      targetLang,
      fallbackCurrency: client.currency,
    });
    setLines(next);
    return true;
  }

  function updateLine(id: string, patch: Partial<QuoteLine>) {
    setLines((prev) =>
      prev.map((line) => {
        if (line.id !== id) return line;
        const next = { ...line, ...patch };
        if (next.unit === "per_word") {
          next.quantity = next.words;
          next.amount = roundMoney(next.unitPrice * next.words);
        } else {
          next.quantity = 1;
          next.amount = roundMoney(next.unitPrice);
        }
        return next;
      }),
    );
  }

  function removeLine(id: string) {
    setLines((prev) => prev.filter((l) => l.id !== id));
  }

  function finish() {
    if (!template || !priceList) {
      return alert("Template and price list are required.");
    }
    if (!lines.length) return alert("Add at least one quote line.");
    const today = new Date().toISOString().slice(0, 10);
    onSave({
      id: initial?.id ?? uid("cq"),
      number:
        initial?.number ??
        `Q-${new Date().getFullYear()}-${String(
          Math.floor(Math.random() * 9000) + 1000,
        )}`,
      createdAt: initial?.createdAt ?? today,
      validUntil,
      currency,
      lines,
      total,
      notes: notes.trim() || undefined,
      templateId: template.id,
      templateName: template.name,
      priceListId: priceList.id,
      priceListTag: priceList.serviceTag,
      sourceLang,
      targetLang,
      mode: template.mode,
      analysisFileName: analysisFileName || initial?.analysisFileName,
      updatedAt: today,
    });
  }

  const stepLabel =
    step === 1
      ? "Upload analysis"
      : step === 2
        ? "Quote template"
        : step === 3
          ? "Price list"
          : step === 4
            ? "Preview"
            : "Edit quote";

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal max-w-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="brand-mark mb-1 text-2xl">
          {isEdit ? "Edit quote" : "New quote"}
        </h3>
        <p className="mb-4 text-sm text-[var(--ink-soft)]">
          {isEdit ? "Update lines and details." : `Step ${step} of 4 — ${stepLabel}`}
        </p>

        {step === 1 ? (
          <div className="space-y-3">
            <p className="text-sm text-[var(--ink-soft)]">
              Upload a CAT analysis (.csv / .xlsx) with match bands and word
              counts. Weights come from the quote template mapping.
            </p>
            <div className="flex flex-wrap gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.xlsx,.xls"
                className="sr-only"
                disabled={loading}
                onChange={(e) => {
                  void onFileUpload(e.target.files?.[0] ?? null);
                  e.target.value = "";
                }}
              />
              <Button
                type="button"
                variant="secondary"
                disabled={loading}
                onClick={() => fileInputRef.current?.click()}
              >
                {loading ? "Analysing…" : "Upload CAT analysis"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={downloadCatMatchMappingTemplate}
              >
                Download sample
              </Button>
            </div>
            {analysisFileName && analysisBands.length ? (
              <div className="rounded-xl border border-[var(--good)] bg-[var(--good-soft)]/50 p-3 text-sm">
                <p>
                  <strong>{analysisFileName}</strong> —{" "}
                  {analysisBands.length} bands ·{" "}
                  {analysisBands
                    .reduce((s, b) => s + b.words, 0)
                    .toLocaleString()}{" "}
                  words
                </p>
              </div>
            ) : null}
            {parseError ? (
              <p className="rounded-xl border border-[var(--rose)] bg-[var(--rose-soft)] p-3 text-sm text-[var(--rose)]">
                {parseError}
              </p>
            ) : null}
          </div>
        ) : null}

        {step === 2 ? (
          <div className="field">
            <label>Quote template</label>
            <select
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value)}
            >
              {client.quoteTemplates.map((t) => {
                const map = client.catMappings.find(
                  (m) => m.id === t.mappingId,
                );
                return (
                  <option key={t.id} value={t.id} disabled={!map}>
                    {t.name} ({t.mode === "full" ? "full" : "total"}
                    {map ? ` · ${map.name}` : " · missing mapping"})
                  </option>
                );
              })}
            </select>
            {template && mapping ? (
              <p className="mt-2 text-sm text-[var(--ink-soft)]">
                Mapping <strong>{mapping.name}</strong> ·{" "}
                {mapping.items.length} bands ·{" "}
                {template.mode === "full"
                  ? "lists each match band"
                  : "lists weighted total only"}
              </p>
            ) : (
              <p className="mt-2 text-sm text-[var(--rose)]">
                Selected template has no valid CAT mapping.
              </p>
            )}
          </div>
        ) : null}

        {step === 3 ? (
          <div className="space-y-3">
            <div className="field">
              <label>Price list</label>
              <select
                value={priceListId}
                onChange={(e) => {
                  const id = e.target.value;
                  setPriceListId(id);
                  const list = client.priceLists.find((p) => p.id === id);
                  const first = list?.rates[0];
                  if (first) {
                    setSourceLang(first.sourceLang);
                    setTargetLang(first.targetLang);
                  }
                }}
              >
                {client.priceLists.map((pl) => (
                  <option key={pl.id} value={pl.id}>
                    {pl.serviceTag} ({pl.rates.length} rates)
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="field">
                <label>Source language</label>
                <select
                  value={sourceLang}
                  onChange={(e) => setSourceLang(e.target.value)}
                >
                  {langOptions.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Target language</label>
                <select
                  value={targetLang}
                  onChange={(e) => setTargetLang(e.target.value)}
                >
                  {langOptions.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        ) : null}

        {step === 4 || step === 5 ? (
          <div className="space-y-4">
            {!isEdit ? (
              <p className="text-sm text-[var(--ink-soft)]">
                Preview and adjust lines before saving.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="field">
                  <label>Quote template</label>
                  <select
                    value={templateId}
                    onChange={(e) => setTemplateId(e.target.value)}
                  >
                    {client.quoteTemplates.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Price list</label>
                  <select
                    value={priceListId}
                    onChange={(e) => setPriceListId(e.target.value)}
                  >
                    {client.priceLists.map((pl) => (
                      <option key={pl.id} value={pl.id}>
                        {pl.serviceTag}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Source</label>
                  <select
                    value={sourceLang}
                    onChange={(e) => setSourceLang(e.target.value)}
                  >
                    {langOptions.map((l) => (
                      <option key={l}>{l}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Target</label>
                  <select
                    value={targetLang}
                    onChange={(e) => setTargetLang(e.target.value)}
                  >
                    {langOptions.map((l) => (
                      <option key={l}>{l}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      if (!analysisBands.length) {
                        fileInputRef.current?.click();
                        return;
                      }
                      rebuildLines();
                    }}
                  >
                    {analysisBands.length
                      ? "Recalculate from analysis"
                      : "Upload analysis to recalculate"}
                  </Button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,.xlsx,.xls"
                    className="sr-only"
                    onChange={async (e) => {
                      const bands = await onFileUpload(
                        e.target.files?.[0] ?? null,
                      );
                      e.target.value = "";
                      if (bands.length) rebuildLines(bands);
                    }}
                  />
                </div>
              </div>
            )}

            <div className="max-h-64 overflow-auto rounded-xl border border-[var(--line)]">
              <table className="data">
                <thead>
                  <tr>
                    <th>Description</th>
                    <th>Words</th>
                    <th>Unit price</th>
                    <th>Amount</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line) => (
                    <tr key={line.id}>
                      <td>
                        <input
                          className="w-full min-w-[140px] rounded-lg border border-[var(--line)] px-2 py-1"
                          value={line.description}
                          onChange={(e) =>
                            updateLine(line.id, {
                              description: e.target.value,
                            })
                          }
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          className="w-24 rounded-lg border border-[var(--line)] px-2 py-1"
                          value={line.words}
                          onChange={(e) =>
                            updateLine(line.id, {
                              words: Number(e.target.value) || 0,
                            })
                          }
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          step="0.001"
                          className="w-24 rounded-lg border border-[var(--line)] px-2 py-1"
                          value={line.unitPrice}
                          onChange={(e) =>
                            updateLine(line.id, {
                              unitPrice: Number(e.target.value) || 0,
                            })
                          }
                        />
                      </td>
                      <td className="font-semibold">
                        {formatMoney(line.amount, line.currency)}
                      </td>
                      <td>
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => removeLine(line.id)}
                        >
                          Remove
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="text-lg font-semibold">
              Total: {formatMoney(total, currency)}
            </p>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="field">
                <label>Valid until</label>
                <input
                  type="date"
                  value={validUntil}
                  onChange={(e) => setValidUntil(e.target.value)}
                />
              </div>
              <div className="field sm:col-span-2">
                <label>Notes</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </div>
          </div>
        ) : null}

        <div className="mt-5 flex flex-wrap gap-2">
          {step === 1 || (isEdit && step === 5) ? (
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                setStep((s) => {
                  if (s <= 1) return s;
                  return (s - 1) as 1 | 2 | 3 | 4 | 5;
                })
              }
            >
              Back
            </Button>
          )}

          {step === 1 ? (
            <Button
              type="button"
              disabled={!analysisBands.length || loading}
              onClick={() => setStep(2)}
            >
              Next
            </Button>
          ) : null}
          {step === 2 ? (
            <Button
              type="button"
              disabled={!template || !mapping}
              onClick={() => setStep(3)}
            >
              Next
            </Button>
          ) : null}
          {step === 3 ? (
            <Button
              type="button"
              disabled={!priceList}
              onClick={() => {
                if (rebuildLines()) setStep(4);
              }}
            >
              Preview
            </Button>
          ) : null}
          {step === 4 || step === 5 ? (
            <Button type="button" onClick={finish}>
              Save quote
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
