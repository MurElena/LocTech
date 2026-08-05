"use client";

import Link from "next/link";
import { PageHeader, Stat, StatusBadge, Tag } from "@/components/ui";
import { daysUntil, formatDate, formatMoney } from "@/lib/format";
import { useStore } from "@/lib/store";
import { projectCost, projectMargin } from "@/lib/types";

export default function HomePage() {
  const { ready, data, getClient } = useStore();
  const ongoing = data.projects
    .filter((p) => p.status === "ongoing")
    .sort((a, b) => a.deadline.localeCompare(b.deadline));
  const quotes = data.projects.filter((p) => p.status === "quote");
  const completed = data.projects.filter((p) => p.status === "completed");
  const avgMargin =
    ongoing.length === 0
      ? 0
      : ongoing.reduce((s, p) => s + projectMargin(p), 0) / ongoing.length;

  if (!ready) {
    return <p className="text-[var(--ink-soft)]">Loading workspace…</p>;
  }

  return (
    <div>
      <PageHeader
        eyebrow="Overview"
        title="Home"
        description="Ongoing work first — deadlines, margins, and who’s assigned."
      />

      <div className="mb-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Ongoing" value={ongoing.length} hint="Active deliveries" />
        <Stat label="In quote" value={quotes.length} hint="Awaiting approval" />
        <Stat label="Completed" value={completed.length} hint="Closed jobs" />
        <Stat
          label="Avg margin"
          value={`${avgMargin.toFixed(1)}%`}
          hint="Across ongoing projects"
        />
      </div>

      <section className="fade-up-delay">
        <div className="mb-4 flex items-end justify-between gap-3">
          <h2 className="text-xl font-semibold tracking-tight">Ongoing projects</h2>
          <Link
            href="/projects"
            className="text-sm font-medium text-[var(--accent)] hover:underline"
          >
            View all
          </Link>
        </div>

        {ongoing.length === 0 ? (
          <div className="panel p-8 text-[var(--ink-soft)]">
            No ongoing projects. Move a quote to ongoing to see it here.
          </div>
        ) : (
          <div className="grid gap-4">
            {ongoing.map((project) => {
              const client = getClient(project.clientId);
              const due = daysUntil(project.deadline);
              const margin = projectMargin(project);
              const cost = projectCost(project);
              return (
                <Link
                  key={project.id}
                  href={`/projects/${project.id}`}
                  className="panel block p-5 transition hover:-translate-y-0.5 hover:border-[var(--accent)]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <StatusBadge status={project.status} />
                        <span className="text-sm text-[var(--ink-soft)]">
                          {client?.name}
                        </span>
                      </div>
                      <h3 className="text-lg font-semibold">{project.name}</h3>
                      <p className="mt-1 text-sm text-[var(--ink-soft)]">
                        {project.sourceLang} → {project.targetLangs.join(", ")} ·{" "}
                        {project.wordCount.toLocaleString()} words ·{" "}
                        {project.assignments.length}{" "}
                        {project.assignments.length === 1
                          ? "linguist"
                          : "linguists"}
                      </p>
                    </div>
                    <div className="text-right text-sm">
                      <p
                        className={`font-semibold ${
                          due < 0
                            ? "text-[var(--rose)]"
                            : due <= 7
                              ? "text-[var(--amber)]"
                              : "text-[var(--ink)]"
                        }`}
                      >
                        {due < 0
                          ? `${Math.abs(due)}d overdue`
                          : due === 0
                            ? "Due today"
                            : `Due in ${due}d`}
                      </p>
                      <p className="text-[var(--ink-soft)]">
                        {formatDate(project.deadline)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 grid gap-3 sm:grid-cols-3">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-[var(--ink-soft)]">
                        Revenue
                      </p>
                      <p className="font-semibold">
                        {formatMoney(project.revenue, project.currency)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs uppercase tracking-wide text-[var(--ink-soft)]">
                        Linguist cost
                      </p>
                      <p className="font-semibold">
                        {formatMoney(cost, project.currency)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs uppercase tracking-wide text-[var(--ink-soft)]">
                        Margin
                      </p>
                      <p
                        className={`font-semibold ${
                          margin < 20
                            ? "text-[var(--amber)]"
                            : "text-[var(--good)]"
                        }`}
                      >
                        {margin.toFixed(1)}%
                      </p>
                    </div>
                  </div>

                  {project.tags.length > 0 ? (
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {project.tags.map((tag) => (
                        <Tag key={tag}>{tag}</Tag>
                      ))}
                    </div>
                  ) : null}
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
