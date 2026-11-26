"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LinguistsMarginPanel } from "@/components/LinguistsMarginPanel";
import {
  Button,
  PageHeader,
  StatusBadge,
  Tag,
} from "@/components/ui";
import { buildPODocument, buildQuoteDocument } from "@/lib/documents";
import { downloadText, formatDate, formatMoney } from "@/lib/format";
import { downloadQuotePdf } from "@/lib/quote-downloads";
import { buildQuoteLineFromAnalysis } from "@/lib/quote-pricing";
import { useStore } from "@/lib/store";
import {
  LANGUAGES,
  PROJECT_STATUSES,
  linguistName,
  primaryContact,
  projectCost,
  projectMargin,
  roundMoney,
  uid,
  type Assignment,
  type Client,
  type Linguist,
  type Project,
  type Quote,
  type QuoteLine,
} from "@/lib/types";
import { downloadFilledQuote } from "@/lib/quote-template";
import { useSessionUserId } from "@/lib/session";
import {
  calculationsWorkbookFromSnapshot,
  deliveryWorkingDays,
  downloadWorkbook,
  maxWordsByLanguage,
  originalStem,
} from "@/lib/xtm-quoting";

type Tab = "info" | "quotes" | "linguists" | "po";

export default function ProjectDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const {
    getProject,
    getClient,
    getLinguist,
    data,
    upsertProject,
    deleteProject,
    addQuote,
    upsertAssignment,
    removeAssignment,
    createPO,
  } = useStore();

  const project = getProject(params.id);
  const client = project ? getClient(project.clientId) : undefined;
  const [tab, setTab] = useState<Tab>("info");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Project | null>(project ?? null);

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("tab");
    if (
      requested === "info" ||
      requested === "quotes" ||
      requested === "linguists" ||
      requested === "po"
    ) {
      setTab(requested);
    }
  }, [params.id]);

  useEffect(() => {
    if (project) setDraft(project);
    setEditing(false);
  }, [project?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!project) {
    return (
      <div className="panel p-8">
        <h1 className="text-xl font-semibold">Project not found</h1>
        <Link href="/projects" className="mt-3 inline-block text-[var(--accent)]">
          Back to projects
        </Link>
      </div>
    );
  }

  const shown = editing && draft ? draft : project;
  const shownClient = getClient(shown.clientId) ?? client;
  const cost = projectCost(shown);
  const margin = projectMargin(shown);

  function saveEdits() {
    if (!draft) return;
    const quotes = draft.quotes.map((quote) => ({
      ...quote,
      total: roundMoney(quote.lines.reduce((sum, line) => sum + line.amount, 0)),
    }));
    const next = { ...draft, quotes };
    upsertProject(next);
    setDraft(next);
    setEditing(false);
  }

  return (
    <div>
      <PageHeader
        eyebrow={shownClient?.name ?? "Project"}
        title={shown.name}
        description={`${shown.sourceLang} → ${shown.targetLangs.join(", ")} · ${shown.wordCount.toLocaleString()} words`}
        actions={
          <>
            <StatusBadge status={shown.status} />
            {editing ? (
              <>
                <Button type="button" onClick={saveEdits}>
                  Save
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setDraft(project);
                    setEditing(false);
                  }}
                >
                  Cancel
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setDraft(structuredClone(project));
                  setEditing(true);
                }}
              >
                Edit
              </Button>
            )}
            <Button
              variant="danger"
              onClick={() => {
                if (confirm("Delete this project?")) {
                  deleteProject(project.id);
                  router.push("/projects");
                }
              }}
            >
              Delete
            </Button>
          </>
        }
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <Metric label="Revenue" value={formatMoney(shown.revenue, shown.currency)} />
        <Metric label="Linguist cost" value={formatMoney(cost, shown.currency)} />
        <Metric label="Margin" value={`${margin.toFixed(1)}%`} />
        <Metric label="Deadline" value={formatDate(shown.deadline)} />
      </div>

      <div className="tabs no-print">
        {(
          [
            ["info", "Project info"],
            ["quotes", "Quotes"],
            ["linguists", "Linguists & margin"],
            ["po", "Purchase orders"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className="tab"
            data-active={tab === id}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "info" ? (
        <InfoTab
          project={shown}
          editing={editing}
          clients={data.clients}
          onChange={setDraft}
        />
      ) : null}
      {tab === "quotes" ? (
        <QuotesTab
          project={shown}
          client={shownClient}
          editing={editing}
          onChange={setDraft}
          onAdd={(quote) => addQuote(project.id, quote)}
        />
      ) : null}
      {tab === "linguists" ? (
        <LinguistsMarginPanel
          project={project}
          linguists={data.linguists}
          clientId={project.clientId}
          getLinguist={getLinguist}
          onUpsert={(a) => upsertAssignment(project.id, a)}
          onRemove={(id) => removeAssignment(project.id, id)}
        />
      ) : null}
      {tab === "po" ? (
        <POTab
          project={project}
          client={client}
          getLinguist={getLinguist}
          onCreatePO={(assignmentId) => createPO(project.id, assignmentId)}
        />
      ) : null}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="panel p-4">
      <p className="text-xs uppercase tracking-wide text-[var(--ink-soft)]">{label}</p>
      <p className="mt-1 text-lg font-semibold">{value}</p>
    </div>
  );
}

function InfoTab({
  project,
  editing,
  clients,
  onChange,
}: {
  project: Project;
  editing: boolean;
  clients: Client[];
  onChange: (project: Project) => void;
}) {
  const clientName =
    clients.find((item) => item.id === project.clientId)?.name ?? "—";

  if (!editing) {
    return (
      <div className="panel max-w-3xl p-5">
        <dl className="grid gap-4 sm:grid-cols-2">
          <InfoItem label="Name" value={project.name} />
          <InfoItem label="Client" value={clientName} />
          <InfoItem
            label="Status"
            value={
              PROJECT_STATUSES.find((status) => status.value === project.status)
                ?.label ?? project.status
            }
          />
          <InfoItem
            label="Languages"
            value={`${project.sourceLang} → ${project.targetLangs.join(", ") || "—"}`}
          />
          <InfoItem label="Words" value={project.wordCount.toLocaleString()} />
          <InfoItem
            label="Revenue"
            value={formatMoney(project.revenue, project.currency)}
          />
          <InfoItem label="Start" value={formatDate(project.startDate)} />
          <InfoItem label="Deadline" value={formatDate(project.deadline)} />
          <InfoItem
            label="Tags"
            value={project.tags.length ? project.tags.join(", ") : "—"}
          />
        </dl>
        {project.description ? (
          <p className="mt-4 whitespace-pre-wrap text-sm text-[var(--ink-soft)]">
            {project.description}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="panel max-w-3xl space-y-4 p-5">
      <div className="field">
        <label>Name</label>
        <input
          value={project.name}
          onChange={(e) => onChange({ ...project, name: e.target.value })}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="field">
          <label>Client</label>
          <select
            value={project.clientId}
            onChange={(e) => onChange({ ...project, clientId: e.target.value })}
          >
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Status</label>
          <select
            value={project.status}
            onChange={(e) =>
              onChange({
                ...project,
                status: e.target.value as typeof project.status,
                completedAt:
                  e.target.value === "completed"
                    ? project.completedAt ?? new Date().toISOString().slice(0, 10)
                    : project.completedAt,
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
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="field">
          <label>Source</label>
          <select
            value={project.sourceLang}
            onChange={(e) => onChange({ ...project, sourceLang: e.target.value })}
          >
            {LANGUAGES.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </div>
        <div className="field sm:col-span-2">
          <label>Targets (comma-separated)</label>
          <input
            value={project.targetLangs.join(", ")}
            onChange={(e) =>
              onChange({
                ...project,
                targetLangs: e.target.value
                  .split(",")
                  .map((s) => s.trim().toUpperCase())
                  .filter(Boolean),
              })
            }
          />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="field">
          <label>Words</label>
          <input
            type="number"
            value={project.wordCount}
            onChange={(e) =>
              onChange({ ...project, wordCount: Number(e.target.value) || 0 })
            }
          />
        </div>
        <div className="field">
          <label>Revenue</label>
          <input
            type="number"
            step="0.01"
            value={project.revenue}
            onChange={(e) =>
              onChange({ ...project, revenue: Number(e.target.value) || 0 })
            }
          />
        </div>
        <div className="field">
          <label>Currency</label>
          <input
            value={project.currency}
            onChange={(e) =>
              onChange({ ...project, currency: e.target.value.toUpperCase() })
            }
          />
        </div>
        <div className="field">
          <label>Deadline</label>
          <input
            type="date"
            value={project.deadline}
            onChange={(e) => onChange({ ...project, deadline: e.target.value })}
          />
        </div>
      </div>
      <div className="field">
        <label>Tags</label>
        <input
          value={project.tags.join(", ")}
          onChange={(e) =>
            onChange({
              ...project,
              tags: e.target.value
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
            })
          }
        />
      </div>
      <div className="field">
        <label>Description</label>
        <textarea
          rows={4}
          value={project.description ?? ""}
          onChange={(e) => onChange({ ...project, description: e.target.value })}
        />
      </div>
      <div className="field max-w-xs">
        <label>Start</label>
        <input
          type="date"
          value={project.startDate}
          onChange={(e) => onChange({ ...project, startDate: e.target.value })}
        />
      </div>
    </div>
  );
}

function InfoItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]">
        {label}
      </dt>
      <dd className="mt-1 font-medium">{value}</dd>
    </div>
  );
}

function replaceQuote(project: Project, quote: Quote) {
  return {
    ...project,
    quotes: project.quotes.map((item) => (item.id === quote.id ? quote : item)),
  };
}

function withLineAmount(line: QuoteLine): QuoteLine {
  const quantity = line.unit === "per_word" ? line.words : line.quantity;
  return {
    ...line,
    quantity,
    amount: roundMoney(line.unitPrice * quantity),
  };
}

function QuotesTab({
  project,
  client,
  editing,
  onChange,
  onAdd,
}: {
  project: Project;
  client: Client | undefined;
  editing: boolean;
  onChange: (project: Project) => void;
  onAdd: (quote: Quote) => void;
}) {
  const { data } = useStore();
  const sessionUserId = useSessionUserId();
  const sessionUser = data.account.users.find((item) => item.id === sessionUserId);
  const [open, setOpen] = useState(false);
  const [lines, setLines] = useState<QuoteLine[]>([
    buildQuoteLineFromAnalysis({
      serviceTag: "Translation",
      sourceLang: project.sourceLang,
      targetLang: project.targetLangs[0] ?? "DE",
      words: project.wordCount || 1000,
      fallbackCurrency: project.currency,
    }),
  ]);
  const [notes, setNotes] = useState("");
  const [currency, setCurrency] = useState(project.currency);

  const total = lines.reduce((s, l) => s + l.amount, 0);

  function quoteFiles(quote: Quote) {
    const days = quote.xtm
      ? deliveryWorkingDays(maxWordsByLanguage(quote.lines))
      : null;
    return {
      quoteNumber: quote.number,
      projectName: project.name,
      clientName: client?.name ?? "Client",
      contactName: client ? primaryContact(client)?.name : undefined,
      createdAt: quote.createdAt,
      lines: quote.lines,
      deliveryDays: days,
      notes: quote.notes,
    };
  }

  function downloadQuote(quote: Quote) {
    downloadText(
      `${quote.number}.txt`,
      buildQuoteDocument(project, client, quote),
    );
  }

  async function downloadExcel(quote: Quote) {
    const stem = quote.xtm ? originalStem(quote.xtm.fileName) : quote.number;
    const contact = client ? primaryContact(client) : undefined;
    const uploaded = client?.quoteTemplates.find(
      (item) => item.id === quote.templateFileId,
    )?.templateFile;
    const legacy =
      quote.templateFileId === "legacy-upload" ? client?.quoteTemplateFile : null;
    const templateFile = uploaded ?? legacy;
    try {
      await downloadFilledQuote(
        `Quote_${stem}.xlsx`,
        {
          quoteNumber: quote.number,
          projectName: project.name,
          clientName: client?.name ?? "Client",
          contactName: contact?.name,
          contactDetails: [contact?.email, contact?.phone].filter(Boolean).join(", "),
          userName: sessionUser
            ? `${sessionUser.firstName} ${sessionUser.lastName}`
            : "",
          currency: quote.currency,
          createdAt: quote.createdAt,
          deliveryDays: deliveryWorkingDays(maxWordsByLanguage(quote.lines)),
          lines: quote.lines.map((line) => ({
            service: line.serviceTag,
            language: `${line.sourceLang}-${line.targetLang}`,
            quantity: line.unit === "per_word" ? line.words : line.quantity,
            unitPrice: line.unitPrice,
          })),
        },
        templateFile && /\.xlsx$/i.test(templateFile.name)
          ? templateFile.dataUrl
          : undefined,
      );
    } catch (error) {
      alert(error instanceof Error ? error.message : "Could not build the quote.");
    }
  }

  async function downloadPdf(quote: Quote) {
    const stem = quote.xtm ? originalStem(quote.xtm.fileName) : quote.number;
    await downloadQuotePdf({
      ...quoteFiles(quote),
      filename: `Quote_${stem}.pdf`,
    });
  }

  function downloadCalculations(quote: Quote) {
    if (!quote.xtm) return;
    downloadWorkbook(
      calculationsWorkbookFromSnapshot({
        snapshot: quote.xtm,
        lines: quote.lines,
        projectName: project.name,
        clientName: client?.name ?? "Client",
        sourceLang: project.sourceLang,
      }),
      `${originalStem(quote.xtm.fileName)}_Analysis.xlsx`,
    );
  }

  function updateQuote(quote: Quote) {
    const total = roundMoney(quote.lines.reduce((sum, line) => sum + line.amount, 0));
    onChange(replaceQuote(project, { ...quote, total }));
  }

  function createQuote() {
    const today = new Date();
    const valid = new Date(today);
    valid.setDate(valid.getDate() + 14);
    const quote: Quote = {
      id: uid("q"),
      number: `Q-${today.getFullYear()}-${String(Math.floor(Math.random() * 9000) + 1000)}`,
      createdAt: today.toISOString().slice(0, 10),
      validUntil: valid.toISOString().slice(0, 10),
      currency,
      lines,
      total: Math.round(total * 100) / 100,
      notes: notes || undefined,
    };
    onAdd(quote);
    setOpen(false);
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-between gap-3">
        <p className="text-[var(--ink-soft)]">
          {editing
            ? "Change quote details, then save from the top of the page."
            : "Saved quotes can be downloaded as calculations, Excel, or PDF."}
        </p>
        <Button
          type="button"
          onClick={() => {
            if (!editing) {
              setOpen(true);
              return;
            }
            const today = new Date();
            const valid = new Date(today);
            valid.setDate(valid.getDate() + 14);
            const quote: Quote = {
              id: uid("q"),
              number: `Q-${today.getFullYear()}-${String(Math.floor(Math.random() * 9000) + 1000)}`,
              createdAt: today.toISOString().slice(0, 10),
              validUntil: valid.toISOString().slice(0, 10),
              currency: project.currency,
              lines: [
                buildQuoteLineFromAnalysis({
                  serviceTag: "Translation",
                  sourceLang: project.sourceLang,
                  targetLang: project.targetLangs[0] ?? "DE",
                  words: project.wordCount || 1000,
                  fallbackCurrency: project.currency,
                }),
              ],
              total: 0,
            };
            quote.total = roundMoney(
              quote.lines.reduce((sum, line) => sum + line.amount, 0),
            );
            onChange({ ...project, quotes: [...project.quotes, quote] });
          }}
        >
          New quote
        </Button>
      </div>

      {project.quotes.length === 0 ? (
        <div className="panel p-6 text-[var(--ink-soft)]">No quotes yet.</div>
      ) : (
        project.quotes.map((q) => (
          <div key={q.id} className="panel p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                {editing ? (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="field">
                      <label>Quote number</label>
                      <input
                        value={q.number}
                        onChange={(e) => updateQuote({ ...q, number: e.target.value })}
                      />
                    </div>
                    <div className="field">
                      <label>Valid until</label>
                      <input
                        type="date"
                        value={q.validUntil}
                        onChange={(e) =>
                          updateQuote({ ...q, validUntil: e.target.value })
                        }
                      />
                    </div>
                    <div className="field">
                      <label>Currency</label>
                      <input
                        value={q.currency}
                        onChange={(e) =>
                          updateQuote({
                            ...q,
                            currency: e.target.value.toUpperCase(),
                            lines: q.lines.map((line) => ({
                              ...line,
                              currency: e.target.value.toUpperCase(),
                            })),
                          })
                        }
                      />
                    </div>
                  </div>
                ) : (
                  <>
                    <h3 className="font-semibold">{q.number}</h3>
                    <p className="text-sm text-[var(--ink-soft)]">
                      Created {formatDate(q.createdAt)} · Valid until{" "}
                      {formatDate(q.validUntil)}
                      {q.templateName ? ` · ${q.templateName}` : ""}
                    </p>
                  </>
                )}
              </div>
              <div className="text-right">
                <p className="text-lg font-semibold">
                  {formatMoney(
                    roundMoney(q.lines.reduce((sum, line) => sum + line.amount, 0)),
                    q.currency,
                  )}
                </p>
                {editing ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="mt-2"
                    onClick={() =>
                      onChange({
                        ...project,
                        quotes: project.quotes.filter((item) => item.id !== q.id),
                      })
                    }
                  >
                    Remove quote
                  </Button>
                ) : (
                  <div className="mt-2 flex flex-wrap justify-end gap-2">
                    {q.xtm ? (
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => downloadCalculations(q)}
                      >
                        Calculations Excel
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => downloadExcel(q)}
                    >
                      Excel quote
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => void downloadPdf(q)}
                    >
                      PDF quote
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => downloadQuote(q)}
                    >
                      Text
                    </Button>
                  </div>
                )}
              </div>
            </div>
            <div className="mt-4 table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Service</th>
                    <th>Pair</th>
                    <th>Words</th>
                    <th>Unit price</th>
                    <th>Amount</th>
                    {editing ? <th /> : null}
                  </tr>
                </thead>
                <tbody>
                  {q.lines.map((line) => (
                    <tr key={line.id}>
                      <td>
                        {editing ? (
                          <input
                            className="w-full min-w-36 rounded-lg border border-[var(--line)] px-2 py-1"
                            value={line.description}
                            onChange={(e) =>
                              updateQuote({
                                ...q,
                                lines: q.lines.map((item) =>
                                  item.id === line.id
                                    ? { ...item, description: e.target.value }
                                    : item,
                                ),
                              })
                            }
                          />
                        ) : (
                          line.description || line.serviceTag
                        )}
                      </td>
                      <td>
                        {editing ? (
                          <input
                            className="w-28 rounded-lg border border-[var(--line)] px-2 py-1"
                            value={line.serviceTag}
                            onChange={(e) =>
                              updateQuote({
                                ...q,
                                lines: q.lines.map((item) =>
                                  item.id === line.id
                                    ? { ...item, serviceTag: e.target.value }
                                    : item,
                                ),
                              })
                            }
                          />
                        ) : (
                          line.serviceTag
                        )}
                      </td>
                      <td>
                        {editing ? (
                          <span className="flex gap-1">
                            <input
                              className="w-16 rounded-lg border border-[var(--line)] px-2 py-1"
                              value={line.sourceLang}
                              onChange={(e) =>
                                updateQuote({
                                  ...q,
                                  lines: q.lines.map((item) =>
                                    item.id === line.id
                                      ? {
                                          ...item,
                                          sourceLang: e.target.value.toUpperCase(),
                                        }
                                      : item,
                                  ),
                                })
                              }
                            />
                            <input
                              className="w-16 rounded-lg border border-[var(--line)] px-2 py-1"
                              value={line.targetLang}
                              onChange={(e) =>
                                updateQuote({
                                  ...q,
                                  lines: q.lines.map((item) =>
                                    item.id === line.id
                                      ? {
                                          ...item,
                                          targetLang: e.target.value.toUpperCase(),
                                        }
                                      : item,
                                  ),
                                })
                              }
                            />
                          </span>
                        ) : (
                          `${line.sourceLang}→${line.targetLang}`
                        )}
                      </td>
                      <td>
                        {editing ? (
                          <input
                            type="number"
                            step="any"
                            className="w-24 rounded-lg border border-[var(--line)] px-2 py-1"
                            value={line.words}
                            onChange={(e) =>
                              updateQuote({
                                ...q,
                                lines: q.lines.map((item) =>
                                  item.id === line.id
                                    ? withLineAmount({
                                        ...item,
                                        words: Number(e.target.value) || 0,
                                      })
                                    : item,
                                ),
                              })
                            }
                          />
                        ) : (
                          line.words.toLocaleString()
                        )}
                      </td>
                      <td>
                        {editing ? (
                          <input
                            type="number"
                            step="0.0001"
                            className="w-24 rounded-lg border border-[var(--line)] px-2 py-1"
                            value={line.unitPrice}
                            onChange={(e) =>
                              updateQuote({
                                ...q,
                                lines: q.lines.map((item) =>
                                  item.id === line.id
                                    ? withLineAmount({
                                        ...item,
                                        unitPrice: Number(e.target.value) || 0,
                                      })
                                    : item,
                                ),
                              })
                            }
                          />
                        ) : (
                          formatMoney(line.unitPrice, line.currency || q.currency)
                        )}
                      </td>
                      <td>{formatMoney(line.amount, line.currency || q.currency)}</td>
                      {editing ? (
                        <td>
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() =>
                              updateQuote({
                                ...q,
                                lines: q.lines.filter((item) => item.id !== line.id),
                              })
                            }
                          >
                            Remove
                          </Button>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {editing ? (
              <div className="mt-3 space-y-3">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    updateQuote({
                      ...q,
                      lines: [
                        ...q.lines,
                        buildQuoteLineFromAnalysis({
                          serviceTag: "Translation",
                          sourceLang: project.sourceLang,
                          targetLang: project.targetLangs[0] ?? "DE",
                          words: 0,
                          fallbackCurrency: q.currency,
                        }),
                      ],
                    })
                  }
                >
                  Add line
                </Button>
                <div className="field">
                  <label>Notes</label>
                  <textarea
                    rows={2}
                    value={q.notes ?? ""}
                    onChange={(e) =>
                      updateQuote({ ...q, notes: e.target.value || undefined })
                    }
                  />
                </div>
              </div>
            ) : q.notes ? (
              <p className="mt-3 whitespace-pre-wrap text-sm text-[var(--ink-soft)]">
                {q.notes}
              </p>
            ) : null}
          </div>
        ))
      )}

      {open ? (
        <div className="modal-backdrop" onClick={() => setOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3 className="mb-4 text-lg font-semibold">Create quote</h3>
            <div className="mb-3 field">
              <label>Currency</label>
              <input
                value={currency}
                onChange={(e) => setCurrency(e.target.value.toUpperCase())}
              />
            </div>
            {lines.map((line, idx) => (
              <div key={line.id} className="mb-3 grid gap-2 sm:grid-cols-4">
                <div className="field sm:col-span-2">
                  <label>Description</label>
                  <input
                    value={line.description}
                    onChange={(e) => {
                      const next = [...lines];
                      next[idx] = { ...line, description: e.target.value };
                      setLines(next);
                    }}
                  />
                </div>
                <div className="field">
                  <label>Qty</label>
                  <input
                    type="number"
                    value={line.quantity}
                    onChange={(e) => {
                      const quantity = Number(e.target.value) || 0;
                      const next = [...lines];
                      next[idx] = {
                        ...line,
                        quantity,
                        words: quantity,
                        amount: Math.round(quantity * line.unitPrice * 100) / 100,
                      };
                      setLines(next);
                    }}
                  />
                </div>
                <div className="field">
                  <label>Unit price</label>
                  <input
                    type="number"
                    step="0.001"
                    value={line.unitPrice}
                    onChange={(e) => {
                      const unitPrice = Number(e.target.value) || 0;
                      const next = [...lines];
                      next[idx] = {
                        ...line,
                        unitPrice,
                        amount: Math.round(line.quantity * unitPrice * 100) / 100,
                      };
                      setLines(next);
                    }}
                  />
                </div>
              </div>
            ))}
            <div className="mb-3 flex gap-2">
              <Button
                type="button"
                variant="secondary"
                onClick={() =>
                  setLines([
                    ...lines,
                    buildQuoteLineFromAnalysis({
                      serviceTag: "Translation",
                      sourceLang: project.sourceLang,
                      targetLang: project.targetLangs[0] ?? "DE",
                      words: 0,
                      fallbackCurrency: currency,
                    }),
                  ])
                }
              >
                Add line
              </Button>
            </div>
            <div className="field mb-4">
              <label>Notes</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
            <p className="mb-4 font-semibold">
              Total: {formatMoney(total, currency)}
            </p>
            <div className="flex gap-2">
              <Button type="button" onClick={createQuote}>
                Save quote
              </Button>
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function POTab({
  project,
  client,
  getLinguist,
  onCreatePO,
}: {
  project: Project;
  client: Client | undefined;
  getLinguist: (id: string) => Linguist | undefined;
  onCreatePO: (assignmentId: string) => string | null;
}) {
  return (
    <div className="space-y-4">
      <p className="text-[var(--ink-soft)]">
        Generate a purchase order per assignment, then download it for the linguist.
      </p>
      {project.assignments.length === 0 ? (
        <div className="panel p-6 text-[var(--ink-soft)]">
          Assign linguists before creating POs.
        </div>
      ) : (
        project.assignments.map((a) => {
          const lng = getLinguist(a.linguistId);
          if (!lng) return null;
          return (
            <div key={a.id} className="panel p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold">{linguistName(lng)}</h3>
                  <p className="text-sm text-[var(--ink-soft)]">
                    {a.role} · {formatMoney(a.cost, a.currency)}
                  </p>
                  {a.poNumber ? (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Tag>{a.poNumber}</Tag>
                      <Tag>Created {formatDate(a.poCreatedAt ?? "")}</Tag>
                    </div>
                  ) : (
                    <p className="mt-2 text-sm text-[var(--amber)]">No PO yet</p>
                  )}
                </div>
                <div className="flex gap-2">
                  {!a.poNumber ? (
                    <Button type="button" onClick={() => onCreatePO(a.id)}>
                      Create PO
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        const refreshed = {
                          ...a,
                          poNumber: a.poNumber,
                          poCreatedAt: a.poCreatedAt,
                        };
                        downloadText(
                          `${a.poNumber}.txt`,
                          buildPODocument(project, client, lng, refreshed),
                        );
                      }}
                    >
                      Download PO
                    </Button>
                  )}
                </div>
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
