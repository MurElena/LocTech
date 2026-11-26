"use client";

import { useMemo } from "react";
import { Button, EmptyState, PageHeader, Tag } from "@/components/ui";
import {
  buildPaymentJobs,
  formatMonthLabel,
  orderPayMonths,
  type PaymentJob,
} from "@/lib/billing";
import { formatMoney } from "@/lib/format";
import { downloadPaymentWorkbook } from "@/lib/payment-exports";
import { useStore } from "@/lib/store";
import type { PaymentMethod } from "@/lib/types";

export default function PaymentsPage() {
  const { data, confirmPayments } = useStore();
  const jobs = useMemo(() => buildPaymentJobs(data), [data]);
  const months = useMemo(
    () => orderPayMonths(jobs.map((job) => job.month)),
    [jobs],
  );

  return (
    <div>
      <PageHeader
        eyebrow="Billing"
        title="Payments"
        description="Jobs inherited from projects, grouped by the project due date. The previous month is listed first."
      />

      {months.length === 0 ? (
        <EmptyState
          title="No jobs to pay"
          description="Assign linguists on a project and those jobs appear here in the due-date month."
        />
      ) : (
        <div className="space-y-8">
          {months.map((month) => {
            const rows = jobs.filter((job) => job.month === month);
            const done = rows.filter((job) => job.done).length;
            const systems = [...new Set(rows.map((job) => job.paymentMethod))];
            return (
              <section key={month} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold">{formatMonthLabel(month)}</h2>
                    <p className="text-sm text-[var(--ink-soft)]">
                      {rows.length} job{rows.length === 1 ? "" : "s"} · {done} done
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {systems.map((method) => {
                      const systemJobs = rows.filter(
                        (job) => job.paymentMethod === method,
                      );
                      const label = systemJobs[0]?.paymentMethodLabel ?? method;
                      return (
                        <Button
                          key={method}
                          type="button"
                          variant="secondary"
                          onClick={() =>
                            downloadSystem(month, method, label, systemJobs)
                          }
                        >
                          Download {label}
                        </Button>
                      );
                    })}
                    <Button
                      type="button"
                      disabled={done === rows.length}
                      onClick={() =>
                        confirmPayments(
                          rows.map((job) => ({
                            projectId: job.projectId,
                            assignmentId: job.assignmentId,
                          })),
                        )
                      }
                    >
                      All confirmed
                    </Button>
                  </div>
                </div>

                <div className="panel table-wrap">
                  <table className="data">
                    <thead>
                      <tr>
                        <th>Client</th>
                        <th>Project</th>
                        <th>Supplier</th>
                        <th>Service</th>
                        <th>Pair</th>
                        <th>Units</th>
                        <th>Sum</th>
                        <th>Method</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((job) => (
                        <tr key={`${job.projectId}:${job.assignmentId}`}>
                          <td>{job.client || "—"}</td>
                          <td className="font-semibold">{job.project}</td>
                          <td>
                            <div>{job.supplierName || "—"}</div>
                            <div className="text-xs text-[var(--ink-soft)]">
                              {job.email}
                            </div>
                          </td>
                          <td>{job.service}</td>
                          <td>
                            {job.source}→{job.target}
                          </td>
                          <td>
                            {job.unitCount.toLocaleString()} {job.unitType}
                            <div className="text-xs text-[var(--ink-soft)]">
                              {formatMoney(job.rate, job.currency)} / unit
                            </div>
                          </td>
                          <td className="font-semibold">
                            {formatMoney(job.sum, job.currency)}
                          </td>
                          <td>{job.paymentMethodLabel}</td>
                          <td>
                            {job.done ? (
                              <Tag>Done</Tag>
                            ) : (
                              <span className="text-sm text-[var(--ink-soft)]">
                                To pay
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

function downloadSystem(
  month: string,
  method: PaymentMethod,
  label: string,
  jobs: PaymentJob[],
) {
  const safeLabel = label.replace(/\s+/g, "_");
  downloadPaymentWorkbook(method, jobs, `Payments_${safeLabel}_${month}.xlsx`);
}
