"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ClientQuotesTab } from "@/components/ClientQuotesTab";
import { ClientTemplatesTab } from "@/components/ClientTemplatesTab";
import { Button, PageHeader, StatusBadge, Tag } from "@/components/ui";
import {
  downloadRatesTemplate,
  exportPriceListRates,
  parsePriceListRatesFile,
} from "@/lib/excel-rates";
import { incomingItems, withNetPaymentDays } from "@/lib/cashflow";
import { formatDate, formatMoney } from "@/lib/format";
import { useStore } from "@/lib/store";
import {
  LANGUAGES,
  SERVICE_TAG_SUGGESTIONS,
  primaryContact,
  uid,
  unitLabel,
  type Client,
  type ClientContact,
  type PriceList,
  type PriceListRate,
  type PriceUnit,
} from "@/lib/types";

export default function ClientDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { getClient, upsertClient, data } = useStore();
  const client = getClient(params.id);
  const [tab, setTab] = useState<string>("overview");
  const [draft, setDraft] = useState<Client | null>(null);

  useEffect(() => {
    if (client) setDraft(client);
  }, [client?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const projects = useMemo(
    () =>
      data.projects
        .filter((p) => p.clientId === params.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [data.projects, params.id],
  );
  const netDates = useMemo(
    () => incomingItems(data).filter((item) => item.clientId === params.id),
    [data, params.id],
  );

  if (!client || !draft) {
    return (
      <div className="panel p-8">
        <h1 className="text-xl font-semibold">Client not found</h1>
        <Link href="/clients" className="mt-3 inline-block text-[var(--accent)]">
          Back to clients
        </Link>
      </div>
    );
  }

  const contact = primaryContact(draft);
  const activePriceList = draft.priceLists.find((p) => p.id === tab);

  const tabs: { id: string; label: string }[] = [
    { id: "overview", label: "Overview" },
    { id: "projects", label: `Projects (${projects.length})` },
    { id: "quotes", label: `Quotes (${draft.quotes?.length ?? 0})` },
    { id: "templates", label: "Templates" },
    ...draft.priceLists.map((pl) => ({
      id: pl.id,
      label: `${pl.serviceTag} (${pl.rates.length})`,
    })),
    { id: "new-price-list", label: "+ New price list" },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Client"
        title={client.name}
        description={
          contact
            ? `${contact.name}${contact.email ? ` · ${contact.email}` : ""}${
                draft.contacts.length > 1
                  ? ` · +${draft.contacts.length - 1} more`
                  : ""
              }`
            : "No contact on file"
        }
        actions={
          <Button
            variant="secondary"
            onClick={() => {
              upsertClient(draft);
              alert("Client saved.");
            }}
          >
            Save client
          </Button>
        }
      />

      <div className="tabs">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            className="tab"
            data-active={tab === item.id}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "overview" ? (
        <OverviewTab
          draft={draft}
          setDraft={setDraft}
          projectCount={projects.length}
          netDates={netDates}
        />
      ) : null}

      {tab === "projects" ? (
        <div className="panel table-wrap">
          {projects.length === 0 ? (
            <p className="p-6 text-[var(--ink-soft)]">No projects for this client.</p>
          ) : (
            <table className="data">
              <thead>
                <tr>
                  <th>Project</th>
                  <th>Languages</th>
                  <th>Deadline</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {projects.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Link
                        href={`/projects/${p.id}`}
                        className="font-semibold text-[var(--accent)] hover:underline"
                      >
                        {p.name}
                      </Link>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {p.tags.map((t) => (
                          <Tag key={t}>{t}</Tag>
                        ))}
                      </div>
                    </td>
                    <td>
                      {p.sourceLang} → {p.targetLangs.join(", ")}
                    </td>
                    <td>{formatDate(p.deadline)}</td>
                    <td>
                      <StatusBadge status={p.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div className="border-t border-[var(--line)] p-4">
            <Button
              type="button"
              onClick={() => router.push(`/projects/new?client=${client.id}`)}
            >
              New project for client
            </Button>
          </div>
        </div>
      ) : null}

      {tab === "quotes" ? (
        <ClientQuotesTab
          draft={draft}
          setDraft={setDraft}
          onPersist={(next) => {
            upsertClient(next);
          }}
        />
      ) : null}

      {tab === "templates" ? (
        <ClientTemplatesTab
          draft={draft}
          setDraft={setDraft}
          onSave={() => {
            upsertClient(draft);
            alert("Templates saved.");
          }}
        />
      ) : null}

      {tab === "new-price-list" ? (
        <NewPriceListTab
          draft={draft}
          setDraft={setDraft}
          onCreated={(listId) => setTab(listId)}
        />
      ) : null}

      {activePriceList ? (
        <PriceListTab
          list={activePriceList}
          draft={draft}
          setDraft={setDraft}
          onSave={() => {
            const updated = {
              ...draft,
              priceLists: draft.priceLists.map((pl) =>
                pl.id === activePriceList.id
                  ? {
                      ...pl,
                      updatedAt: new Date().toISOString().slice(0, 10),
                    }
                  : pl,
              ),
            };
            setDraft(updated);
            upsertClient(updated);
            alert(`${activePriceList.serviceTag} price list saved.`);
          }}
          onDelete={() => {
            if (!confirm(`Delete the ${activePriceList.serviceTag} price list?`)) {
              return;
            }
            const updated = {
              ...draft,
              priceLists: draft.priceLists.filter(
                (pl) => pl.id !== activePriceList.id,
              ),
            };
            setDraft(updated);
            upsertClient(updated);
            setTab("overview");
          }}
        />
      ) : null}
    </div>
  );
}

function OverviewTab({
  draft,
  setDraft,
  projectCount,
  netDates,
}: {
  draft: Client;
  setDraft: (c: Client) => void;
  projectCount: number;
  netDates: ReturnType<typeof incomingItems>;
}) {
  function updateContact(index: number, patch: Partial<ClientContact>) {
    setDraft({
      ...draft,
      contacts: draft.contacts.map((c, i) =>
        i === index ? { ...c, ...patch } : c,
      ),
    });
  }

  return (
    <div className="panel max-w-3xl space-y-4 p-5">
      <div className="field">
        <label>Client name</label>
        <input
          value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        />
      </div>

      <div>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="font-semibold">Contacts</h3>
          <Button
            type="button"
            variant="secondary"
            onClick={() =>
              setDraft({
                ...draft,
                contacts: [
                  ...draft.contacts,
                  { id: uid("ct"), name: "", email: "" },
                ],
              })
            }
          >
            Add contact
          </Button>
        </div>
        <div className="space-y-3">
          {draft.contacts.length === 0 ? (
            <p className="text-sm text-[var(--ink-soft)]">No contacts yet.</p>
          ) : (
            draft.contacts.map((contact, idx) => (
              <div
                key={contact.id}
                className="grid gap-2 rounded-xl border border-[var(--line)] bg-white p-3 sm:grid-cols-2"
              >
                <div className="field">
                  <label>Name</label>
                  <input
                    value={contact.name}
                    onChange={(e) =>
                      updateContact(idx, { name: e.target.value })
                    }
                  />
                </div>
                <div className="field">
                  <label>Email</label>
                  <input
                    value={contact.email ?? ""}
                    onChange={(e) =>
                      updateContact(idx, { email: e.target.value })
                    }
                  />
                </div>
                <div className="field">
                  <label>Role</label>
                  <input
                    value={contact.role ?? ""}
                    onChange={(e) =>
                      updateContact(idx, { role: e.target.value })
                    }
                  />
                </div>
                <div className="field">
                  <label>Phone</label>
                  <input
                    value={contact.phone ?? ""}
                    onChange={(e) =>
                      updateContact(idx, { phone: e.target.value })
                    }
                  />
                </div>
                <div className="sm:col-span-2">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        contacts: draft.contacts.filter((_, i) => i !== idx),
                      })
                    }
                  >
                    Remove
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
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
            min={0}
            value={draft.invoiceTemplate.dueDays}
            onChange={(e) =>
              setDraft({
                ...draft,
                invoiceTemplate: withNetPaymentDays(
                  draft.invoiceTemplate,
                  Number(e.target.value),
                ),
              })
            }
          />
        </div>
      </div>
      <p className="text-sm text-[var(--ink-soft)]">
        The net payment date is the invoice date plus these days. Work that is
        not invoiced yet uses the project date plus the same number of days.
      </p>

      <div>
        <h3 className="mb-2 font-semibold">Net payment dates</h3>
        {netDates.length ? (
          <div className="table-wrap rounded-xl border border-[var(--line)]">
            <table className="data">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Issued</th>
                  <th>Net days</th>
                  <th>Net payment date</th>
                  <th>Amount</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {netDates.map((item) => (
                  <tr key={item.id}>
                    <td className="font-medium">{item.reference}</td>
                    <td>{formatDate(item.issued)}</td>
                    <td>{item.netDays}</td>
                    <td>{formatDate(item.netPaymentDate)}</td>
                    <td>{formatMoney(item.amount, item.currency)}</td>
                    <td className="capitalize">{item.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-[var(--ink-soft)]">
            No invoices or billable projects yet.
          </p>
        )}
      </div>

      <p className="text-sm text-[var(--ink-soft)]">
        {projectCount} project{projectCount === 1 ? "" : "s"} ·{" "}
        {draft.priceLists.length} price list
        {draft.priceLists.length === 1 ? "" : "s"}
        {draft.priceLists.length
          ? ` (${draft.priceLists.map((p) => p.serviceTag).join(", ")})`
          : ""}
      </p>
    </div>
  );
}

function NewPriceListTab({
  draft,
  setDraft,
  onCreated,
}: {
  draft: Client;
  setDraft: (c: Client) => void;
  onCreated: (listId: string) => void;
}) {
  const { upsertClient } = useStore();
  const [serviceTag, setServiceTag] = useState("Post-editing");
  const [rates, setRates] = useState<PriceListRate[]>([
    {
      id: uid("pr"),
      sourceLang: "EN",
      targetLang: "DE",
      unit: "per_word",
      amount: 0.08,
      currency: draft.currency || "EUR",
    },
  ]);

  return (
    <div className="space-y-4">
      <div className="panel max-w-2xl space-y-4 p-5">
        <h3 className="font-semibold">New price list</h3>
        <p className="text-sm text-[var(--ink-soft)]">
          Price lists are tagged by service type (e.g. Post-editing, Evaluation).
          Saving creates a new tab on this client card.
        </p>
        <div className="field">
          <label>Service type tag</label>
          <input
            list="service-tags"
            value={serviceTag}
            onChange={(e) => setServiceTag(e.target.value)}
            placeholder="e.g. Post-editing"
          />
          <datalist id="service-tags">
            {SERVICE_TAG_SUGGESTIONS.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </div>
        <RateLinesEditor
          rates={rates}
          onChange={setRates}
          defaultCurrency={draft.currency || "EUR"}
        />
        <div className="flex flex-wrap gap-2">
          <label className="inline-flex cursor-pointer items-center rounded-xl border border-[var(--line)] bg-white px-3.5 py-2 text-sm font-semibold hover:border-[var(--accent)]">
            Import Excel rates
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                try {
                  const parsed = await parsePriceListRatesFile(
                    file,
                    draft.currency || "EUR",
                  );
                  if (!parsed.rates.length) {
                    alert("No valid rate rows found.");
                    return;
                  }
                  if (parsed.serviceTag) setServiceTag(parsed.serviceTag);
                  setRates(parsed.rates);
                } catch (err) {
                  alert(err instanceof Error ? err.message : "Upload failed.");
                }
              }}
            />
          </label>
          <Button type="button" variant="secondary" onClick={downloadRatesTemplate}>
            Download template
          </Button>
          <Button
            type="button"
            onClick={() => {
              const tag = serviceTag.trim();
              if (!tag) return alert("Enter a service type tag.");
              if (
                draft.priceLists.some(
                  (p) => p.serviceTag.toLowerCase() === tag.toLowerCase(),
                )
              ) {
                return alert("A price list with this service tag already exists.");
              }
              const today = new Date().toISOString().slice(0, 10);
              const list: PriceList = {
                id: uid("pl"),
                serviceTag: tag,
                rates,
                createdAt: today,
                updatedAt: today,
              };
              const updated = {
                ...draft,
                priceLists: [...draft.priceLists, list],
              };
              setDraft(updated);
              upsertClient(updated);
              onCreated(list.id);
            }}
          >
            Save price list
          </Button>
        </div>
      </div>
    </div>
  );
}

function PriceListTab({
  list,
  draft,
  setDraft,
  onSave,
  onDelete,
}: {
  list: PriceList;
  draft: Client;
  setDraft: (c: Client) => void;
  onSave: () => void;
  onDelete: () => void;
}) {
  function setRates(rates: PriceListRate[]) {
    setDraft({
      ...draft,
      priceLists: draft.priceLists.map((pl) =>
        pl.id === list.id ? { ...pl, rates } : pl,
      ),
    });
  }

  function rename(tag: string) {
    setDraft({
      ...draft,
      priceLists: draft.priceLists.map((pl) =>
        pl.id === list.id ? { ...pl, serviceTag: tag } : pl,
      ),
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="field min-w-[220px]">
          <label>Service type tag</label>
          <input
            list="service-tags-edit"
            value={list.serviceTag}
            onChange={(e) => rename(e.target.value)}
          />
          <datalist id="service-tags-edit">
            {SERVICE_TAG_SUGGESTIONS.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </div>
        <div className="flex flex-wrap gap-2">
          <label className="inline-flex cursor-pointer items-center rounded-xl border border-[var(--line)] bg-white px-3.5 py-2 text-sm font-semibold hover:border-[var(--accent)]">
            Import Excel
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                try {
                  const parsed = await parsePriceListRatesFile(
                    file,
                    draft.currency || "EUR",
                  );
                  if (!parsed.rates.length) {
                    alert("No valid rate rows found.");
                    return;
                  }
                  const replace = confirm(
                    `Import ${parsed.rates.length} rates. OK = replace, Cancel = append.`,
                  );
                  setRates(
                    replace ? parsed.rates : [...list.rates, ...parsed.rates],
                  );
                } catch (err) {
                  alert(err instanceof Error ? err.message : "Upload failed.");
                }
              }}
            />
          </label>
          <Button
            type="button"
            variant="secondary"
            onClick={() =>
              exportPriceListRates(
                list.serviceTag,
                list.rates,
                `${draft.name}-${list.serviceTag}-rates.xlsx`,
              )
            }
            disabled={!list.rates.length}
          >
            Export Excel
          </Button>
          <Button type="button" onClick={onSave}>
            Save price list
          </Button>
          <Button type="button" variant="danger" onClick={onDelete}>
            Delete
          </Button>
        </div>
      </div>

      <div className="panel p-5">
        <RateLinesEditor
          rates={list.rates}
          onChange={setRates}
          defaultCurrency={draft.currency || "EUR"}
        />
      </div>
    </div>
  );
}

function RateLinesEditor({
  rates,
  onChange,
  defaultCurrency,
}: {
  rates: PriceListRate[];
  onChange: (rates: PriceListRate[]) => void;
  defaultCurrency: string;
}) {
  function update(id: string, patch: Partial<PriceListRate>) {
    onChange(rates.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="font-semibold">Rate lines</h4>
        <Button
          type="button"
          variant="secondary"
          onClick={() =>
            onChange([
              ...rates,
              {
                id: uid("pr"),
                sourceLang: "EN",
                targetLang: "DE",
                unit: "per_word",
                amount: 0.1,
                currency: defaultCurrency,
              },
            ])
          }
        >
          Add rate line
        </Button>
      </div>

      {rates.length === 0 ? (
        <p className="text-sm text-[var(--ink-soft)]">No rate lines yet.</p>
      ) : (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Source</th>
                <th>Target</th>
                <th>Unit</th>
                <th>Amount</th>
                <th>Currency</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rates.map((rate) => (
                <tr key={rate.id}>
                  <td>
                    <select
                      className="rounded-lg border border-[var(--line)] px-2 py-1"
                      value={rate.sourceLang}
                      onChange={(e) =>
                        update(rate.id, { sourceLang: e.target.value })
                      }
                    >
                      {LANGUAGES.map((l) => (
                        <option key={l}>{l}</option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select
                      className="rounded-lg border border-[var(--line)] px-2 py-1"
                      value={rate.targetLang}
                      onChange={(e) =>
                        update(rate.id, { targetLang: e.target.value })
                      }
                    >
                      {LANGUAGES.map((l) => (
                        <option key={l}>{l}</option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <select
                      className="rounded-lg border border-[var(--line)] px-2 py-1"
                      value={rate.unit}
                      onChange={(e) =>
                        update(rate.id, {
                          unit: e.target.value as PriceUnit,
                        })
                      }
                    >
                      <option value="per_word">words</option>
                      <option value="per_hour">hours</option>
                    </select>
                  </td>
                  <td>
                    <input
                      type="number"
                      step="0.001"
                      className="w-28 rounded-lg border border-[var(--line)] px-2 py-1"
                      value={rate.amount}
                      onChange={(e) =>
                        update(rate.id, {
                          amount: Number(e.target.value) || 0,
                        })
                      }
                    />
                  </td>
                  <td>
                    <input
                      className="w-20 rounded-lg border border-[var(--line)] px-2 py-1"
                      value={rate.currency}
                      onChange={(e) =>
                        update(rate.id, {
                          currency: e.target.value.toUpperCase(),
                        })
                      }
                    />
                  </td>
                  <td>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-[var(--ink-soft)]">
                        {formatMoney(rate.amount, rate.currency)}/
                        {unitLabel(rate.unit)}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() =>
                          onChange(rates.filter((r) => r.id !== rate.id))
                        }
                      >
                        Remove
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
