"use client";

import { useMemo } from "react";
import { CashflowDashboard } from "@/components/CashflowDashboard";
import { PageHeader, Stat } from "@/components/ui";
import { trackedByCurrency } from "@/lib/cashflow";
import { formatMoney } from "@/lib/format";
import { useStore } from "@/lib/store";
import { linguistName, projectMargin } from "@/lib/types";

export default function DashboardsPage() {
  const { data, getClient } = useStore();

  const metrics = useMemo(() => {
    const active = data.projects.filter((p) => p.status === "ongoing");
    const tracked = trackedByCurrency(data);

    const byClient = data.clients
      .flatMap((c) => {
        const projects = data.projects.filter(
          (p) =>
            p.clientId === c.id &&
            p.status !== "cancelled" &&
            p.status !== "quote",
        );
        const byCurrency = new Map<string, { revenue: number; count: number }>();
        for (const project of projects) {
          const currency = project.currency || "EUR";
          const row = byCurrency.get(currency) ?? { revenue: 0, count: 0 };
          row.revenue += project.revenue;
          row.count += 1;
          byCurrency.set(currency, row);
        }
        return [...byCurrency.entries()].map(([currency, row]) => ({
          id: `${c.id}:${currency}`,
          name: c.name,
          currency,
          revenue: row.revenue,
          count: row.count,
        }));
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
        const spend = new Map<string, number>();
        for (const assignment of assignments) {
          const currency = assignment.currency || "EUR";
          spend.set(currency, (spend.get(currency) ?? 0) + assignment.cost);
        }
        const total = [...spend.values()].reduce((sum, value) => sum + value, 0);
        return {
          id: l.id,
          name: linguistName(l),
          status: l.status,
          jobs: assignments.length,
          spend: [...spend.entries()].sort((a, b) => a[0].localeCompare(b[0])),
          total,
          quality: l.qualityScore,
          deadline: l.deadlineScore,
        };
      })
      .sort((a, b) => b.total - a.total);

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

    const maxClientRev = new Map<string, number>();
    for (const row of byClient) {
      maxClientRev.set(
        row.currency,
        Math.max(maxClientRev.get(row.currency) ?? 0, row.revenue),
      );
    }
    const maxStatus = Math.max(...byStatus.map((s) => s.count), 1);

    return {
      active: active.length,
      tracked,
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
        description="Cashflow, cost, margin, and the month’s downloadable reports."
      />

      <CashflowDashboard data={data} />

      <div className="mb-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Active projects" value={metrics.active} />
        <Stat
          label="Tracked revenue"
          value={
            metrics.tracked.length
              ? metrics.tracked
                  .map((row) => formatMoney(row.revenue, row.currency))
                  .join(" · ")
              : formatMoney(0, "EUR")
          }
          hint="Ongoing + completed, by currency"
        />
        <Stat
          label="Margin by currency"
          value={
            metrics.tracked.length
              ? metrics.tracked
                  .map((row) => `${row.currency} ${row.margin.toFixed(1)}%`)
                  .join(" · ")
              : "—"
          }
          hint={
            metrics.tracked.length
              ? metrics.tracked
                  .map((row) => `${row.currency} cost ${formatMoney(row.cost, row.currency)}`)
                  .join(" · ")
              : "No completed or ongoing work"
          }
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
                    {formatMoney(c.revenue, c.currency)} · {c.count} jobs
                  </span>
                </div>
                <div className="score-bar">
                  <span
                    style={{
                      width: `${(c.revenue / (metrics.maxClientRev.get(c.currency) || 1)) * 100}%`,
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
                    <td>
                      {l.spend.length
                        ? l.spend
                            .map(([currency, amount]) => formatMoney(amount, currency))
                            .join(" · ")
                        : formatMoney(0, "EUR")}
                    </td>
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
