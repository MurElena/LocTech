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
import { useStore } from "@/lib/store";
import {
  LANGUAGES,
  PROJECT_STATUSES,
  linguistName,
  projectCost,
  projectMargin,
  uid,
  type Assignment,
  type Client,
  type Linguist,
  type Project,
  type Quote,
  type QuoteLine,
} from "@/lib/types";
import { buildQuoteLineFromAnalysis } from "@/lib/quote-pricing";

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

  const cost = projectCost(project);
  const margin = projectMargin(project);

  return (
    <div>
      <PageHeader
        eyebrow={client?.name ?? "Project"}
        title={project.name}
        description={`${project.sourceLang} → ${project.targetLangs.join(", ")} · ${project.wordCount.toLocaleString()} words`}
        actions={
          <>
            <StatusBadge status={project.status} />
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
        <Metric label="Revenue" value={formatMoney(project.revenue, project.currency)} />
        <Metric label="Linguist cost" value={formatMoney(cost, project.currency)} />
        <Metric label="Margin" value={`${margin.toFixed(1)}%`} />
        <Metric label="Deadline" value={formatDate(project.deadline)} />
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
          project={project}
          onSave={upsertProject}
          clients={data.clients}
        />
      ) : null}
      {tab === "quotes" ? (
        <QuotesTab
          project={project}
          clientName={client?.name}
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
  onSave,
  clients,
}: {
  project: Project;
  onSave: (project: Project) => void;
  clients: Client[];
}) {
  const [draft, setDraft] = useState(project);

  useEffect(() => {
    setDraft(project);
  }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="panel max-w-3xl space-y-4 p-5">
      <div className="field">
        <label>Name</label>
        <input
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="field">
          <label>Client</label>
          <select
            value={draft.clientId}
            onChange={(e) => setDraft({ ...draft, clientId: e.target.value })}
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
            value={draft.status}
            onChange={(e) =>
              setDraft({
                ...draft,
                status: e.target.value as typeof draft.status,
                completedAt:
                  e.target.value === "completed"
                    ? draft.completedAt ?? new Date().toISOString().slice(0, 10)
                    : draft.completedAt,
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
            value={draft.sourceLang}
            onChange={(e) => setDraft({ ...draft, sourceLang: e.target.value })}
          >
            {LANGUAGES.map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </div>
        <div className="field sm:col-span-2">
          <label>Targets (comma-separated)</label>
          <input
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
      <div className="grid gap-4 sm:grid-cols-4">
        <div className="field">
          <label>Words</label>
          <input
            type="number"
            value={draft.wordCount}
            onChange={(e) =>
              setDraft({ ...draft, wordCount: Number(e.target.value) || 0 })
            }
          />
        </div>
        <div className="field">
          <label>Revenue</label>
          <input
            type="number"
            step="0.01"
            value={draft.revenue}
            onChange={(e) =>
              setDraft({ ...draft, revenue: Number(e.target.value) || 0 })
            }
          />
        </div>
        <div className="field">
          <label>Currency</label>
          <input
            value={draft.currency}
            onChange={(e) =>
              setDraft({ ...draft, currency: e.target.value.toUpperCase() })
            }
          />
        </div>
        <div className="field">
          <label>Deadline</label>
          <input
            type="date"
            value={draft.deadline}
            onChange={(e) => setDraft({ ...draft, deadline: e.target.value })}
          />
        </div>
      </div>
      <div className="field">
        <label>Tags</label>
        <input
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
        <label>Description</label>
        <textarea
          rows={4}
          value={draft.description ?? ""}
          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
        />
      </div>
      <Button
        type="button"
        onClick={() => {
          onSave(draft);
          alert("Project saved.");
        }}
      >
        Save project info
      </Button>
    </div>
  );
}

function QuotesTab({
  project,
  clientName,
  onAdd,
}: {
  project: Project;
  clientName?: string;
  onAdd: (quote: Quote) => void;
}) {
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

  function downloadQuote(quote: Quote) {
    const client = { id: project.clientId, name: clientName ?? "Client" };
    downloadText(
      `${quote.number}.txt`,
      buildQuoteDocument(project, client, quote),
    );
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
          Create client quotes and download them as text files.
        </p>
        <Button type="button" onClick={() => setOpen(true)}>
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
                <h3 className="font-semibold">{q.number}</h3>
                <p className="text-sm text-[var(--ink-soft)]">
                  Created {formatDate(q.createdAt)} · Valid until{" "}
                  {formatDate(q.validUntil)}
                </p>
              </div>
              <div className="text-right">
                <p className="text-lg font-semibold">
                  {formatMoney(q.total, q.currency)}
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  className="mt-2"
                  onClick={() => downloadQuote(q)}
                >
                  Download
                </Button>
              </div>
            </div>
            <div className="mt-4 table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Service</th>
                    <th>Pair</th>
                    <th>Words</th>
                    <th>Unit</th>
                    <th>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {q.lines.map((l) => (
                    <tr key={l.id}>
                      <td>{l.serviceTag}</td>
                      <td>
                        {l.sourceLang}→{l.targetLang}
                      </td>
                      <td>{l.words.toLocaleString()}</td>
                      <td>{formatMoney(l.unitPrice, l.currency || q.currency)}</td>
                      <td>{formatMoney(l.amount, l.currency || q.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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
