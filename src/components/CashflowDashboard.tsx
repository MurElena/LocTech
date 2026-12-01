"use client";

import { useEffect, useMemo, useState } from "react";
import { formatMonthLabel } from "@/lib/billing";
import {
  daysInMonth,
  dayOfMonth,
  flowsForMonth,
  incomingItems,
  latestCashMonth,
  marginSeries,
  monthsEnding,
  outgoingJobs,
  type IncomingItem,
} from "@/lib/cashflow";
import {
  downloadDueGantt,
  downloadFlowComparison,
  downloadIncomingByCurrency,
  downloadInvoiceList,
  downloadMarginTrends,
  downloadPaymentsByClient,
  downloadPaymentsByCurrency,
} from "@/lib/cashflow-exports";
import { formatDate, formatMoney } from "@/lib/format";
import type { AppData } from "@/lib/types";
import { Button } from "@/components/ui";

export function CashflowDashboard({ data }: { data: AppData }) {
  const incoming = useMemo(() => incomingItems(data), [data]);
  const outgoing = useMemo(() => outgoingJobs(data), [data]);
  const [month, setMonth] = useState("");
  const [span, setSpan] = useState(6);

  useEffect(() => {
    if (!month) setMonth(latestCashMonth(data));
  }, [data, month]);

  const focus = month || latestCashMonth(data);
  const months = useMemo(() => monthsEnding(focus, span), [focus, span]);
  const flows = useMemo(
    () => flowsForMonth(incoming, outgoing, focus),
    [incoming, outgoing, focus],
  );
  const margins = useMemo(() => marginSeries(data, months), [data, months]);
  const due = incoming.filter((item) => item.month === focus);
  const monthInvoices = incoming.filter(
    (item) => item.source === "invoice" && item.month === focus,
  );
  const monthJobs = outgoing.filter((job) => job.month === focus);
  const currencies = [
    ...new Set([
      ...incoming
        .filter((item) => months.includes(item.month))
        .map((item) => item.currency),
      ...outgoing
        .filter((job) => months.includes(job.month))
        .map((job) => job.currency),
      ...margins.map((row) => row.currency),
    ]),
  ].sort();

  return (
    <section className="mb-8 space-y-5">
      <div className="panel p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold">Cashflow and cost</h2>
            <p className="mt-1 max-w-2xl text-sm text-[var(--ink-soft)]">
              Incoming is dated on the net payment date (invoice date plus the
              client’s net payment days). Outgoing follows the project due month.
              Amounts stay in their own currency.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <div className="field">
              <label htmlFor="cash-month">Month</label>
              <input
                id="cash-month"
                type="month"
                value={focus}
                onChange={(event) => setMonth(event.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="cash-span">Trend window</label>
              <select
                id="cash-span"
                value={span}
                onChange={(event) => setSpan(Number(event.target.value))}
              >
                <option value={3}>3 months</option>
                <option value={6}>6 months</option>
                <option value={12}>12 months</option>
              </select>
            </div>
          </div>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {flows.length ? (
            flows.map((flow) => (
              <div
                key={flow.currency}
                className="rounded-xl border border-[var(--line)] bg-white p-4"
              >
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]">
                  {flow.currency} · {formatMonthLabel(focus)}
                </p>
                <p className="mt-2 text-2xl font-semibold tracking-tight">
                  {formatMoney(flow.net, flow.currency)}
                </p>
                <p className="mt-1 text-sm text-[var(--ink-soft)]">
                  In {formatMoney(flow.incoming, flow.currency)} · Out{" "}
                  {formatMoney(flow.outgoing, flow.currency)}
                </p>
                <p className="mt-1 text-sm text-[var(--ink-soft)]">
                  Still to collect {formatMoney(flow.toCollect, flow.currency)} · still
                  to pay {formatMoney(flow.toPay, flow.currency)}
                </p>
              </div>
            ))
          ) : (
            <p className="text-sm text-[var(--ink-soft)]">
              No incoming or outgoing cash in {formatMonthLabel(focus)}.
            </p>
          )}
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        {currencies.map((currency) => (
          <FlowChart
            key={currency}
            currency={currency}
            months={months}
            incoming={months.map((key) =>
              incoming
                .filter((item) => item.month === key && item.currency === currency)
                .reduce((sum, item) => sum + item.amount, 0),
            )}
            outgoing={months.map((key) =>
              outgoing
                .filter((job) => job.month === key && job.currency === currency)
                .reduce((sum, job) => sum + job.sum, 0),
            )}
          />
        ))}
        {currencies.map((currency) => (
          <MarginChart
            key={`margin-${currency}`}
            currency={currency}
            months={months}
            margins={months.map((key) => {
              const row = margins.find(
                (item) => item.month === key && item.currency === currency,
              );
              return row?.margin ?? null;
            })}
          />
        ))}
      </div>

      <div className="panel p-5">
        <h2 className="text-lg font-semibold">Due dates · {formatMonthLabel(focus)}</h2>
        <p className="mt-1 mb-4 text-sm text-[var(--ink-soft)]">
          Each bar runs from the invoice or project date to the net payment date.
        </p>
        {due.length ? (
          <DueGantt month={focus} items={due} />
        ) : (
          <p className="text-sm text-[var(--ink-soft)]">Nothing falls due this month.</p>
        )}
      </div>

      <div className="panel p-5">
        <h2 className="text-lg font-semibold">Download reports</h2>
        <p className="mt-1 mb-4 text-sm text-[var(--ink-soft)]">
          {`Reports for ${formatMonthLabel(focus)}. Margin trends cover ${span} months ending that month.`}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => downloadInvoiceList(focus, monthInvoices)}
          >
            Invoices list
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => downloadIncomingByCurrency(focus, incoming)}
          >
            Incoming by currency
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => downloadDueGantt(focus, incoming)}
          >
            Due-date gantt
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => downloadPaymentsByCurrency(focus, monthJobs)}
          >
            Linguist payments by currency
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => downloadPaymentsByClient(focus, monthJobs)}
          >
            Linguist payments by client
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => downloadFlowComparison(focus, flows)}
          >
            Incoming vs outgoing
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => downloadMarginTrends(months, margins)}
          >
            Margin trends
          </Button>
        </div>
      </div>
    </section>
  );
}

function FlowChart({
  currency,
  months,
  incoming,
  outgoing,
}: {
  currency: string;
  months: string[];
  incoming: number[];
  outgoing: number[];
}) {
  const max = Math.max(...incoming, ...outgoing, 1);
  const width = 640;
  const height = 210;
  const pad = { left: 12, right: 12, top: 16, bottom: 32 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const slot = innerW / Math.max(months.length, 1);

  return (
    <section className="panel p-5">
      <h2 className="mb-1 text-lg font-semibold">Incoming and outgoing · {currency}</h2>
      <p className="mb-3 text-sm text-[var(--ink-soft)]">
        <span className="mr-3 inline-flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[var(--accent)]" />
          Incoming
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[var(--amber)]" />
          Outgoing
        </span>
      </p>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img">
        <title>{`${currency} incoming and outgoing`}</title>
        {months.map((key, index) => {
          const inH = (incoming[index] / max) * innerH;
          const outH = (outgoing[index] / max) * innerH;
          const x = pad.left + index * slot;
          const barW = Math.min(18, slot * 0.28);
          return (
            <g key={key}>
              <rect
                x={x + slot * 0.5 - barW - 2}
                y={pad.top + innerH - inH}
                width={barW}
                height={inH}
                rx={3}
                fill="var(--accent)"
              />
              <rect
                x={x + slot * 0.5 + 2}
                y={pad.top + innerH - outH}
                width={barW}
                height={outH}
                rx={3}
                fill="var(--amber)"
              />
              <text
                x={x + slot * 0.5}
                y={height - 10}
                textAnchor="middle"
                fontSize="11"
                fill="var(--ink-soft)"
              >
                {shortMonth(key, index === 0 || key.endsWith("-01"))}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Month</th>
              <th>Incoming</th>
              <th>Outgoing</th>
            </tr>
          </thead>
          <tbody>
            {months.map((key, index) => (
              <tr key={key}>
                <td>{formatMonthLabel(key)}</td>
                <td>{formatMoney(incoming[index], currency)}</td>
                <td>{formatMoney(outgoing[index], currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function MarginChart({
  currency,
  months,
  margins,
}: {
  currency: string;
  months: string[];
  margins: Array<number | null>;
}) {
  const known = margins.filter((value): value is number => value != null);
  const min = Math.min(0, ...known, 0);
  const max = Math.max(0, ...known, 1);
  const width = 640;
  const height = 210;
  const pad = { left: 12, right: 12, top: 16, bottom: 32 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const slot = innerW / Math.max(months.length, 1);
  const yFor = (value: number) => pad.top + ((max - value) / (max - min || 1)) * innerH;
  const points = months.flatMap((key, index) => {
    const value = margins[index];
    if (value == null) return [];
    return [`${pad.left + index * slot + slot * 0.5},${yFor(value)}`];
  });

  return (
    <section className="panel p-5">
      <h2 className="mb-3 text-lg font-semibold">Margin trend · {currency}</h2>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img">
        <title>{`${currency} margin trend`}</title>
        <line
          x1={pad.left}
          x2={width - pad.right}
          y1={yFor(0)}
          y2={yFor(0)}
          stroke="var(--line)"
        />
        {points.length > 1 ? (
          <polyline
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2.5"
            points={points.join(" ")}
          />
        ) : null}
        {months.map((key, index) => {
          const value = margins[index];
          const x = pad.left + index * slot + slot * 0.5;
          return (
            <g key={key}>
              {value != null ? (
                <circle cx={x} cy={yFor(value)} r="4" fill="var(--accent)" />
              ) : null}
              <text
                x={x}
                y={height - 10}
                textAnchor="middle"
                fontSize="11"
                fill="var(--ink-soft)"
              >
                {shortMonth(key, index === 0 || key.endsWith("-01"))}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>Month</th>
              <th>Margin</th>
            </tr>
          </thead>
          <tbody>
            {months.map((key, index) => (
              <tr key={key}>
                <td>{formatMonthLabel(key)}</td>
                <td>{margins[index] == null ? "—" : `${margins[index].toFixed(1)}%`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function DueGantt({ month, items }: { month: string; items: IncomingItem[] }) {
  const days = daysInMonth(month);
  const start = `${month}-01`;
  const end = `${month}-${String(days).padStart(2, "0")}`;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-[minmax(12rem,16rem)_1fr] gap-3 text-xs text-[var(--ink-soft)]">
        <span />
        <div className="flex justify-between">
          <span>1</span>
          <span>{Math.ceil(days / 2)}</span>
          <span>{days}</span>
        </div>
      </div>
      {items.map((item) => {
        const barStart = item.issued < start ? 1 : dayOfMonth(item.issued);
        const barEnd = item.netPaymentDate > end ? days : dayOfMonth(item.netPaymentDate);
        const left = ((barStart - 1) / days) * 100;
        const width = Math.max(((barEnd - barStart + 1) / days) * 100, 2);
        return (
          <div
            key={item.id}
            className="grid items-center gap-3 sm:grid-cols-[minmax(12rem,16rem)_1fr]"
          >
            <div>
              <p className="text-sm font-medium">{item.client}</p>
              <p className="truncate text-xs text-[var(--ink-soft)]">
                {item.reference} · {formatMoney(item.amount, item.currency)} ·{" "}
                {formatDate(item.netPaymentDate)}
              </p>
            </div>
            <div className="relative h-7 rounded-lg bg-[color-mix(in_oklab,var(--line)_55%,white)]">
              <span
                className="absolute top-1 bottom-1 rounded-md bg-[var(--accent)]"
                style={{ left: `${left}%`, width: `${width}%` }}
                title={`${item.issued} → ${item.netPaymentDate}`}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function shortMonth(key: string, withYear: boolean) {
  const [year, month] = key.split("-").map(Number);
  if (!year || !month) return key;
  return new Date(year, month - 1, 1).toLocaleDateString("en-GB", {
    month: "short",
    year: withYear ? "2-digit" : undefined,
  });
}
