"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { Button, PageHeader, Tag } from "@/components/ui";
import {
  downloadCatAnalysisTemplate,
  parseCatAnalysisFile,
} from "@/lib/cat-analysis";
import { downloadStoredFile, formatFileSize } from "@/lib/files";
import { formatMoney } from "@/lib/format";
import {
  buildQuoteLineFromAnalysis,
  clientCurrency,
  quoteTotal,
} from "@/lib/quote-pricing";
import { newProjectDraft, useStore } from "@/lib/store";
import {
  DEFAULT_INVOICE_TEMPLATE,
  LANGUAGES,
  PROJECT_STATUSES,
  uid,
  type Quote,
  type QuoteLine,
} from "@/lib/types";
import { buildQuoteDocument } from "@/lib/documents";
import { downloadText } from "@/lib/format";

function NewProjectForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data, upsertProject, upsertClient, getClient } = useStore();
  const presetClient = searchParams.get("client") ?? data.clients[0]?.id ?? "";
  const [step, setStep] = useState<1 | 2>(1);
  const [clientMode, setClientMode] = useState<"existing" | "new">("existing");
  const [newClientName, setNewClientName] = useState("");
  const [draft, setDraft] = useState(() => newProjectDraft(presetClient));
  const [serviceTag, setServiceTag] = useState("");
  const [quoteLines, setQuoteLines] = useState<QuoteLine[]>([]);
  const [quoteNotes, setQuoteNotes] = useState("");
  const [templateId, setTemplateId] = useState<"default" | "uploaded">("default");
  const [catFileName, setCatFileName] = useState("");

  const client =
    clientMode === "existing"
      ? getClient(draft.clientId)
      : undefined;
  const priceLists = client?.priceLists ?? [];

  const activePriceList = useMemo(
    () => priceLists.find((p) => p.serviceTag === serviceTag),
    [priceLists, serviceTag],
  );

  const currency = clientCurrency(client, quoteLines);
  const total = quoteTotal(quoteLines);

  function ensureClientId() {
    if (clientMode === "new") {
      if (!newClientName.trim()) {
        alert("Enter a client name.");
        return null;
      }
      const id = uid("cli");
      upsertClient({
        id,
        name: newClientName.trim(),
        contacts: [],
        currency: "EUR",
        priceLists: [],
        invoiceTemplate: { ...DEFAULT_INVOICE_TEMPLATE },
        quoteTemplateFile: null,
        invoiceTemplateFile: null,
      });
      setDraft((d) => ({ ...d, clientId: id }));
      return id;
    }
    if (!draft.clientId) {
      alert("Select a client.");
      return null;
    }
    return draft.clientId;
  }

  function goToQuoteStep() {
    if (!draft.name.trim()) return alert("Enter a project name.");
    const id = ensureClientId();
    if (!id) return;
    const c = getClient(id) ?? client;
    const firstTag = c?.priceLists[0]?.serviceTag ?? "Translation";
    setServiceTag((prev) => prev || firstTag);
    setStep(2);
  }

  async function onCatUpload(file: File | null) {
    if (!file) return;
    const c = getClient(draft.clientId);
    const list =
      c?.priceLists.find((p) => p.serviceTag === serviceTag) ??
      c?.priceLists[0];
    if (!serviceTag && list) setServiceTag(list.serviceTag);
    const tag = serviceTag || list?.serviceTag || "Translation";

    try {
      const pairs = await parseCatAnalysisFile(file);
      const lines = pairs.map((pair) =>
        buildQuoteLineFromAnalysis({
          serviceTag: tag,
          sourceLang: pair.sourceLang,
          targetLang: pair.targetLang,
          words: pair.words,
          priceList: c?.priceLists.find((p) => p.serviceTag === tag) ?? list,
          fallbackCurrency: c?.currency,
        }),
      );
      setQuoteLines(lines);
      setCatFileName(file.name);
      setDraft((d) => ({
        ...d,
        sourceLang: pairs[0]?.sourceLang ?? d.sourceLang,
        targetLangs: [...new Set(pairs.map((p) => p.targetLang))],
        wordCount: pairs.reduce((s, p) => s + p.words, 0),
      }));
    } catch (err) {
      alert(err instanceof Error ? err.message : "Could not parse analysis.");
    }
  }

  function rebuildLinesForService(tag: string) {
    setServiceTag(tag);
    const c = getClient(draft.clientId);
    const list = c?.priceLists.find((p) => p.serviceTag === tag);
    setQuoteLines((prev) =>
      prev.map((line) =>
        buildQuoteLineFromAnalysis({
          serviceTag: tag,
          sourceLang: line.sourceLang,
          targetLang: line.targetLang,
          words: line.words,
          priceList: list,
          fallbackCurrency: c?.currency ?? line.currency,
        }),
      ),
    );
  }

  function addManualLine() {
    const c = getClient(draft.clientId);
    const list = c?.priceLists.find((p) => p.serviceTag === serviceTag);
    const target = draft.targetLangs[0] ?? "DE";
    setQuoteLines((prev) => [
      ...prev,
      buildQuoteLineFromAnalysis({
        serviceTag: serviceTag || "Translation",
        sourceLang: draft.sourceLang || "EN",
        targetLang: target,
        words: 1000,
        priceList: list,
        fallbackCurrency: c?.currency,
      }),
    ]);
  }

  function createProject() {
    const id = ensureClientId();
    if (!id) return;
    if (!draft.name.trim()) return alert("Enter a project name.");

    const today = new Date();
    const valid = new Date(today);
    valid.setDate(valid.getDate() + 14);
    const c = getClient(id);
    const quoteCurrency = clientCurrency(c, quoteLines);
    const quoteTotalAmount = quoteTotal(quoteLines);

    const quote: Quote | null =
      quoteLines.length > 0
        ? {
            id: uid("q"),
            number: `Q-${today.getFullYear()}-${String(
              Math.floor(Math.random() * 9000) + 1000,
            )}`,
            createdAt: today.toISOString().slice(0, 10),
            validUntil: valid.toISOString().slice(0, 10),
            currency: quoteCurrency,
            lines: quoteLines,
            total: quoteTotalAmount,
            notes: quoteNotes || undefined,
            templateName:
              templateId === "uploaded" && c?.quoteTemplateFile
                ? c.quoteTemplateFile.name
                : "LocTech default",
          }
        : null;

    const targets =
      draft.targetLangs.length > 0
        ? draft.targetLangs
        : [...new Set(quoteLines.map((l) => l.targetLang))];

    const project = {
      ...draft,
      clientId: id,
      targetLangs: targets.length ? targets : ["DE"],
      wordCount:
        draft.wordCount ||
        quoteLines.reduce((s, l) => s + l.words, 0),
      revenue: quote?.total ?? 0,
      currency: quote?.currency ?? c?.currency ?? "EUR",
      quotes: quote ? [quote] : [],
      status: quote ? ("quote" as const) : draft.status,
    };

    upsertProject(project);

    if (quote) {
      if (templateId === "uploaded" && c?.quoteTemplateFile) {
        downloadStoredFile(c.quoteTemplateFile);
      }
      downloadText(
        `${quote.number}.txt`,
        buildQuoteDocument(project, c, quote),
      );
    }

    router.push(`/projects/${project.id}`);
  }

  return (
    <div>
      <PageHeader
        eyebrow="Projects"
        title="New project"
        description={
          step === 1
            ? "Step 1 — Project info"
            : "Step 2 — Quote from client price lists & CAT analysis"
        }
      />

      <div className="mb-5 flex gap-2">
        <span
          className={`rounded-xl px-3 py-1.5 text-sm font-semibold ${
            step === 1
              ? "bg-[var(--accent)] !text-white"
              : "bg-white text-[var(--ink-soft)]"
          }`}
        >
          1. Info
        </span>
        <span
          className={`rounded-xl px-3 py-1.5 text-sm font-semibold ${
            step === 2
              ? "bg-[var(--accent)] !text-white"
              : "bg-white text-[var(--ink-soft)]"
          }`}
        >
          2. Quote
        </span>
      </div>

      {step === 1 ? (
        <div className="panel max-w-3xl space-y-4 p-5 fade-up">
          <div className="field">
            <label htmlFor="name">Project name</label>
            <input
              id="name"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              placeholder="e.g. IFU Update Q3"
            />
          </div>

          <div className="flex gap-2">
            <Button
              type="button"
              variant={clientMode === "existing" ? "primary" : "secondary"}
              onClick={() => setClientMode("existing")}
            >
              Existing client
            </Button>
            <Button
              type="button"
              variant={clientMode === "new" ? "primary" : "secondary"}
              onClick={() => setClientMode("new")}
            >
              New client
            </Button>
          </div>

          {clientMode === "existing" ? (
            <div className="field">
              <label htmlFor="client">Client</label>
              <select
                id="client"
                value={draft.clientId}
                onChange={(e) =>
                  setDraft({ ...draft, clientId: e.target.value })
                }
              >
                {data.clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="field">
              <label htmlFor="newClient">Client name</label>
              <input
                id="newClient"
                value={newClientName}
                onChange={(e) => setNewClientName(e.target.value)}
              />
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="field">
              <label htmlFor="source">Source (optional)</label>
              <select
                id="source"
                value={draft.sourceLang}
                onChange={(e) =>
                  setDraft({ ...draft, sourceLang: e.target.value })
                }
              >
                {LANGUAGES.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div className="field sm:col-span-2">
              <label htmlFor="targets">
                Target languages (optional — CAT analysis can fill these)
              </label>
              <input
                id="targets"
                value={draft.targetLangs.join(", ")}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    targetLangs: e.target.value
                      .split(",")
                      .map((s) => s.trim().toUpperCase())
                      .filter(Boolean),
                  })
                }
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="field">
              <label htmlFor="status">Status</label>
              <select
                id="status"
                value={draft.status}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    status: e.target.value as typeof draft.status,
                  })
                }
              >
                {PROJECT_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="start">Start</label>
              <input
                id="start"
                type="date"
                value={draft.startDate}
                onChange={(e) =>
                  setDraft({ ...draft, startDate: e.target.value })
                }
              />
            </div>
            <div className="field">
              <label htmlFor="deadline">Deadline</label>
              <input
                id="deadline"
                type="date"
                value={draft.deadline}
                onChange={(e) =>
                  setDraft({ ...draft, deadline: e.target.value })
                }
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="tags">Tags (comma-separated)</label>
            <input
              id="tags"
              value={draft.tags.join(", ")}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  tags: e.target.value
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
            />
          </div>

          <div className="field">
            <label htmlFor="desc">Description</label>
            <textarea
              id="desc"
              rows={4}
              value={draft.description ?? ""}
              onChange={(e) =>
                setDraft({ ...draft, description: e.target.value })
              }
            />
          </div>

          <div className="flex gap-2 pt-2">
            <Button type="button" onClick={goToQuoteStep}>
              Continue to Quote
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => router.back()}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4 fade-up">
          <div className="panel max-w-4xl space-y-4 p-5">
            <div className="flex flex-wrap items-center gap-2">
              <Tag>{getClient(draft.clientId)?.name ?? newClientName}</Tag>
              <Tag>{draft.name}</Tag>
            </div>

            <div className="field max-w-md">
              <label>Requested service (client price list)</label>
              <select
                value={serviceTag}
                onChange={(e) => rebuildLinesForService(e.target.value)}
              >
                {priceLists.length === 0 ? (
                  <option value={serviceTag || "Translation"}>
                    {serviceTag || "Translation"} (no price lists — rates = 0)
                  </option>
                ) : (
                  priceLists.map((pl) => (
                    <option key={pl.id} value={pl.serviceTag}>
                      {pl.serviceTag} ({pl.rates.length} rates)
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="flex flex-wrap gap-2">
              <label className="inline-flex cursor-pointer items-center rounded-xl border border-[var(--line)] bg-white px-3.5 py-2 text-sm font-semibold hover:border-[var(--accent)]">
                Upload CAT analysis
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  className="hidden"
                  onChange={(e) => {
                    void onCatUpload(e.target.files?.[0] ?? null);
                    e.target.value = "";
                  }}
                />
              </label>
              <Button
                type="button"
                variant="secondary"
                onClick={downloadCatAnalysisTemplate}
              >
                Download analysis template
              </Button>
              <Button type="button" variant="secondary" onClick={addManualLine}>
                Add line manually
              </Button>
            </div>
            {catFileName ? (
              <p className="text-sm text-[var(--ink-soft)]">
                Loaded analysis: {catFileName}
              </p>
            ) : (
              <p className="text-sm text-[var(--ink-soft)]">
                Upload a CAT analysis (Source, Target, Words) to auto-fill pairs
                and volumes. Prices come from the selected client price list.
              </p>
            )}

            {activePriceList ? (
              <p className="text-sm text-[var(--ink-soft)]">
                Using price list <strong>{activePriceList.serviceTag}</strong> ·{" "}
                {activePriceList.rates.length} rate rows
              </p>
            ) : null}

            <div className="table-wrap rounded-xl border border-[var(--line)]">
              {quoteLines.length === 0 ? (
                <p className="p-5 text-[var(--ink-soft)]">
                  No quote lines yet. Upload an analysis or add a line.
                </p>
              ) : (
                <table className="data">
                  <thead>
                    <tr>
                      <th>Service</th>
                      <th>Pair</th>
                      <th>Words</th>
                      <th>Unit price</th>
                      <th>Amount</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {quoteLines.map((line, idx) => (
                      <tr key={line.id}>
                        <td>{line.serviceTag}</td>
                        <td>
                          {line.sourceLang}→{line.targetLang}
                        </td>
                        <td>
                          <input
                            type="number"
                            className="w-24 rounded-lg border border-[var(--line)] px-2 py-1"
                            value={line.words}
                            onChange={(e) => {
                              const words = Number(e.target.value) || 0;
                              const list = getClient(
                                draft.clientId,
                              )?.priceLists.find(
                                (p) => p.serviceTag === line.serviceTag,
                              );
                              const next = [...quoteLines];
                              next[idx] = buildQuoteLineFromAnalysis({
                                serviceTag: line.serviceTag,
                                sourceLang: line.sourceLang,
                                targetLang: line.targetLang,
                                words,
                                priceList: list,
                                fallbackCurrency: line.currency,
                              });
                              setQuoteLines(next);
                            }}
                          />
                        </td>
                        <td>
                          {formatMoney(line.unitPrice, line.currency)}/
                          {line.unit === "per_hour" ? "h" : "word"}
                        </td>
                        <td className="font-semibold">
                          {formatMoney(line.amount, line.currency)}
                        </td>
                        <td>
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() =>
                              setQuoteLines(
                                quoteLines.filter((l) => l.id !== line.id),
                              )
                            }
                          >
                            Remove
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <p className="text-lg font-semibold">
              Quote total: {formatMoney(total, currency)}
            </p>

            <div className="field">
              <label>Quote template</label>
              <select
                value={templateId}
                onChange={(e) =>
                  setTemplateId(e.target.value as "default" | "uploaded")
                }
              >
                <option value="default">LocTech default (.txt)</option>
                {client?.quoteTemplateFile ? (
                  <option value="uploaded">
                    Client template — {client.quoteTemplateFile.name} (
                    {formatFileSize(client.quoteTemplateFile.size)})
                  </option>
                ) : (
                  <option value="uploaded" disabled>
                    No client quote template uploaded
                  </option>
                )}
              </select>
              <p className="mt-1 text-xs text-[var(--ink-soft)]">
                On create, the selected template is downloaded together with a
                filled quote summary.
              </p>
            </div>

            <div className="field">
              <label>Quote notes</label>
              <textarea
                rows={2}
                value={quoteNotes}
                onChange={(e) => setQuoteNotes(e.target.value)}
              />
            </div>
          </div>

          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={() => setStep(1)}>
              Back
            </Button>
            <Button type="button" onClick={createProject}>
              Create project{quoteLines.length ? " & generate quote" : ""}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function NewProjectPage() {
  return (
    <Suspense fallback={<p className="text-[var(--ink-soft)]">Loading…</p>}>
      <NewProjectForm />
    </Suspense>
  );
}
