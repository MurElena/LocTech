"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui";
import {
  downloadCatMatchMappingTemplate,
  parseCatMatchMappingFile,
} from "@/lib/cat-analysis";
import {
  downloadStoredFile,
  fileToStoredTemplate,
  formatFileSize,
} from "@/lib/files";
import { formatDate } from "@/lib/format";
import {
  uid,
  type CatMapping,
  type CatMatchItem,
  type Client,
  type QuoteTemplateConfig,
  type QuoteTemplateMode,
  type StoredTemplateFile,
} from "@/lib/types";

/** Parsed row with word counts — used only during the mapping wizard */
type CatMatchDraft = CatMatchItem & { words: number };

function draftTotalWords(items: CatMatchDraft[]) {
  return items.reduce((sum, item) => sum + item.words, 0);
}

function draftWeightedWords(items: CatMatchDraft[]) {
  return Math.round(
    items.reduce((sum, item) => sum + (item.words * item.weightPercent) / 100, 0),
  );
}

type TemplatesSubTab = "analysis" | "quotes" | "invoices";

function DownloadIcon() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 16 16"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M8 2.5v7" />
      <path d="M5.5 7 8 9.5 10.5 7" />
      <path d="M3 12.5h10" />
    </svg>
  );
}

function downloadExcelQuoteTemplate() {
  const link = document.createElement("a");
  link.href = "/templates/Quote_example.xlsx";
  link.download = "Quote_example.xlsx";
  link.click();
}

async function downloadQuoteExample(format: "docx") {
  const response = await fetch(`/api/quote-template-example?format=${format}`);
  if (!response.ok) {
    alert("Could not download the example.");
    return;
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "LocTech-quote-template.docx";
  link.click();
  URL.revokeObjectURL(url);
}

export function ClientTemplatesTab({
  draft,
  setDraft,
  onSave,
}: {
  draft: Client;
  setDraft: (c: Client) => void;
  onSave: () => void;
}) {
  const [subTab, setSubTab] = useState<TemplatesSubTab>("analysis");
  const [catWizardOpen, setCatWizardOpen] = useState(false);
  const [editingMappingId, setEditingMappingId] = useState<string | null>(null);
  const [quoteWizardOpen, setQuoteWizardOpen] = useState(false);

  const subTabs: { id: TemplatesSubTab; label: string }[] = [
    { id: "analysis", label: `Analysis (${draft.catMappings.length})` },
    { id: "quotes", label: `Quotes (${draft.quoteTemplates.length})` },
    { id: "invoices", label: "Invoices" },
  ];

  function upsertMapping(mapping: CatMapping) {
    const exists = draft.catMappings.some((m) => m.id === mapping.id);
    setDraft({
      ...draft,
      catMappings: exists
        ? draft.catMappings.map((m) => (m.id === mapping.id ? mapping : m))
        : [...draft.catMappings, mapping],
    });
  }

  function deleteMapping(id: string) {
    if (!confirm("Delete this CAT mapping?")) return;
    setDraft({
      ...draft,
      catMappings: draft.catMappings.filter((m) => m.id !== id),
      quoteTemplates: draft.quoteTemplates.filter((t) => t.mappingId !== id),
    });
  }

  function deleteQuoteTemplate(id: string) {
    if (!confirm("Delete this quote template?")) return;
    setDraft({
      ...draft,
      quoteTemplates: draft.quoteTemplates.filter((t) => t.id !== id),
    });
  }

  return (
    <div className="space-y-4">
      <div className="tabs">
        {subTabs.map((item) => (
          <button
            key={item.id}
            type="button"
            className="tab"
            data-active={subTab === item.id}
            onClick={() => setSubTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {subTab === "analysis" ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-[var(--ink-soft)]">
              Define match-band weights from CAT analysis exports (.csv, .xlsx).
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={downloadCatMatchMappingTemplate}
              >
                CAT mapping template
              </Button>
              <Button type="button" onClick={() => setCatWizardOpen(true)}>
                New CAT mapping
              </Button>
            </div>
          </div>

          {draft.catMappings.length === 0 ? (
            <div className="panel p-8 text-center text-[var(--ink-soft)]">
              No CAT mappings yet. Upload an analysis file to create one.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {draft.catMappings.map((mapping) => (
                <CatMappingCard
                  key={mapping.id}
                  mapping={mapping}
                  onEdit={() => setEditingMappingId(mapping.id)}
                  onDelete={() => deleteMapping(mapping.id)}
                />
              ))}
            </div>
          )}
        </>
      ) : null}

      {subTab === "quotes" ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-[var(--ink-soft)]">
              Download the quote example. Anything in angle brackets is filled
              from the project, and the Per Item and total formulas stay in
              the sheet. Adjust the branding, then upload it for this client.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                className="gap-1.5"
                onClick={downloadExcelQuoteTemplate}
              >
                <DownloadIcon />
                xlsx example
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="gap-1.5"
                onClick={() => void downloadQuoteExample("docx")}
              >
                <DownloadIcon />
                docx example
              </Button>
              <Button
                type="button"
                onClick={() => setQuoteWizardOpen(true)}
                disabled={!draft.catMappings.length}
              >
                New quote template
              </Button>
            </div>
          </div>

          {!draft.catMappings.length ? (
            <div className="panel p-6 text-sm text-[var(--ink-soft)]">
              Create at least one CAT mapping on the Analysis tab first.
            </div>
          ) : null}

          {draft.quoteTemplates.length === 0 ? (
            <div className="panel p-8 text-center text-[var(--ink-soft)]">
              No quote templates yet.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {draft.quoteTemplates.map((template) => (
                <QuoteTemplateCard
                  key={template.id}
                  template={template}
                  mapping={draft.catMappings.find(
                    (m) => m.id === template.mappingId,
                  )}
                  onDelete={() => deleteQuoteTemplate(template.id)}
                />
              ))}
            </div>
          )}
        </>
      ) : null}

      {subTab === "invoices" ? (
        <InvoicesTemplatesSection
          draft={draft}
          setDraft={setDraft}
          onSave={onSave}
        />
      ) : null}

      {catWizardOpen ? (
        <CatMappingWizard
          onClose={() => setCatWizardOpen(false)}
          onSave={(mapping) => {
            upsertMapping(mapping);
            setCatWizardOpen(false);
            onSave();
          }}
        />
      ) : null}

      {editingMappingId &&
      draft.catMappings.find((m) => m.id === editingMappingId) ? (
        <CatMappingEditor
          mapping={
            draft.catMappings.find((m) => m.id === editingMappingId)!
          }
          onClose={() => setEditingMappingId(null)}
          onSave={(mapping) => {
            upsertMapping(mapping);
            setEditingMappingId(null);
            onSave();
          }}
        />
      ) : null}

      {quoteWizardOpen ? (
        <QuoteTemplateWizard
          mappings={draft.catMappings}
          onClose={() => setQuoteWizardOpen(false)}
          onSave={(template) => {
            setDraft({
              ...draft,
              quoteTemplates: [...draft.quoteTemplates, template],
            });
            setQuoteWizardOpen(false);
            onSave();
          }}
        />
      ) : null}
    </div>
  );
}

function CatMappingCard({
  mapping,
  onEdit,
  onDelete,
}: {
  mapping: CatMapping;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="panel p-5">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">{mapping.name}</h3>
          {mapping.sourceFileName ? (
            <p className="mt-0.5 truncate text-xs text-[var(--ink-soft)]">
              {mapping.sourceFileName}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 gap-1">
          <Button type="button" variant="secondary" onClick={onEdit}>
            Edit
          </Button>
          <Button type="button" variant="ghost" onClick={onDelete}>
            Delete
          </Button>
        </div>
      </div>

      <button
        type="button"
        className="flex w-full items-center gap-2 rounded-lg py-1 text-left text-sm hover:bg-[var(--accent-soft)]/30"
        aria-expanded={expanded}
        onClick={() => setExpanded((open) => !open)}
      >
        <span
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-[var(--line)] bg-white text-[var(--ink-soft)] transition-transform duration-150"
          style={{ transform: expanded ? "rotate(90deg)" : "rotate(0deg)" }}
          aria-hidden
        >
          ›
        </span>
        <span>
          <span className="font-semibold text-[var(--ink)]">
            {mapping.items.length}
          </span>{" "}
          <span className="text-[var(--ink-soft)]">match bands</span>
        </span>
      </button>

      {expanded ? (
        <ul className="mt-2 space-y-1 border-t border-[var(--line)] pt-3 text-xs">
          {mapping.items.map((item) => (
            <li key={item.id} className="flex justify-between gap-2">
              <span>{item.label}</span>
              <span className="shrink-0 text-[var(--ink-soft)]">
                {item.weightPercent}%
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      <p className="mt-3 text-xs text-[var(--ink-soft)]">
        Updated {formatDate(mapping.updatedAt)}
      </p>
    </div>
  );
}

function CatMappingEditor({
  mapping,
  onClose,
  onSave,
}: {
  mapping: CatMapping;
  onClose: () => void;
  onSave: (mapping: CatMapping) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(mapping.name);
  const [fileName, setFileName] = useState(mapping.sourceFileName ?? "");
  const [items, setItems] = useState<CatMatchItem[]>(() =>
    mapping.items.map((item) => ({ ...item })),
  );
  const [newLabel, setNewLabel] = useState("");
  const [newWeight, setNewWeight] = useState(100);
  const [loading, setLoading] = useState(false);
  const [parseError, setParseError] = useState("");

  async function onFileUpload(file: File | null) {
    if (!file) return;
    if (
      items.length &&
      !confirm("Replace all match bands with the uploaded file?")
    ) {
      return;
    }
    setLoading(true);
    setParseError("");
    try {
      const extracted = await parseCatMatchMappingFile(file);
      setItems(
        extracted.map((row) => ({
          id: uid("cm"),
          label: row.label,
          weightPercent: row.suggestedWeight,
        })),
      );
      setFileName(file.name);
    } catch (err) {
      setParseError(
        err instanceof Error ? err.message : "Could not parse file.",
      );
    } finally {
      setLoading(false);
    }
  }

  function updateItem(id: string, patch: Partial<CatMatchItem>) {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  }

  function removeItem(id: string) {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }

  function addItem() {
    const label = newLabel.trim();
    if (!label) return alert("Enter a match band name.");
    setItems((prev) => [
      ...prev,
      {
        id: uid("cm"),
        label,
        weightPercent: Math.min(100, Math.max(0, newWeight)),
      },
    ]);
    setNewLabel("");
    setNewWeight(100);
  }

  function save() {
    const trimmed = name.trim();
    if (!trimmed) return alert("Enter a mapping name.");
    if (!items.length) return alert("Keep at least one match band.");
    const today = new Date().toISOString().slice(0, 10);
    onSave({
      ...mapping,
      name: trimmed,
      sourceFileName: fileName || undefined,
      items,
      updatedAt: today,
    });
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal max-w-2xl" onClick={(e) => e.stopPropagation()}>
        <h3 className="brand-mark mb-1 text-2xl">Edit CAT mapping</h3>
        <p className="mb-4 text-sm text-[var(--ink-soft)]">
          Update the name, bands, and weights.
        </p>

        <div className="space-y-4">
          <div className="field">
            <label>Mapping name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold">Match bands</span>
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
                {loading ? "Analysing…" : "Replace from file"}
              </Button>
            </div>

            {parseError ? (
              <p className="mb-2 rounded-xl border border-[var(--rose)] bg-[var(--rose-soft)] p-3 text-sm text-[var(--rose)]">
                {parseError}
              </p>
            ) : null}

            <div className="max-h-56 overflow-auto rounded-xl border border-[var(--line)]">
              <table className="data">
                <thead>
                  <tr>
                    <th>Match band</th>
                    <th>Weight %</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <input
                          className="w-full min-w-[140px] rounded-lg border border-[var(--line)] px-2 py-1"
                          value={item.label}
                          onChange={(e) =>
                            updateItem(item.id, { label: e.target.value })
                          }
                        />
                      </td>
                      <td>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          className="w-20 rounded-lg border border-[var(--line)] px-2 py-1"
                          value={item.weightPercent}
                          onChange={(e) =>
                            updateItem(item.id, {
                              weightPercent: Number(e.target.value) || 0,
                            })
                          }
                        />
                      </td>
                      <td>
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => removeItem(item.id)}
                          disabled={items.length <= 1}
                        >
                          Remove
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-3 flex flex-wrap items-end gap-2">
              <div className="field min-w-[160px] flex-1">
                <label>Add band</label>
                <input
                  value={newLabel}
                  onChange={(e) => setNewLabel(e.target.value)}
                  placeholder="e.g. 95% - 99%"
                />
              </div>
              <div className="field w-24">
                <label>Weight</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={newWeight}
                  onChange={(e) =>
                    setNewWeight(Number(e.target.value) || 0)
                  }
                />
              </div>
              <Button type="button" variant="secondary" onClick={addItem}>
                Add
              </Button>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" onClick={save}>
            Save changes
          </Button>
        </div>
      </div>
    </div>
  );
}

function QuoteTemplateCard({
  template,
  mapping,
  onDelete,
}: {
  template: QuoteTemplateConfig;
  mapping?: CatMapping;
  onDelete: () => void;
}) {
  const modeLabel = template.mode === "full" ? "Full mode" : "Total mode";
  return (
    <div className="panel p-5">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">{template.name}</h3>
          <p className="mt-0.5 text-xs text-[var(--ink-soft)]">{modeLabel}</p>
        </div>
        <Button type="button" variant="ghost" onClick={onDelete}>
          Delete
        </Button>
      </div>
      <dl className="space-y-2 text-sm">
        <div>
          <dt className="text-[var(--ink-soft)]">CAT mapping</dt>
          <dd className="font-medium">
            {mapping?.name ?? "— mapping removed —"}
          </dd>
        </div>
        {mapping ? (
          <div>
            <dt className="text-[var(--ink-soft)]">
              {template.mode === "full" ? "Line items" : "Weighted total"}
            </dt>
            <dd className="font-semibold">
              {template.mode === "full"
                ? `${mapping.items.length} match bands`
                : "Single weighted total line"}
            </dd>
          </div>
        ) : null}
        {template.templateFile ? (
          <div>
            <dt className="text-[var(--ink-soft)]">Document</dt>
            <dd className="font-medium">{template.templateFile.name}</dd>
          </div>
        ) : null}
      </dl>
      <p className="mt-3 text-xs text-[var(--ink-soft)]">
        Created {formatDate(template.createdAt)}
      </p>
    </div>
  );
}

function CatMappingWizard({
  onClose,
  onSave,
}: {
  onClose: () => void;
  onSave: (mapping: CatMapping) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState("");
  const [fileName, setFileName] = useState("");
  const [items, setItems] = useState<CatMatchDraft[]>([]);
  const [loading, setLoading] = useState(false);
  const [parseError, setParseError] = useState("");

  async function onFileUpload(file: File | null) {
    if (!file) return;
    setLoading(true);
    setParseError("");
    try {
      const extracted = await parseCatMatchMappingFile(file);
      setItems(
        extracted.map((row) => ({
          id: uid("cm"),
          label: row.label,
          words: row.words,
          weightPercent: row.suggestedWeight,
        })),
      );
      setFileName(file.name);
    } catch (err) {
      setItems([]);
      setFileName("");
      setParseError(
        err instanceof Error ? err.message : "Could not parse file.",
      );
    } finally {
      setLoading(false);
    }
  }

  function updateWeight(id: string, weightPercent: number) {
    setItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, weightPercent: Math.min(100, Math.max(0, weightPercent)) }
          : item,
      ),
    );
  }

  function removeItem(id: string) {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }

  function finish() {
    const trimmed = name.trim();
    if (!trimmed) return alert("Enter a mapping name.");
    if (!items.length) return alert("Keep at least one match band.");
    const today = new Date().toISOString().slice(0, 10);
    onSave({
      id: uid("map"),
      name: trimmed,
      sourceFileName: fileName || undefined,
      items: items.map(({ id, label, weightPercent }) => ({
        id,
        label,
        weightPercent,
      })),
      createdAt: today,
      updatedAt: today,
    });
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal max-w-2xl" onClick={(e) => e.stopPropagation()}>
        <h3 className="brand-mark mb-1 text-2xl">New CAT mapping</h3>
        <p className="mb-4 text-sm text-[var(--ink-soft)]">
          Step {step} of 3 —{" "}
          {step === 1 ? "Name" : step === 2 ? "Upload" : "Weights"}
        </p>

        {step === 1 ? (
          <div className="field">
            <label>Mapping name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Trados EN→DE standard"
              autoFocus
            />
          </div>
        ) : null}

        {step === 2 ? (
          <div className="space-y-3">
            <p className="text-sm text-[var(--ink-soft)]">
              Upload a CAT analysis export (.csv or .xlsx) with match bands and
              word counts.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
              className="sr-only"
              disabled={loading}
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                void onFileUpload(file);
                e.target.value = "";
              }}
            />
            <Button
              type="button"
              variant="secondary"
              disabled={loading}
              onClick={() => fileInputRef.current?.click()}
            >
              {loading ? "Analysing file…" : "Choose analysis file"}
            </Button>
            {fileName && items.length ? (
              <div className="rounded-xl border border-[var(--good)] bg-[var(--good-soft)]/50 p-3 text-sm">
                <p>
                  <strong>{fileName}</strong> — found                   {items.length} match band
                  {items.length === 1 ? "" : "s"} (
                  {draftTotalWords(items).toLocaleString()} words from file)
                </p>
                <ul className="mt-2 space-y-0.5 text-[var(--ink-soft)]">
                  {items.slice(0, 4).map((item) => (
                    <li key={item.id}>
                      {item.label}: {item.words.toLocaleString()} words
                    </li>
                  ))}
                  {items.length > 4 ? (
                    <li>+{items.length - 4} more…</li>
                  ) : null}
                </ul>
              </div>
            ) : null}
            {parseError ? (
              <p className="rounded-xl border border-[var(--rose)] bg-[var(--rose-soft)] p-3 text-sm text-[var(--rose)]">
                {parseError}
              </p>
            ) : null}
          </div>
        ) : null}

        {step === 3 ? (
          <div className="space-y-3">
            <p className="text-sm text-[var(--ink-soft)]">
              Set the billable weight (%) for each band. Remove bands you do not
              need. Preview from file:{" "}
              <strong>{draftWeightedWords(items).toLocaleString()}</strong>{" "}
              weighted / {draftTotalWords(items).toLocaleString()} total words
              (not saved).
            </p>
            <div className="max-h-64 overflow-auto rounded-xl border border-[var(--line)]">
              <table className="data">
                <thead>
                  <tr>
                    <th>Match band</th>
                    <th>Words (preview)</th>
                    <th>Weight %</th>
                    <th>Billable</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td>{item.label}</td>
                      <td>{item.words.toLocaleString()}</td>
                      <td>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          className="w-20 rounded-lg border border-[var(--line)] px-2 py-1"
                          value={item.weightPercent}
                          onChange={(e) =>
                            updateWeight(
                              item.id,
                              Number(e.target.value) || 0,
                            )
                          }
                        />
                      </td>
                      <td className="text-[var(--ink-soft)]">
                        {Math.round(
                          (item.words * item.weightPercent) / 100,
                        ).toLocaleString()}
                      </td>
                      <td>
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => removeItem(item.id)}
                          disabled={items.length <= 1}
                        >
                          Remove
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        <div className="mt-5 flex flex-wrap gap-2">
          {step > 1 ? (
            <Button
              type="button"
              variant="secondary"
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
            >
              Back
            </Button>
          ) : (
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
          )}
          {step === 1 ? (
            <Button
              type="button"
              onClick={() => {
                if (!name.trim()) return alert("Enter a mapping name.");
                setStep(2);
              }}
            >
              Next
            </Button>
          ) : null}
          {step === 2 ? (
            <Button
              type="button"
              disabled={!items.length || loading}
              onClick={() => {
                if (!items.length) {
                  setParseError("Upload and parse an analysis file first.");
                  return;
                }
                setStep(3);
              }}
            >
              Next
            </Button>
          ) : null}
          {step === 3 ? (
            <Button type="button" onClick={finish}>
              Save mapping
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function QuoteTemplateWizard({
  mappings,
  onClose,
  onSave,
}: {
  mappings: CatMapping[];
  onClose: () => void;
  onSave: (template: QuoteTemplateConfig) => void;
}) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState("");
  const [mappingId, setMappingId] = useState(mappings[0]?.id ?? "");
  const [mode, setMode] = useState<QuoteTemplateMode>("full");
  const [templateFile, setTemplateFile] = useState<StoredTemplateFile | null>(
    null,
  );

  const mapping = mappings.find((m) => m.id === mappingId);

  async function onDocUpload(file: File | null) {
    if (!file) return;
    try {
      const stored = await fileToStoredTemplate(file, "quote");
      setTemplateFile(stored);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Upload failed.");
    }
  }

  function finish() {
    const trimmed = name.trim();
    if (!trimmed) return alert("Enter a template name.");
    if (!mappingId) return alert("Select a CAT mapping.");
    onSave({
      id: uid("qt"),
      name: trimmed,
      mappingId,
      mode,
      templateFile,
      createdAt: new Date().toISOString().slice(0, 10),
    });
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal max-w-lg" onClick={(e) => e.stopPropagation()}>
        <h3 className="brand-mark mb-1 text-2xl">New quote template</h3>
        <p className="mb-4 text-sm text-[var(--ink-soft)]">
          Step {step} of 3
        </p>

        {step === 1 ? (
          <div className="field">
            <label>Template name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Standard MTPE quote"
              autoFocus
            />
          </div>
        ) : null}

        {step === 2 ? (
          <div className="field">
            <label>CAT mapping</label>
            <select
              value={mappingId}
              onChange={(e) => setMappingId(e.target.value)}
            >
              {mappings.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.items.length} bands)
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="space-y-4">
            <fieldset className="space-y-2">
              <legend className="mb-2 text-sm font-semibold">Layout mode</legend>
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--line)] p-3 has-[:checked]:border-[var(--accent)] has-[:checked]:bg-[var(--accent-soft)]/30">
                <input
                  type="radio"
                  name="quote-mode"
                  checked={mode === "full"}
                  onChange={() => setMode("full")}
                  className="mt-1"
                />
                <span>
                  <strong>Full mode</strong>
                  <span className="mt-0.5 block text-sm text-[var(--ink-soft)]">
                    List every match band from the mapping (
                    {mapping?.items.length ?? 0} lines).
                  </span>
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--line)] p-3 has-[:checked]:border-[var(--accent)] has-[:checked]:bg-[var(--accent-soft)]/30">
                <input
                  type="radio"
                  name="quote-mode"
                  checked={mode === "total"}
                  onChange={() => setMode("total")}
                  className="mt-1"
                />
                <span>
                  <strong>Total mode</strong>
                  <span className="mt-0.5 block text-sm text-[var(--ink-soft)]">
                    Show one combined total line using the mapping weights.
                  </span>
                </span>
              </label>
            </fieldset>

            <div>
              <label className="mb-2 block text-sm font-semibold">
                Quote document (optional)
              </label>
              {templateFile ? (
                <div className="mb-2 rounded-xl border border-[var(--line)] bg-white p-3 text-sm">
                  <p className="font-medium">{templateFile.name}</p>
                  <Button
                    type="button"
                    variant="ghost"
                    className="mt-1"
                    onClick={() => setTemplateFile(null)}
                  >
                    Remove
                  </Button>
                </div>
              ) : null}
              <label className="inline-flex cursor-pointer items-center rounded-xl border border-[var(--line)] bg-white px-3.5 py-2 text-sm font-semibold hover:border-[var(--accent)]">
                Upload .xlsx / .docx / .pdf
                <input
                  type="file"
                  accept=".xlsx,.xls,.docx,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    void onDocUpload(e.target.files?.[0] ?? null);
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
          </div>
        ) : null}

        <div className="mt-5 flex flex-wrap gap-2">
          {step > 1 ? (
            <Button
              type="button"
              variant="secondary"
              onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
            >
              Back
            </Button>
          ) : (
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
          )}
          {step < 3 ? (
            <Button
              type="button"
              onClick={() => {
                if (step === 1 && !name.trim()) {
                  return alert("Enter a template name.");
                }
                if (step === 2 && !mappingId) {
                  return alert("Select a mapping.");
                }
                setStep((s) => (s === 1 ? 2 : 3));
              }}
            >
              Next
            </Button>
          ) : (
            <Button type="button" onClick={finish}>
              Save template
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function InvoicesTemplatesSection({
  draft,
  setDraft,
  onSave,
}: {
  draft: Client;
  setDraft: (c: Client) => void;
  onSave: () => void;
}) {
  async function upload(file: File | null) {
    if (!file) return;
    try {
      const stored = await fileToStoredTemplate(file, "invoice");
      setDraft({ ...draft, invoiceTemplateFile: stored });
    } catch (err) {
      alert(err instanceof Error ? err.message : "Upload failed.");
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-[var(--ink-soft)]">
        Upload invoice templates and set default billing text for the invoicing
        wizard.
      </p>

      <TemplateFileCard
        title="Invoice template file"
        file={draft.invoiceTemplateFile ?? null}
        onUpload={(f) => void upload(f)}
        onClear={() => setDraft({ ...draft, invoiceTemplateFile: null })}
      />

      <div className="panel max-w-2xl space-y-3 p-5">
        <h3 className="font-semibold">Invoice text defaults</h3>
        <p className="text-sm text-[var(--ink-soft)]">
          Used when creating invoices for this client.
        </p>
        <div className="field">
          <label>Bill from</label>
          <textarea
            rows={3}
            value={draft.invoiceTemplate.billFrom}
            onChange={(e) =>
              setDraft({
                ...draft,
                invoiceTemplate: {
                  ...draft.invoiceTemplate,
                  billFrom: e.target.value,
                },
              })
            }
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="field">
            <label>Payment terms</label>
            <input
              value={draft.invoiceTemplate.paymentTerms}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  invoiceTemplate: {
                    ...draft.invoiceTemplate,
                    paymentTerms: e.target.value,
                  },
                })
              }
            />
          </div>
          <div className="field">
            <label>Net payment days</label>
            <input
              type="number"
              value={draft.invoiceTemplate.dueDays}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  invoiceTemplate: {
                    ...draft.invoiceTemplate,
                    dueDays: Number(e.target.value) || 0,
                  },
                })
              }
            />
          </div>
        </div>
        <div className="field">
          <label>Footer note</label>
          <textarea
            rows={2}
            value={draft.invoiceTemplate.footerNote}
            onChange={(e) =>
              setDraft({
                ...draft,
                invoiceTemplate: {
                  ...draft.invoiceTemplate,
                  footerNote: e.target.value,
                },
              })
            }
          />
        </div>
      </div>

      <Button type="button" onClick={onSave}>
        Save invoice settings
      </Button>
    </div>
  );
}

function TemplateFileCard({
  title,
  file,
  onUpload,
  onClear,
}: {
  title: string;
  file: StoredTemplateFile | null;
  onUpload: (file: File | null) => void;
  onClear: () => void;
}) {
  return (
    <div className="panel max-w-md p-5">
      <h3 className="mb-3 font-semibold">{title}</h3>
      {file ? (
        <div className="mb-3 rounded-xl border border-[var(--line)] bg-white p-3 text-sm">
          <p className="font-medium">{file.name}</p>
          <p className="text-[var(--ink-soft)]">
            {formatFileSize(file.size)} · uploaded{" "}
            {formatDate(file.uploadedAt.slice(0, 10))}
          </p>
          <div className="mt-2 flex gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => downloadStoredFile(file)}
            >
              Download
            </Button>
            <Button type="button" variant="ghost" onClick={onClear}>
              Remove
            </Button>
          </div>
        </div>
      ) : (
        <p className="mb-3 text-sm text-[var(--ink-soft)]">No file uploaded.</p>
      )}
      <label className="inline-flex cursor-pointer items-center rounded-xl border border-[var(--line)] bg-white px-3.5 py-2 text-sm font-semibold hover:border-[var(--accent)]">
        Upload file
        <input
          type="file"
          accept=".xlsx,.xls,.docx,.pdf"
          className="hidden"
          onChange={(e) => {
            onUpload(e.target.files?.[0] ?? null);
            e.target.value = "";
          }}
        />
      </label>
    </div>
  );
}
