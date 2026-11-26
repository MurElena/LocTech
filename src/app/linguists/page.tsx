"use client";

import Link from "next/link";
import { useMemo, useState, type MouseEvent } from "react";
import {
  EmptyState,
  PageHeader,
  ScoreMeter,
  StatusBadge,
  Tag,
} from "@/components/ui";
import { formatMoney } from "@/lib/format";
import { useStore } from "@/lib/store";
import {
  LINGUIST_STATUSES,
  formatPairs,
  linguistName,
  unitLabel,
  type Linguist,
  type LinguistStatus,
} from "@/lib/types";

type CardTab = "overview" | "rates";

export default function LinguistsPage() {
  const { data, getClient } = useStore();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<LinguistStatus | "all">("all");
  const [clientId, setClientId] = useState("all");
  const [lang, setLang] = useState("");
  const [sort, setSort] = useState<"quality" | "name">("quality");
  const [view, setView] = useState<"table" | "cards">("table");

  const list = useMemo(() => {
    const filtered = data.linguists
      .filter((l) => (status === "all" ? true : l.status === status))
      .filter((l) =>
        clientId === "all" ? true : l.approvedClientIds.includes(clientId),
      )
      .filter((l) => {
        if (!lang) return true;
        const needle = lang.toUpperCase();
        return l.languagePairs.some(
          (p) => p.sourceLang === needle || p.targetLang === needle,
        );
      })
      .filter((l) => {
        const clientNames = l.approvedClientIds
          .map((id) => getClient(id)?.name ?? "")
          .join(" ");
        const hay =
          `${l.firstName} ${l.lastName} ${l.email} ${l.country} ${formatPairs(l.languagePairs)} ${l.previousProjects.join(" ")} ${clientNames}`.toLowerCase();
        return hay.includes(q.toLowerCase());
      });

    return filtered.sort((a, b) => {
      if (sort === "quality") {
        return b.qualityScore - a.qualityScore || a.lastName.localeCompare(b.lastName);
      }
      return a.lastName.localeCompare(b.lastName);
    });
  }, [data.linguists, status, clientId, lang, q, sort, getClient]);

  return (
    <div>
      <PageHeader
        eyebrow="Vendor database"
        title="Linguists"
        description="Filter by client and status, sort by quality, browse pairs and rates."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-xl border border-[var(--line)] bg-white p-1">
              <button
                type="button"
                onClick={() => setView("table")}
                className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${
                  view === "table"
                    ? "bg-[var(--accent)] text-white"
                    : "text-[var(--ink-soft)]"
                }`}
              >
                Table
              </button>
              <button
                type="button"
                onClick={() => setView("cards")}
                className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${
                  view === "cards"
                    ? "bg-[var(--accent)] text-white"
                    : "text-[var(--ink-soft)]"
                }`}
              >
                Cards
              </button>
            </div>
            <Link
              href="/linguists/new"
              className="rounded-xl bg-[var(--accent)] px-3.5 py-2 text-sm font-semibold !text-white"
            >
              New linguist
            </Link>
          </div>
        }
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <div className="field xl:col-span-2">
          <label htmlFor="q">Search</label>
          <input
            id="q"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Name, email, pair, client…"
          />
        </div>
        <div className="field">
          <label htmlFor="status">Status</label>
          <select
            id="status"
            value={status}
            onChange={(e) => setStatus(e.target.value as LinguistStatus | "all")}
          >
            <option value="all">All statuses</option>
            {LINGUIST_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="client">Client</label>
          <select
            id="client"
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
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
          <label htmlFor="sort">Sort</label>
          <select
            id="sort"
            value={sort}
            onChange={(e) => setSort(e.target.value as "quality" | "name")}
          >
            <option value="quality">Higher quality first</option>
            <option value="name">Name A–Z</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="lang">Language</label>
          <input
            id="lang"
            value={lang}
            onChange={(e) => setLang(e.target.value)}
            placeholder="e.g. DE"
          />
        </div>
      </div>

      {list.length === 0 ? (
        <EmptyState
          title="No linguists found"
          description="Adjust filters or add someone new to the vendor database."
        />
      ) : view === "table" ? (
        <div className="panel table-wrap fade-up">
          <table className="data">
            <thead>
              <tr>
                <th>Name</th>
                <th>Surname</th>
                <th>Language pair(s)</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {list.map((linguist) => (
                <tr key={linguist.id}>
                  <td>
                    <Link
                      href={`/linguists/${linguist.id}`}
                      className="font-semibold text-[var(--accent)] hover:underline"
                    >
                      {linguist.firstName}
                    </Link>
                  </td>
                  <td>{linguist.lastName}</td>
                  <td>{formatPairs(linguist.languagePairs)}</td>
                  <td>
                    <StatusBadge status={linguist.status} kind="linguist" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {list.map((l) => (
            <LinguistCard key={l.id} linguist={l} />
          ))}
        </div>
      )}
    </div>
  );
}

function LinguistCard({ linguist }: { linguist: Linguist }) {
  const { getClient } = useStore();
  const [tab, setTab] = useState<CardTab>("overview");

  function stop(e: MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
  }

  const approved = linguist.approvedClientIds
    .map((id) => getClient(id))
    .filter(Boolean);
  const banned = (linguist.bannedClientIds ?? [])
    .map((id) => getClient(id))
    .filter(Boolean);

  return (
    <div className="panel flex flex-col p-5 transition hover:border-[var(--accent)]">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <Link
            href={`/linguists/${linguist.id}`}
            className="text-lg font-semibold text-[var(--ink)] hover:text-[var(--accent)]"
          >
            {linguistName(linguist)}
          </Link>
          <p className="text-sm text-[var(--ink-soft)]">
            {linguist.country} · {linguist.email}
          </p>
        </div>
        <StatusBadge status={linguist.status} kind="linguist" />
      </div>

      <div className="mb-3 flex gap-1" onClick={stop}>
        <button
          type="button"
          className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
            tab === "overview"
              ? "bg-[var(--accent-soft)] text-[var(--accent)]"
              : "text-[var(--ink-soft)] hover:bg-[var(--accent-soft)]"
          }`}
          onClick={() => setTab("overview")}
        >
          Overview
        </button>
        <button
          type="button"
          className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
            tab === "rates"
              ? "bg-[var(--accent-soft)] text-[var(--accent)]"
              : "text-[var(--ink-soft)] hover:bg-[var(--accent-soft)]"
          }`}
          onClick={() => setTab("rates")}
        >
          Rates ({linguist.rates.length})
        </button>
      </div>

      {tab === "overview" ? (
        <>
          <div className="mb-3">
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--ink-soft)]">
              Language pairs
            </p>
            <div className="flex flex-wrap gap-1.5">
              {linguist.languagePairs.map((p) => (
                <Tag key={p.id}>
                  {p.sourceLang}→{p.targetLang}
                </Tag>
              ))}
            </div>
          </div>

          <div className="mb-3">
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--ink-soft)]">
              Approved for
            </p>
            {approved.length === 0 ? (
              <p className="text-sm text-[var(--ink-soft)]">No client approvals</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {approved.map((c) => (
                  <span
                    key={c!.id}
                    className="inline-flex items-center gap-1 rounded-xl border border-[var(--accent)] bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent)]"
                  >
                    <span aria-hidden>✓</span>
                    {c!.name}
                  </span>
                ))}
              </div>
            )}
          </div>

          {banned.length > 0 ? (
            <div className="mb-3">
              <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[var(--ink-soft)]">
                Banned from
              </p>
              <div className="flex flex-wrap gap-1.5">
                {banned.map((c) => (
                  <span
                    key={c!.id}
                    className="inline-flex rounded-xl border border-[var(--rose)] bg-[var(--rose-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--rose)]"
                  >
                    {c!.name}
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          <div className="grid gap-3">
            <ScoreMeter label="Quality" score={linguist.qualityScore} />
            <ScoreMeter label="Deadline" score={linguist.deadlineScore} />
          </div>

          {linguist.previousProjects.length > 0 ? (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {linguist.previousProjects.map((tag) => (
                <Tag key={tag}>{tag}</Tag>
              ))}
            </div>
          ) : null}
        </>
      ) : (
        <div className="table-wrap">
          {linguist.rates.length === 0 ? (
            <p className="text-sm text-[var(--ink-soft)]">No rates on file.</p>
          ) : (
            <table className="data text-sm">
              <thead>
                <tr>
                  <th>Service</th>
                  <th>Pair</th>
                  <th>Unit</th>
                  <th>Rate</th>
                </tr>
              </thead>
              <tbody>
                {linguist.rates.map((r) => (
                  <tr key={r.id}>
                    <td>{r.service}</td>
                    <td>
                      {r.sourceLang}→{r.targetLang}
                    </td>
                    <td>{unitLabel(r.unit)}</td>
                    <td className="font-semibold">
                      {formatMoney(r.amount, r.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      <div className="mt-4 pt-3 border-t border-[var(--line)]">
        <Link
          href={`/linguists/${linguist.id}`}
          className="text-sm font-semibold text-[var(--accent)] hover:underline"
        >
          Open profile
        </Link>
      </div>
    </div>
  );
}
