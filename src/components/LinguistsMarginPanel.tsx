"use client";

import { useMemo } from "react";
import { Button, Tag } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import {
  findLinguistRate,
  linguistMatchesQuoteLine,
} from "@/lib/quote-pricing";
import {
  assignmentCost,
  linguistName,
  projectCost,
  projectMargin,
  roundMoney,
  uid,
  type Assignment,
  type Linguist,
  type Project,
  type QuoteLine,
} from "@/lib/types";

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="panel p-4">
      <p className="text-xs uppercase tracking-wide text-[var(--ink-soft)]">
        {label}
      </p>
      <p className="mt-1 text-lg font-semibold">{value}</p>
    </div>
  );
}

export function LinguistsMarginPanel({
  project,
  linguists,
  clientId,
  getLinguist,
  onUpsert,
  onRemove,
}: {
  project: Project;
  linguists: Linguist[];
  clientId: string;
  getLinguist: (id: string) => Linguist | undefined;
  onUpsert: (a: Assignment) => void;
  onRemove: (id: string) => void;
}) {
  const latestQuote = project.quotes[project.quotes.length - 1];
  const lines = latestQuote?.lines ?? [];
  const cost = projectCost(project);
  const margin = projectMargin(project);

  const byService = useMemo(() => {
    const map = new Map<string, QuoteLine[]>();
    for (const line of lines) {
      const list = map.get(line.serviceTag) ?? [];
      list.push(line);
      map.set(line.serviceTag, list);
    }
    return [...map.entries()];
  }, [lines]);

  function assignmentForLine(lineId: string) {
    return project.assignments.find((a) => a.quoteLineId === lineId);
  }

  function assignLinguist(line: QuoteLine, linguistId: string) {
    if (!linguistId) {
      const existing = assignmentForLine(line.id);
      if (existing) onRemove(existing.id);
      return;
    }
    const linguist = getLinguist(linguistId);
    if (!linguist) return;
    const rate = findLinguistRate(
      linguist,
      line.serviceTag,
      line.sourceLang,
      line.targetLang,
    );
    const unit = rate?.unit ?? "per_word";
    const unitPrice = rate?.amount ?? 0;
    const currency = rate?.currency ?? line.currency;
    const words = line.words;
    const hours = unit === "per_hour" ? 1 : 0;
    const existing = assignmentForLine(line.id);
    onUpsert({
      id: existing?.id ?? uid("as"),
      quoteLineId: line.id,
      linguistId,
      role: line.serviceTag,
      rateId: rate?.id,
      sourceLang: line.sourceLang,
      targetLang: line.targetLang,
      words,
      hours,
      unit,
      unitPrice,
      currency,
      cost: assignmentCost({ unit, unitPrice, words, hours }),
      poNumber: existing?.poNumber,
      poCreatedAt: existing?.poCreatedAt,
    });
  }

  if (!latestQuote || lines.length === 0) {
    return (
      <div className="panel p-6 text-[var(--ink-soft)]">
        No quote items on this project yet. Create a quote first (New project →
        Quote step, or the Quotes tab).
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <Metric
          label="Client revenue (quote)"
          value={formatMoney(project.revenue, project.currency)}
        />
        <Metric
          label="Total linguist cost"
          value={formatMoney(cost, project.currency)}
        />
        <Metric
          label="Overall margin"
          value={`${margin.toFixed(1)}% (${formatMoney(
            roundMoney(project.revenue - cost),
            project.currency,
          )})`}
        />
      </div>

      <p className="text-sm text-[var(--ink-soft)]">
        Quote {latestQuote.number} · assign linguists approved for this client,
        matching language pair and service tag. Rates come from the linguist
        card.
      </p>

      {byService.map(([service, serviceLines]) => {
        const serviceCost = serviceLines.reduce((sum, line) => {
          const a = assignmentForLine(line.id);
          return sum + (a?.cost ?? 0);
        }, 0);
        const serviceRevenue = serviceLines.reduce((s, l) => s + l.amount, 0);
        const serviceMargin =
          serviceRevenue > 0
            ? roundMoney(((serviceRevenue - serviceCost) / serviceRevenue) * 100)
            : 0;

        return (
          <div key={service} className="panel overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-3">
              <div className="flex items-center gap-2">
                <h3 className="font-semibold">{service}</h3>
                <Tag>{serviceLines.length} item{serviceLines.length === 1 ? "" : "s"}</Tag>
              </div>
              <div className="text-sm text-[var(--ink-soft)]">
                Sell {formatMoney(serviceRevenue, project.currency)} · Cost{" "}
                {formatMoney(serviceCost, project.currency)} · Margin{" "}
                <span className="font-semibold text-[var(--ink)]">
                  {serviceMargin.toFixed(1)}%
                </span>
              </div>
            </div>

            <div className="divide-y divide-[var(--line)]">
              {serviceLines.map((line) => {
                const assignment = assignmentForLine(line.id);
                const candidates = linguists.filter((l) =>
                  linguistMatchesQuoteLine(l, clientId, line),
                );
                const selected = assignment
                  ? getLinguist(assignment.linguistId)
                  : undefined;
                const itemMargin =
                  line.amount > 0 && assignment
                    ? roundMoney(
                        ((line.amount - assignment.cost) / line.amount) * 100,
                      )
                    : null;

                return (
                  <div key={line.id} className="grid gap-3 p-4 lg:grid-cols-[1.2fr_1fr_auto]">
                    <div>
                      <p className="font-semibold">{line.description}</p>
                      <p className="mt-1 text-sm text-[var(--ink-soft)]">
                        {line.sourceLang}→{line.targetLang} ·{" "}
                        {line.words.toLocaleString()} words · Sell{" "}
                        {formatMoney(line.amount, line.currency)}
                      </p>
                    </div>

                    <div className="field">
                      <label>Linguist</label>
                      <select
                        value={assignment?.linguistId ?? ""}
                        onChange={(e) => assignLinguist(line, e.target.value)}
                      >
                        <option value="">Unassigned</option>
                        {assignment &&
                        selected &&
                        !candidates.some((l) => l.id === assignment.linguistId) ? (
                          <option value={assignment.linguistId}>
                            {linguistName(selected)}
                          </option>
                        ) : null}
                        {candidates.map((l) => {
                          const rate = findLinguistRate(
                            l,
                            line.serviceTag,
                            line.sourceLang,
                            line.targetLang,
                          );
                          return (
                            <option key={l.id} value={l.id}>
                              {linguistName(l)}
                              {rate
                                ? ` · ${rate.amount}/${rate.unit.replace("per_", "")}`
                                : " · no matching rate"}
                            </option>
                          );
                        })}
                      </select>
                      {candidates.length === 0 ? (
                        <p className="mt-1 text-xs text-[var(--amber)]">
                          Approved linguists for this client, pair, and service
                          appear here.
                        </p>
                      ) : null}
                    </div>

                    <div className="text-sm lg:text-right">
                      {assignment && selected ? (
                        <>
                          <p className="font-semibold">
                            Cost {formatMoney(assignment.cost, assignment.currency)}
                          </p>
                          <p className="text-[var(--ink-soft)]">
                            {formatMoney(assignment.unitPrice, assignment.currency)}
                            /{assignment.unit.replace("per_", "")}
                          </p>
                          {itemMargin != null ? (
                            <p
                              className={`font-semibold ${
                                itemMargin < 20
                                  ? "text-[var(--amber)]"
                                  : "text-[var(--good)]"
                              }`}
                            >
                              Margin {itemMargin.toFixed(1)}%
                            </p>
                          ) : null}
                          <Button
                            type="button"
                            variant="ghost"
                            className="mt-1"
                            onClick={() => onRemove(assignment.id)}
                          >
                            Clear
                          </Button>
                        </>
                      ) : (
                        <p className="text-[var(--ink-soft)]">No cost yet</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
