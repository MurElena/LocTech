"use client";

import { useMemo } from "react";
import { PageHeader, Stat } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import { useStore } from "@/lib/store";
import {
  linguistName,
  projectCost,
  projectMargin,
} from "@/lib/types";

export default function DashboardsPage() {
  const { data, getClient } = useStore();

  const metrics = useMemo(() => {
    const active = data.projects.filter((p) => p.status === "ongoing");
    const completed = data.projects.filter((p) => p.status === "completed");
    const revenue = [...active, ...completed].reduce(
      (s, p) => s + p.revenue,
      0,
    );
    const cost = [...active, ...completed].reduce(
      (s, p) => s + projectCost(p),
      0,
    );
    const margin = revenue ? ((revenue - cost) / revenue) * 100 : 0;

    const byClient = data.clients
      .map((c) => {
        const projects = data.projects.filter(
          (p) => p.clientId === c.id && p.status !== "cancelled",
        );
        const rev = projects.reduce((s, p) => s + p.revenue, 0);
        return { id: c.id, name: c.name, revenue: rev, count: projects.length };
      })
      .sort((a, b) => b.revenue - a.revenue);

    const byStatus = ["ongoing", "quote", "completed", "cancelled"].map(
      (status) => ({
        status,
        count: data.projects.filter((p) => p.status === status).length,
      }),
    );

    const linguistLoad = data.linguists
      .map((l) => {
        const assignments = data.projects.flatMap((p) =>
          p.assignments
            .filter((a) => a.linguistId === l.id)
            .map((a) => ({ ...a, project: p })),
        );
        const spend = assignments.reduce((s, a) => s + a.cost, 0);
        return {
          id: l.id,
          name: linguistName(l),
          status: l.status,
          jobs: assignments.length,
          spend,
          quality: l.qualityScore,
          deadline: l.deadlineScore,
        };
      })
      .sort((a, b) => b.spend - a.spend);

    const marginLeaders = data.projects
      .filter((p) => p.status === "ongoing" || p.status === "completed")
      .map((p) => ({
        id: p.id,
        name: p.name,
        client: getClient(p.clientId)?.name ?? "—",
        margin: projectMargin(p),
        revenue: p.revenue,
        currency: p.currency,
      }))
      .sort((a, b) => b.margin - a.margin)
      .slice(0, 6);

    const maxClientRev = Math.max(...byClient.map((c) => c.revenue), 1);
    const maxStatus = Math.max(...byStatus.map((s) => s.count), 1);

    return {
      active: active.length,
      completed: completed.length,
      revenue,
      cost,
      margin,
      byClient,
      byStatus,
      linguistLoad,
      marginLeaders,
      maxClientRev,
      maxStatus,
      approved: data.linguists.filter((l) => l.status === "approved").length,
    };
  }, [data, getClient]);

  return (
    <div>
      <PageHeader
        eyebrow="Insights"
        title="Dashboards"
        description="A lean view of revenue, margin, client mix, and linguist load."
      />

      <div className="mb-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Active projects" value={metrics.active} />
        <Stat
          label="Tracked revenue"
          value={formatMoney(metrics.revenue, "EUR")}
          hint="Ongoing + completed"
        />
        <Stat
          label="Blended margin"
          value={`${metrics.margin.toFixed(1)}%`}
          hint={`Cost ${formatMoney(metrics.cost, "EUR")}`}
        />
        <Stat
          label="Approved linguists"
          value={metrics.approved}
          hint={`${data.linguists.length} in database`}
        />
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <section className="panel p-5 fade-up">
          <h2 className="mb-4 text-lg font-semibold">Revenue by client</h2>
          <div className="space-y-3">
            {metrics.byClient.map((c) => (
              <div key={c.id}>
                <div className="mb-1 flex justify-between text-sm">
                  <span className="font-medium">{c.name}</span>
                  <span className="text-[var(--ink-soft)]">
                    {formatMoney(c.revenue, "EUR")} · {c.count} jobs
                  </span>
                </div>
                <div className="score-bar">
                  <span
                    style={{
                      width: `${(c.revenue / metrics.maxClientRev) * 100}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="panel p-5 fade-up">
          <h2 className="mb-4 text-lg font-semibold">Pipeline by status</h2>
          <div className="space-y-3">
            {metrics.byStatus.map((s) => (
              <div key={s.status}>
                <div className="mb-1 flex justify-between text-sm capitalize">
                  <span className="font-medium">{s.status}</span>
                  <span className="text-[var(--ink-soft)]">{s.count}</span>
                </div>
                <div className="score-bar">
                  <span
                    style={{
                      width: `${(s.count / metrics.maxStatus) * 100}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="panel p-5 fade-up">
          <h2 className="mb-4 text-lg font-semibold">Margin leaders</h2>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Project</th>
                  <th>Client</th>
                  <th>Revenue</th>
                  <th>Margin</th>
                </tr>
              </thead>
              <tbody>
                {metrics.marginLeaders.map((p) => (
                  <tr key={p.id}>
                    <td className="font-medium">{p.name}</td>
                    <td>{p.client}</td>
                    <td>{formatMoney(p.revenue, p.currency)}</td>
                    <td className="font-semibold">{p.margin.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel p-5 fade-up">
          <h2 className="mb-4 text-lg font-semibold">Linguist load & spend</h2>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Linguist</th>
                  <th>Jobs</th>
                  <th>Spend</th>
                  <th>Q / D</th>
                </tr>
              </thead>
              <tbody>
                {metrics.linguistLoad.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <div className="font-medium">{l.name}</div>
                      <div className="text-xs capitalize text-[var(--ink-soft)]">
                        {l.status}
                      </div>
                    </td>
                    <td>{l.jobs}</td>
                    <td>{formatMoney(l.spend, "EUR")}</td>
                    <td>
                      {l.quality.toFixed(1)} / {l.deadline.toFixed(1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      </div>
  );
}
