"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Button, EmptyState, PageHeader, Tag } from "@/components/ui";
import { localIso } from "@/lib/billing";
import { formatDate, formatMoney } from "@/lib/format";
import { useStore } from "@/lib/store";
import {
  DEFAULT_INVOICE_TEMPLATE,
  roundMoney,
  uid,
  type Invoice,
  type InvoiceBillingStatus,
  type InvoiceLine,
  type Project,
} from "@/lib/types";

const INVOICE_STATUSES: { value: InvoiceBillingStatus; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "invoiced", label: "Invoiced" },
  { value: "paid", label: "Paid" },
  { value: "overdue", label: "Overdue" },
];

function InvoiceStatusBadge({ status }: { status: InvoiceBillingStatus }) {
  const cls =
    status === "invoiced"
      ? "bg-[var(--good-soft)] text-[var(--good)]"
      : status === "paid"
        ? "bg-[var(--accent-soft)] text-[var(--accent)]"
        : status === "overdue"
          ? "bg-[var(--rose-soft)] text-[var(--rose)]"
          : "bg-[var(--amber-soft)] text-[var(--amber)]";
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${cls}`}
    >
      {status}
    </span>
  );
}

export default function InvoicingPage() {
  const { data, getClient, getInvoice, createInvoice, setProjectsInvoiceStatus } =
    useStore();
  const [clientId, setClientId] = useState("all");
  const [billingStatus, setBillingStatus] = useState<
    InvoiceBillingStatus | "all"
  >("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [bulkStatus, setBulkStatus] = useState<InvoiceBillingStatus>("invoiced");
  const [wizardOpen, setWizardOpen] = useState(false);
  const [viewInvoiceId, setViewInvoiceId] = useState<string | null>(null);

  const rows = useMemo(() => {
    return data.projects
      .filter((p) => p.status !== "cancelled" && p.status !== "quote")
      .filter((p) => (clientId === "all" ? true : p.clientId === clientId))
      .filter((p) =>
        billingStatus === "all" ? true : p.invoiceStatus === billingStatus,
      )
      .filter((p) => {
        if (from && p.createdAt < from) return false;
        if (to && p.createdAt > to) return false;
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [data.projects, clientId, billingStatus, from, to]);

  const selectedProjects = useMemo(() => {
    const open = data.projects.filter(
      (p) => selected.includes(p.id) && p.invoiceStatus === "open",
    );
    if (!open.length) return [];
    const client = open[0].clientId;
    if (open.some((p) => p.clientId !== client)) return [];
    return open;
  }, [data.projects, selected]);

  function toggle(id: string) {
    setSelected((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    );
  }

  function toggleAll() {
    const ids = rows.map((p) => p.id);
    const allSelected = ids.length > 0 && ids.every((id) => selected.includes(id));
    setSelected(allSelected ? [] : ids);
  }

  const viewing = viewInvoiceId ? getInvoice(viewInvoiceId) : null;

  return (
    <div>
      <PageHeader
        eyebrow="Billing"
        title="Invoicing"
        description={
          selected.length > 1
            ? `${selected.length} selected. Change their status, or create an invoice from the open lines of one client.`
            : "Open projects become Overdue after the 10th of the month following the project due date."
        }
        actions={
          <Button
            type="button"
            disabled={selectedProjects.length === 0}
            onClick={() => setWizardOpen(true)}
          >
            Create invoice
            {selectedProjects.length ? ` (${selectedProjects.length})` : ""}
          </Button>
        }
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="field">
          <label>Client</label>
          <select
            value={clientId}
            onChange={(e) => {
              setClientId(e.target.value);
              setSelected([]);
            }}
          >
            <option value="all">All clients</option>
            {data.clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Status</label>
          <select
            value={billingStatus}
            onChange={(e) =>
              setBillingStatus(e.target.value as InvoiceBillingStatus | "all")
            }
          >
            <option value="all">All</option>
            {INVOICE_STATUSES.map((status) => (
              <option key={status.value} value={status.value}>
                {status.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>From</label>
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </div>
        <div className="field">
          <label>To</label>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </div>
      </div>

      {selected.length > 1 ? (
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <div className="field min-w-40">
            <label htmlFor="bulk-status">Change status</label>
            <select
              id="bulk-status"
              value={bulkStatus}
              onChange={(e) =>
                setBulkStatus(e.target.value as InvoiceBillingStatus)
              }
            >
              {INVOICE_STATUSES.map((status) => (
                <option key={status.value} value={status.value}>
                  {status.label}
                </option>
              ))}
            </select>
          </div>
          <Button
            type="button"
            variant="secondary"
            onClick={() => setProjectsInvoiceStatus(selected, bulkStatus)}
          >
            Apply to {selected.length}
          </Button>
        </div>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState
          title="No billable projects"
          description="Completed or ongoing projects appear here once they exist."
        />
      ) : (
        <div className="panel table-wrap fade-up">
          <table className="data">
            <thead>
              <tr>
                <th className="w-10">
                  <input
                    type="checkbox"
                    aria-label="Select all"
                    checked={
                      rows.length > 0 &&
                      rows.every((p) => selected.includes(p.id))
                    }
                    onChange={toggleAll}
                  />
                </th>
                <th>Project</th>
                <th>Client</th>
                <th>Created</th>
                <th>Revenue</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr
                  key={p.id}
                  className={p.invoiceStatus === "overdue" ? "row-overdue" : undefined}
                >
                  <td>
                    <input
                      type="checkbox"
                      checked={selected.includes(p.id)}
                      onChange={(e) => {
                        e.stopPropagation();
                        toggle(p.id);
                      }}
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`Select ${p.name}`}
                    />
                  </td>
                  <td>
                    <Link
                      href={`/projects/${p.id}`}
                      className="font-semibold text-[var(--accent)] hover:underline"
                    >
                      {p.name}
                    </Link>
                  </td>
                  <td>{getClient(p.clientId)?.name ?? "—"}</td>
                  <td>{formatDate(p.createdAt)}</td>
                  <td>{formatMoney(p.revenue, p.currency)}</td>
                  <td>
                    <InvoiceStatusBadge status={p.invoiceStatus} />
                  </td>
                  <td>
                    {p.invoiceId &&
                    (p.invoiceStatus === "invoiced" ||
                      p.invoiceStatus === "paid") ? (
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => setViewInvoiceId(p.invoiceId!)}
                      >
                        Open invoice
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {wizardOpen ? (
        <InvoiceWizard
          projects={selectedProjects}
          onClose={() => setWizardOpen(false)}
          onCreate={(invoice) => {
            createInvoice(invoice);
            setSelected([]);
            setWizardOpen(false);
            setViewInvoiceId(invoice.id);
          }}
        />
      ) : null}

      {viewing ? (
        <InvoiceViewer
          invoice={viewing}
          onClose={() => setViewInvoiceId(null)}
        />
      ) : null}
    </div>
  );
}

function InvoiceWizard({
  projects,
  onClose,
  onCreate,
}: {
  projects: Project[];
  onClose: () => void;
  onCreate: (invoice: Invoice) => void;
}) {
  const { getClient } = useStore();
  const client = getClient(projects[0]?.clientId ?? "");
  const template = client?.invoiceTemplate ?? DEFAULT_INVOICE_TEMPLATE;
  const currency = client?.currency ?? projects[0]?.currency ?? "EUR";

  const [notes, setNotes] = useState("");
  const [paymentTerms, setPaymentTerms] = useState(template.paymentTerms);
  const [footerNote, setFooterNote] = useState(template.footerNote);
  const [billFrom, setBillFrom] = useState(template.billFrom);
  const [lines, setLines] = useState<InvoiceLine[]>(() =>
    projects.map((p) => ({
      id: uid("il"),
      projectId: p.id,
      description: `${p.name} — ${p.sourceLang}→${p.targetLangs.join(", ")}`,
      amount: p.revenue,
    })),
  );

  const total = roundMoney(lines.reduce((s, l) => s + l.amount, 0));
  const today = new Date();
  const due = new Date(today);
  due.setDate(due.getDate() + (template.dueDays || 30));

  if (!client || !projects.length) {
    return (
      <div className="modal-backdrop" onClick={onClose}>
        <div className="modal" onClick={(e) => e.stopPropagation()}>
          <p>Select at least one project for a single client.</p>
          <Button type="button" className="mt-4" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal max-w-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="brand-mark mb-1 text-2xl">Create invoice</h3>
        <p className="mb-4 text-sm text-[var(--ink-soft)]">
          Template for <strong>{client.name}</strong> · {lines.length} line
          {lines.length === 1 ? "" : "s"} · Net {template.dueDays} days, payment
          date {formatDate(localIso(due))}
        </p>

        {client.invoiceTemplateFile ? (
          <div className="mb-4 rounded-xl border border-[var(--line)] bg-[var(--accent-soft)]/40 p-3 text-sm">
            <p className="font-medium">Uploaded invoice template on file</p>
            <p className="text-[var(--ink-soft)]">
              {client.invoiceTemplateFile.name}
            </p>
          </div>
        ) : null}

        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          <div className="field sm:col-span-2">
            <label>Bill from (template)</label>
            <textarea
              rows={3}
              value={billFrom}
              onChange={(e) => setBillFrom(e.target.value)}
            />
          </div>
          <div className="field">
            <label>Payment terms</label>
            <input
              value={paymentTerms}
              onChange={(e) => setPaymentTerms(e.target.value)}
            />
          </div>
          <div className="field">
            <label>Bill to</label>
            <input
              readOnly
              value={`${client.name}${
                client.contacts[0]
                  ? ` · ${client.contacts[0].name}${client.contacts[0].email ? ` · ${client.contacts[0].email}` : ""}`
                  : ""
              }`}
            />
          </div>
        </div>

        <div className="mb-4 table-wrap rounded-xl border border-[var(--line)]">
          <table className="data">
            <thead>
              <tr>
                <th>Item (project)</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line, idx) => (
                <tr key={line.id}>
                  <td>
                    <input
                      className="w-full rounded-lg border border-[var(--line)] px-2 py-1.5"
                      value={line.description}
                      onChange={(e) => {
                        const next = [...lines];
                        next[idx] = {
                          ...line,
                          description: e.target.value,
                        };
                        setLines(next);
                      }}
                    />
                    <p className="mt-1 text-xs text-[var(--ink-soft)]">
                      {projects.find((p) => p.id === line.projectId)?.name}
                    </p>
                  </td>
                  <td>
                    <input
                      type="number"
                      step="0.01"
                      className="w-32 rounded-lg border border-[var(--line)] px-2 py-1.5"
                      value={line.amount}
                      onChange={(e) => {
                        const next = [...lines];
                        next[idx] = {
                          ...line,
                          amount: Number(e.target.value) || 0,
                        };
                        setLines(next);
                      }}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="field mb-4">
          <label>Footer note</label>
          <textarea
            rows={2}
            value={footerNote}
            onChange={(e) => setFooterNote(e.target.value)}
          />
        </div>
        <div className="field mb-4">
          <label>Notes (optional)</label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <p className="mb-4 text-lg font-semibold">
          Total: {formatMoney(total, currency)}
        </p>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            onClick={() => {
              const invoice: Invoice = {
                id: uid("inv"),
                number: `INV-${today.getFullYear()}-${String(
                  Math.floor(Math.random() * 9000) + 1000,
                )}`,
                clientId: client.id,
                createdAt: today.toISOString().slice(0, 10),
                dueDate: due.toISOString().slice(0, 10),
                currency,
                lines,
                total,
                paymentTerms,
                footerNote,
                billFrom,
                notes: notes || undefined,
              };
              onCreate(invoice);
            }}
          >
            Issue invoice
          </Button>
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
    </div>
  );
}

function InvoiceViewer({
  invoice,
  onClose,
}: {
  invoice: Invoice;
  onClose: () => void;
}) {
  const { getClient, getProject } = useStore();
  const client = getClient(invoice.clientId);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal max-w-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3 no-print">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">
              Invoice
            </p>
            <h3 className="brand-mark text-2xl">{invoice.number}</h3>
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={() => window.print()}>
              Print
            </Button>
            <Button type="button" variant="ghost" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>

        <div className="space-y-5 text-sm">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="mb-1 text-xs uppercase tracking-wide text-[var(--ink-soft)]">
                From
              </p>
              <pre className="whitespace-pre-wrap font-sans">
                {invoice.billFrom}
              </pre>
            </div>
            <div>
              <p className="mb-1 text-xs uppercase tracking-wide text-[var(--ink-soft)]">
                Bill to
              </p>
              <p className="font-semibold">{client?.name}</p>
              {client?.contacts?.map((c) => (
                <p key={c.id}>
                  {c.name}
                  {c.email ? ` · ${c.email}` : ""}
                </p>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-4 text-[var(--ink-soft)]">
            <Tag>Issued {formatDate(invoice.createdAt)}</Tag>
            <Tag>Due {formatDate(invoice.dueDate)}</Tag>
            <Tag>{invoice.paymentTerms}</Tag>
          </div>

          <div className="table-wrap rounded-xl border border-[var(--line)]">
            <table className="data">
              <thead>
                <tr>
                  <th>Description</th>
                  <th>Project</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {invoice.lines.map((line) => (
                  <tr key={line.id}>
                    <td>{line.description}</td>
                    <td>{getProject(line.projectId)?.name ?? "—"}</td>
                    <td className="font-semibold">
                      {formatMoney(line.amount, invoice.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="text-right text-xl font-semibold">
            Total {formatMoney(invoice.total, invoice.currency)}
          </p>

          {invoice.notes ? (
            <p className="text-[var(--ink-soft)]">{invoice.notes}</p>
          ) : null}
          <p className="border-t border-[var(--line)] pt-3 text-[var(--ink-soft)]">
            {invoice.footerNote}
          </p>
        </div>
      </div>
    </div>
  );
}
