"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { CrowdinQuotePanel } from "@/components/CrowdinQuotePanel";
import { Button, PageHeader, Tag } from "@/components/ui";
import { useSessionUserId } from "@/lib/session";
import {
  downloadCatAnalysisTemplate,
  parseCatQuoteFile,
} from "@/lib/cat-analysis";
import { formatMoney } from "@/lib/format";
import {
  buildQuoteLineFromAnalysis,
  clientCurrency,
  matchWeightPercent,
  quoteTotal,
} from "@/lib/quote-pricing";
import { newProjectDraft, useStore } from "@/lib/store";
import {
  BUILTIN_QUOTING_SYSTEMS,
  DEFAULT_INVOICE_TEMPLATE,
  LANGUAGES,
  PROJECT_STATUSES,
  SERVICE_TAG_SUGGESTIONS,
  quotingSystemKind,
  uid,
  type Client,
  type Quote,
  type QuoteLine,
} from "@/lib/types";
import {
  buildXtmQuote,
  deliverySentence,
  deliveryWorkingDays,
  maxWordsByLanguage,
  parseXtmAnalysis,
  weightedWords,
  type QuoteWeightItem,
  type XtmBuiltQuote,
  type XtmParseResult,
} from "@/lib/xtm-quoting";

type AnalysisPair = {
  sourceLang: string;
  targetLang: string;
  words: number;
  bands: { label: string; words: number }[];
};

function billableWords(pair: AnalysisPair, items?: QuoteWeightItem[]) {
  if (!pair.bands.length || !items?.length) return pair.words;
  const weighted = pair.bands.reduce((sum, band) => {
    const percent = matchWeightPercent(band.label, items);
    return sum + band.words * ((percent ?? 0) / 100);
  }, 0);
  return Math.round(weighted * 100) / 100;
}

function linesFromPairs(
  pairs: AnalysisPair[],
  tags: string[],
  client: Client | undefined,
  items?: QuoteWeightItem[],
) {
  return tags.flatMap((tag) =>
    pairs.map((pair) =>
      buildQuoteLineFromAnalysis({
        serviceTag: tag,
        sourceLang: pair.sourceLang,
        targetLang: pair.targetLang,
        words: billableWords(pair, items),
        priceList: client?.priceLists.find((list) => list.serviceTag === tag),
        fallbackCurrency: client?.currency,
      }),
    ),
  );
}

function makeQuoteNumber() {
  const today = new Date();
  return `Q-${today.getFullYear()}-${String(Math.floor(Math.random() * 9000) + 1000)}`;
}

function XtmFileDrop({
  fileName,
  onFile,
}: {
  fileName: string;
  onFile: (file: File | null) => void;
}) {
  const [over, setOver] = useState(false);
  return (
    <label
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        onFile(event.dataTransfer.files?.[0] ?? null);
      }}
      className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center ${
        over
          ? "border-[var(--accent)] bg-[var(--accent-soft)]"
          : "border-[var(--line)] bg-white"
      }`}
    >
      <input
        type="file"
        accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
        className="hidden"
        onChange={(event) => {
          onFile(event.target.files?.[0] ?? null);
          event.target.value = "";
        }}
      />
      <span className="text-sm font-semibold">Drop the XTM analysis here</span>
      <span className="mt-1 text-sm text-[var(--ink-soft)]">
        or click to browse for an .xlsx export
      </span>
      {fileName ? (
        <span className="mt-3 text-sm font-medium">{fileName}</span>
      ) : null}
    </label>
  );
}

function NewProjectForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data, upsertProject, upsertClient, getClient } = useStore();
  const presetClient = searchParams.get("client") ?? data.clients[0]?.id ?? "";
  const [step, setStep] = useState<1 | 2>(1);
  const [clientMode, setClientMode] = useState<"existing" | "new">("existing");
  const [newClientName, setNewClientName] = useState("");
  const [draft, setDraft] = useState(() => newProjectDraft(presetClient));
  const [serviceTags, setServiceTags] = useState<string[]>([]);
  const [quotingSystem, setQuotingSystem] = useState("Manual");
  const [mappingId, setMappingId] = useState("");
  const [quoteLines, setQuoteLines] = useState<QuoteLine[]>([]);
  const [quoteNotes, setQuoteNotes] = useState("");
  const [quoteNumber, setQuoteNumber] = useState("");
  const [templateId, setTemplateId] = useState("default");
  const [catFileName, setCatFileName] = useState("");
  const [analysisPairs, setAnalysisPairs] = useState<AnalysisPair[]>([]);
  const [xtmParsed, setXtmParsed] = useState<XtmParseResult | null>(null);
  const [includedLangs, setIncludedLangs] = useState<string[]>([]);
  const [xtmBuilt, setXtmBuilt] = useState<XtmBuiltQuote | null>(null);

  const sessionUserId = useSessionUserId();
  const sessionUser = data.account.users.find((item) => item.id === sessionUserId);
  const client = clientMode === "existing" ? getClient(draft.clientId) : undefined;
  const priceLists = client?.priceLists ?? [];
  const kind = quotingSystemKind(quotingSystem);
  const analysisQuote = kind === "xtm" || kind === "crowdin";
  const mappings = client?.catMappings ?? [];
  const activeMappingId = mappings.some((item) => item.id === mappingId)
    ? mappingId
    : (mappings[0]?.id ?? "");
  const selectedMapping = mappings.find((item) => item.id === activeMappingId);
  const weightItems = selectedMapping?.items;

  const quotingSystems = useMemo(() => {
    const extra = (data.quotingSystems ?? []).filter(
      (name) =>
        !BUILTIN_QUOTING_SYSTEMS.some(
          (builtin) => builtin.toLowerCase() === name.toLowerCase(),
        ),
    );
    return [...BUILTIN_QUOTING_SYSTEMS, ...extra];
  }, [data.quotingSystems]);

  const serviceOptions = useMemo(() => {
    const fromLists = priceLists.map((list) => list.serviceTag);
    if (fromLists.length) return [...new Set(fromLists)];
    return [...SERVICE_TAG_SUGGESTIONS];
  }, [priceLists]);

  const currency = clientCurrency(client, quoteLines);
  const total = quoteTotal(quoteLines);
  const deliveryDays =
    analysisQuote && quoteLines.length
      ? deliveryWorkingDays(maxWordsByLanguage(quoteLines))
      : null;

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
        catMappings: [],
        quoteTemplates: [],
        quotes: [],
        quoteTemplateFile: null,
        invoiceTemplateFile: null,
      });
      setDraft((current) => ({ ...current, clientId: id }));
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
    const selected = getClient(id) ?? client;
    const available = selected?.priceLists.map((list) => list.serviceTag) ?? [];
    setServiceTags((prev) => {
      const kept = prev.filter((tag) => available.includes(tag));
      if (kept.length) return kept;
      if (available.length) return [available[0]];
      return ["Translation"];
    });
    setStep(2);
  }

  function publishXtm(
    parsed: XtmParseResult,
    langs: string[],
    tags: string[],
    items: QuoteWeightItem[] | undefined = weightItems,
  ) {
    const selected = getClient(draft.clientId);
    try {
      const built = buildXtmQuote({
        parsed,
        includedLangs: langs,
        serviceTags: tags,
        priceLists: selected?.priceLists ?? [],
        sourceLang: draft.sourceLang,
        fallbackCurrency: selected?.currency,
        weightItems: items,
      });
      setXtmBuilt(built);
      setQuoteLines(built.lines);
      setDraft((current) => ({
        ...current,
        targetLangs: [...new Set(built.lines.map((line) => line.targetLang))],
        wordCount: parsed.languages
          .filter((language) => langs.includes(language.xtmName))
          .reduce((sum, language) => sum + language.weightedWords, 0),
        currency: built.lines[0]?.currency ?? current.currency,
      }));
    } catch (err) {
      alert(err instanceof Error ? err.message : "Could not build the XTM quote.");
    }
  }

  function toggleService(tag: string) {
    const next = serviceTags.includes(tag)
      ? serviceTags.filter((item) => item !== tag)
      : [...serviceTags, tag];
    setServiceTags(next);
    if (analysisQuote && xtmParsed) {
      if (!next.length) {
        setQuoteLines([]);
        setXtmBuilt(null);
        return;
      }
      publishXtm(xtmParsed, includedLangs, next);
      return;
    }
    if (analysisPairs.length && kind !== "manual") {
      setQuoteLines(linesFromPairs(analysisPairs, next, getClient(draft.clientId), weightItems));
      return;
    }
    setQuoteLines((prev) => prev.filter((line) => next.includes(line.serviceTag)));
  }

  async function onCatUpload(file: File | null) {
    if (!file) return;
    if (!serviceTags.length) return alert("Select at least one service.");
    const selected = getClient(draft.clientId);
    try {
      const pairs = await parseCatQuoteFile(file);
      setAnalysisPairs(pairs);
      setCatFileName(file.name);
      setQuoteLines(linesFromPairs(pairs, serviceTags, selected, weightItems));
      setDraft((current) => ({
        ...current,
        sourceLang: pairs[0]?.sourceLang ?? current.sourceLang,
        targetLangs: [...new Set(pairs.map((pair) => pair.targetLang))],
        wordCount: pairs.reduce((sum, pair) => sum + pair.words, 0),
      }));
    } catch (err) {
      alert(err instanceof Error ? err.message : "Could not parse analysis.");
    }
  }

  async function onXtmFile(file: File | null) {
    if (!file) return;
    if (!serviceTags.length) return alert("Select at least one service.");
    const name = file.name.toLowerCase();
    if (!name.endsWith(".xlsx") && !name.endsWith(".xls")) {
      alert("Upload an XTM analysis Excel file (.xlsx).");
      return;
    }
    try {
      const parsed = parseXtmAnalysis(await file.arrayBuffer(), file.name);
      const langs = parsed.languages.map((language) => language.xtmName);
      setXtmParsed(parsed);
      setIncludedLangs(langs);
      setQuoteNumber((current) => current || makeQuoteNumber());
      publishXtm(parsed, langs, serviceTags);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Could not read the XTM file.");
    }
  }

  function toggleLanguage(name: string) {
    if (!xtmParsed) return;
    const next = includedLangs.includes(name)
      ? includedLangs.filter((item) => item !== name)
      : [...includedLangs, name];
    if (!next.length) {
      alert("Select at least one target language.");
      return;
    }
    setIncludedLangs(next);
    publishXtm(xtmParsed, next, serviceTags);
  }

  function addManualLine() {
    if (!serviceTags.length) return alert("Select at least one service.");
    const selected = getClient(draft.clientId);
    const target = draft.targetLangs[0] ?? "DE";
    setQuoteLines((prev) => [
      ...prev,
      ...serviceTags.map((tag) =>
        buildQuoteLineFromAnalysis({
          serviceTag: tag,
          sourceLang: draft.sourceLang || "EN",
          targetLang: target,
          words: 1000,
          priceList: selected?.priceLists.find((list) => list.serviceTag === tag),
          fallbackCurrency: selected?.currency,
        }),
      ),
    ]);
  }

  function createProject() {
    const id = ensureClientId();
    if (!id) return;
    if (!draft.name.trim()) return alert("Enter a project name.");

    const today = new Date();
    const valid = new Date(today);
    valid.setDate(valid.getDate() + 14);
    const selectedClient = getClient(id);
    const quoteCurrency = clientCurrency(selectedClient, quoteLines);
    const quoteTotalAmount = quoteTotal(quoteLines);
    const number = quoteNumber || makeQuoteNumber();

    const selectedTemplate =
      templateId === "default"
        ? null
        : client?.quoteTemplates.find((item) => item.id === templateId) ??
          (templateId === "legacy-upload" && client?.quoteTemplateFile
            ? {
                id: "legacy-upload",
                name: client.quoteTemplateFile.name,
                mappingId: "",
                mode: "full" as const,
                templateFile: client.quoteTemplateFile,
                createdAt: client.quoteTemplateFile.uploadedAt.slice(0, 10),
              }
            : null);

    const notes =
      quoteNotes ||
      (deliveryDays != null ? deliverySentence(deliveryDays) : undefined);

    const quote: Quote | null =
      quoteLines.length > 0
        ? {
            id: uid("q"),
            number,
            createdAt: today.toISOString().slice(0, 10),
            validUntil: valid.toISOString().slice(0, 10),
            currency: quoteCurrency,
            lines: quoteLines,
            total: quoteTotalAmount,
            notes,
            templateFileId: selectedTemplate?.id,
            templateName:
              kind === "xtm"
                ? "XTM"
                : kind === "crowdin"
                  ? "Crowdin"
                  : (selectedTemplate?.name ?? quotingSystem),
            xtm:
              analysisQuote && xtmParsed && xtmBuilt
                ? {
                    fileName: xtmParsed.fileName,
                    projectName: xtmParsed.projectName,
                    basisLabel: xtmParsed.basisLabel,
                    warnings: xtmBuilt.warnings,
                    languages: xtmBuilt.breakdown.map((block) => block.language),
                  }
                : undefined,
          }
        : null;

    const targets =
      draft.targetLangs.length > 0
        ? draft.targetLangs
        : [...new Set(quoteLines.map((line) => line.targetLang))];

    const project = {
      ...draft,
      clientId: id,
      targetLangs: targets.length ? targets : ["DE"],
      wordCount:
        draft.wordCount || quoteLines.reduce((sum, line) => sum + line.words, 0),
      revenue: quote?.total ?? 0,
      currency: quote?.currency ?? selectedClient?.currency ?? "EUR",
      quotes: quote ? [quote] : [],
      status: quote ? ("quote" as const) : draft.status,
    };

    upsertProject(project);

    router.push(
      quote ? `/projects/${project.id}?tab=quotes` : `/projects/${project.id}`,
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow="Projects"
        title="New project"
        description={
          step === 1
            ? "Step 1 — Project info"
            : "Step 2 — Quote from the client price lists"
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
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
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
                onChange={(event) =>
                  setDraft({ ...draft, clientId: event.target.value })
                }
              >
                {data.clients.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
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
                onChange={(event) => setNewClientName(event.target.value)}
              />
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="field">
              <label htmlFor="source">Source (optional)</label>
              <select
                id="source"
                value={draft.sourceLang}
                onChange={(event) =>
                  setDraft({ ...draft, sourceLang: event.target.value })
                }
              >
                {LANGUAGES.map((language) => (
                  <option key={language} value={language}>
                    {language}
                  </option>
                ))}
              </select>
            </div>
            <div className="field sm:col-span-2">
              <label htmlFor="targets">
                Target languages (optional — analysis can fill these)
              </label>
              <input
                id="targets"
                value={draft.targetLangs.join(", ")}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    targetLangs: event.target.value
                      .split(",")
                      .map((part) => part.trim().toUpperCase())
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
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    status: event.target.value as typeof draft.status,
                  })
                }
              >
                {PROJECT_STATUSES.map((status) => (
                  <option key={status.value} value={status.value}>
                    {status.label}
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
                onChange={(event) =>
                  setDraft({ ...draft, startDate: event.target.value })
                }
              />
            </div>
            <div className="field">
              <label htmlFor="deadline">Deadline</label>
              <input
                id="deadline"
                type="date"
                value={draft.deadline}
                onChange={(event) =>
                  setDraft({ ...draft, deadline: event.target.value })
                }
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="tags">Tags (comma-separated)</label>
            <input
              id="tags"
              value={draft.tags.join(", ")}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  tags: event.target.value
                    .split(",")
                    .map((part) => part.trim())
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
              onChange={(event) =>
                setDraft({ ...draft, description: event.target.value })
              }
            />
          </div>

          <div className="flex gap-2 pt-2">
            <Button type="button" onClick={goToQuoteStep}>
              Continue to Quote
            </Button>
            <Button type="button" variant="secondary" onClick={() => router.back()}>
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
              <Tag>Source {draft.sourceLang}</Tag>
            </div>

            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold">Services</legend>
              <p className="text-sm text-[var(--ink-soft)]">
                Select one or more. Prices come from this client&apos;s price lists.
              </p>
              <div className="flex flex-wrap gap-2">
                {serviceOptions.map((tag) => {
                  const list = priceLists.find((item) => item.serviceTag === tag);
                  const checked = serviceTags.includes(tag);
                  return (
                    <label
                      key={tag}
                      className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm ${
                        checked
                          ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                          : "border-[var(--line)] bg-white"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleService(tag)}
                      />
                      <span className="font-semibold">{tag}</span>
                      <span className="text-xs text-[var(--ink-soft)]">
                        {list ? `${list.rates.length} rates` : "no price list"}
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="field">
                <label htmlFor="quoting-system">Quoting system</label>
                <select
                  id="quoting-system"
                  value={quotingSystem}
                  onChange={(event) => {
                    const next = event.target.value;
                    if (quotingSystemKind(next) !== kind) {
                      setQuoteLines([]);
                      setAnalysisPairs([]);
                      setCatFileName("");
                      setXtmParsed(null);
                      setXtmBuilt(null);
                      setIncludedLangs([]);
                    }
                    setQuotingSystem(next);
                  }}
                >
                  {quotingSystems.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="analysis-mapping">Analysis mapping</label>
                <select
                  id="analysis-mapping"
                  value={activeMappingId}
                  disabled={!mappings.length}
                  onChange={(event) => {
                    const id = event.target.value;
                    setMappingId(id);
                    const items = mappings.find((item) => item.id === id)?.items;
                    if (analysisQuote && xtmParsed) {
                      publishXtm(xtmParsed, includedLangs, serviceTags, items);
                    } else if (analysisPairs.length) {
                      setQuoteLines(
                        linesFromPairs(analysisPairs, serviceTags, client, items),
                      );
                    }
                  }}
                >
                  {mappings.length ? null : (
                    <option value="">No analysis mappings</option>
                  )}
                  {mappings.map((mapping) => (
                    <option key={mapping.id} value={mapping.id}>
                      {mapping.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <p className="text-sm text-[var(--ink-soft)]">
              {mappings.length
                ? `Match-band weights come from ${selectedMapping?.name ?? "the selected mapping"} on ${client?.name ?? "this client"} → Templates → Analysis.`
                : "This client has no analysis mappings yet. Add one under the client’s Templates → Analysis tab. Until then, XTM and Crowdin use the built-in weights."}
            </p>

            {kind === "xtm" || kind === "crowdin" ? (
              <div className="space-y-3">
                {kind === "xtm" ? (
                  <p className="text-sm text-[var(--ink-soft)]">
                    Upload an XTM analysis workbook. Billable words use{" "}
                    {selectedMapping
                      ? `the “${selectedMapping.name}” analysis mapping`
                      : "the built-in match weights"}
                    . Rates are the selected services on{" "}
                    {getClient(draft.clientId)?.name ?? "this client"} for source{" "}
                    {draft.sourceLang}.
                  </p>
                ) : null}
                {kind === "crowdin" ? (
                  <CrowdinQuotePanel
                    credentials={sessionUser?.crowdin}
                    serviceTags={serviceTags}
                    onAnalysis={(parsed) => {
                      const langs = parsed.languages.map((language) => language.xtmName);
                      setXtmParsed(parsed);
                      setIncludedLangs(langs);
                      setQuoteNumber((current) => current || makeQuoteNumber());
                      publishXtm(parsed, langs, serviceTags);
                    }}
                  />
                ) : (
                  <XtmFileDrop fileName={xtmParsed?.fileName ?? ""} onFile={onXtmFile} />
                )}
                {xtmParsed ? (
                  <div className="space-y-2">
                    <p className="text-sm text-[var(--ink-soft)]">
                      {xtmParsed.basisLabel}
                      {xtmParsed.projectName
                        ? ` · ${kind === "crowdin" ? "Crowdin" : "XTM"} project ${xtmParsed.projectName}`
                        : ""}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {xtmParsed.languages.map((language) => {
                        const checked = includedLangs.includes(language.xtmName);
                        return (
                          <label
                            key={language.xtmName}
                            className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm ${
                              checked
                                ? "border-[var(--accent)] bg-white"
                                : "border-[var(--line)] bg-white text-[var(--ink-soft)]"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleLanguage(language.xtmName)}
                            />
                            {language.xtmName}
                            <span className="text-xs">
                              {language.quoteName} ·{" "}
                              {weightedWords(language.counts, weightItems).toLocaleString(undefined, {
                                maximumFractionDigits: 2,
                              })}{" "}
                              w
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {kind === "manual" ? (
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="secondary" onClick={addManualLine}>
                  Add line for selected services
                </Button>
              </div>
            ) : null}

            {kind === "upload" || kind === "custom" ? (
              <div className="space-y-2">
                {kind === "custom" ? (
                  <p className="text-sm text-[var(--ink-soft)]">
                    {quotingSystem} uses the generic analysis upload until a
                    dedicated importer is added.
                  </p>
                ) : (
                  <p className="text-sm text-[var(--ink-soft)]">
                    Upload a CAT analysis (Source, Target, Words). Each pair is
                    priced once per selected service.
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex cursor-pointer items-center rounded-xl border border-[var(--line)] bg-white px-3.5 py-2 text-sm font-semibold hover:border-[var(--accent)]">
                    Upload CAT analysis
                    <input
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      className="hidden"
                      onChange={(event) => {
                        void onCatUpload(event.target.files?.[0] ?? null);
                        event.target.value = "";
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
                ) : null}
              </div>
            ) : null}

            <div className="table-wrap rounded-xl border border-[var(--line)]">
              {quoteLines.length === 0 ? (
                <p className="p-5 text-[var(--ink-soft)]">
                  {kind === "xtm"
                    ? "No quote yet. Drop an XTM analysis to calculate it."
                    : kind === "crowdin"
                      ? "No quote yet. Run a Crowdin analysis to calculate it."
                      : "No quote lines yet."}
                </p>
              ) : (
                <table className="data">
                  <thead>
                    <tr>
                      <th>{analysisQuote ? "Item" : "Service"}</th>
                      <th>Pair</th>
                      <th>Words</th>
                      <th>Unit price</th>
                      <th>Amount</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {quoteLines.map((line, index) => (
                      <tr key={line.id}>
                        <td>{analysisQuote ? line.description : line.serviceTag}</td>
                        <td>
                          {line.sourceLang}→{line.targetLang}
                        </td>
                        <td>
                          <input
                            type="number"
                            step="any"
                            className="w-28 rounded-lg border border-[var(--line)] px-2 py-1"
                            value={line.words}
                            onChange={(event) => {
                              const words = Number(event.target.value) || 0;
                              const list = getClient(draft.clientId)?.priceLists.find(
                                (item) => item.serviceTag === line.serviceTag,
                              );
                              const rebuilt = buildQuoteLineFromAnalysis({
                                serviceTag: line.serviceTag,
                                sourceLang: line.sourceLang,
                                targetLang: line.targetLang,
                                words,
                                priceList: list,
                                fallbackCurrency: line.currency,
                              });
                              const next = [...quoteLines];
                              next[index] = {
                                ...rebuilt,
                                id: line.id,
                                description:
                                  analysisQuote ? line.description : rebuilt.description,
                                targetLang: line.targetLang,
                              };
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
                                quoteLines.filter((item) => item.id !== line.id),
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
            {deliveryDays != null ? (
              <p className="text-sm text-[var(--ink-soft)]">
                {deliverySentence(deliveryDays)}
              </p>
            ) : null}

            {xtmBuilt?.warnings.length ? (
              <ul className="space-y-1 text-sm text-[var(--amber)]">
                {xtmBuilt.warnings.map((warning, index) => (
                  <li key={`${index}-${warning}`}>{warning}</li>
                ))}
              </ul>
            ) : null}

            {quoteLines.length ? (
              <p className="text-sm text-[var(--ink-soft)]">
                After the project is saved, download the calculations Excel,
                Excel quote, and PDF from the project Quotes tab.
              </p>
            ) : null}

            {kind !== "xtm" && kind !== "crowdin" ? (
              <div className="field">
                <label htmlFor="template">Quote template</label>
                <select
                  id="template"
                  value={templateId}
                  onChange={(event) => setTemplateId(event.target.value)}
                >
                  <option value="default">LocTech default (.txt)</option>
                  {client?.quoteTemplates.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({item.mode === "full" ? "full" : "total"})
                      {item.templateFile ? ` — ${item.templateFile.name}` : ""}
                    </option>
                  ))}
                  {client?.quoteTemplateFile &&
                  !client.quoteTemplates.some(
                    (item) => item.templateFile?.id === client.quoteTemplateFile?.id,
                  ) ? (
                    <option value="legacy-upload">
                      Legacy upload — {client.quoteTemplateFile.name}
                    </option>
                  ) : null}
                </select>
              </div>
            ) : null}

            <div className="field">
              <label htmlFor="notes">Quote notes</label>
              <textarea
                id="notes"
                rows={2}
                value={quoteNotes}
                onChange={(event) => setQuoteNotes(event.target.value)}
              />
            </div>
          </div>

          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={() => setStep(1)}>
              Back
            </Button>
            <Button type="button" onClick={createProject}>
              Create project{quoteLines.length ? " & save quote" : ""}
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
