"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { EmptyState, PageHeader, StatusBadge, Tag } from "@/components/ui";
import { formatDate, formatMoney } from "@/lib/format";
import { useStore } from "@/lib/store";
import { projectMargin, type ProjectStatus } from "@/lib/types";

export default function ProjectsPage() {
  const { data, getClient } = useStore();
  const [q, setQ] = useState("");
  const [clientId, setClientId] = useState("all");
  const [status, setStatus] = useState<ProjectStatus | "all">("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [tag, setTag] = useState("");

  const allTags = useMemo(() => {
    const set = new Set<string>();
    data.projects.forEach((p) => p.tags.forEach((t) => set.add(t)));
    return [...set].sort();
  }, [data.projects]);

  const projects = useMemo(() => {
    return data.projects
      .filter((p) => (status === "all" ? true : p.status === status))
      .filter((p) => (clientId === "all" ? true : p.clientId === clientId))
      .filter((p) => (tag ? p.tags.includes(tag) : true))
      .filter((p) => {
        if (from && p.createdAt < from) return false;
        if (to && p.createdAt > to) return false;
        return true;
      })
      .filter((p) => {
        const hay =
          `${p.name} ${getClient(p.clientId)?.name ?? ""} ${p.tags.join(" ")}`.toLowerCase();
        return hay.includes(q.toLowerCase());
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [data.projects, status, clientId, tag, from, to, q, getClient]);

  return (
    <div>
      <PageHeader
        eyebrow="Delivery"
        title="Projects"
        description="Track client work from quote through delivery."
        actions={
          <Link
            href="/projects/new"
            className="rounded-xl bg-[var(--accent)] px-3.5 py-2 text-sm font-semibold !text-white"
          >
            New project
          </Link>
        }
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <div className="field xl:col-span-2">
          <label htmlFor="search">Search</label>
          <input
            id="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Project or client…"
          />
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
          <label htmlFor="status">Status</label>
          <select
            id="status"
            value={status}
            onChange={(e) => setStatus(e.target.value as ProjectStatus | "all")}
          >
            <option value="all">All</option>
            <option value="ongoing">Ongoing</option>
            <option value="quote">Quote</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="tag">Tag</label>
          <select id="tag" value={tag} onChange={(e) => setTag(e.target.value)}>
            <option value="">All tags</option>
            {allTags.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="from">From</label>
          <input
            id="from"
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="to">To</label>
          <input
            id="to"
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </div>
      </div>

      {projects.length === 0 ? (
        <EmptyState
          title="No projects match"
          description="Try another filter or create a new project."
        />
      ) : (
        <div className="panel table-wrap fade-up">
          <table className="data">
            <thead>
              <tr>
                <th>Project</th>
                <th>Client</th>
                <th>Languages</th>
                <th>Created</th>
                <th>Deadline</th>
                <th>Revenue</th>
                <th>Margin</th>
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
                      {p.tags.slice(0, 3).map((t) => (
                        <Tag key={t}>{t}</Tag>
                      ))}
                    </div>
                  </td>
                  <td>{getClient(p.clientId)?.name ?? "—"}</td>
                  <td>
                    {p.sourceLang} → {p.targetLangs.join(", ")}
                  </td>
                  <td>{formatDate(p.createdAt)}</td>
                  <td>{formatDate(p.deadline)}</td>
                  <td>{formatMoney(p.revenue, p.currency)}</td>
                  <td>{projectMargin(p).toFixed(1)}%</td>
                  <td>
                    <StatusBadge status={p.status} />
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
