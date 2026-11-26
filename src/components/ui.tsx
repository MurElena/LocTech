import type { ReactNode } from "react";
import type { LinguistStatus, ProjectStatus } from "@/lib/types";

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4 fade-up">
      <div>
        {eyebrow ? (
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="brand-mark text-3xl tracking-tight text-[var(--ink)] sm:text-4xl">
          {title}
        </h1>
        {description ? (
          <p className="mt-2 max-w-2xl text-[var(--ink-soft)]">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function Stat({
  label,
  value,
  hint,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
}) {
  return (
    <div className="panel p-4 fade-up">
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink-soft)]">
        {label}
      </p>
      <p className="mt-2 text-2xl font-semibold tracking-tight">{value}</p>
      {hint ? <p className="mt-1 text-sm text-[var(--ink-soft)]">{hint}</p> : null}
    </div>
  );
}

const projectTone: Record<ProjectStatus, string> = {
  quote: "bg-[var(--amber-soft)] text-[var(--amber)]",
  ongoing: "bg-[var(--accent-soft)] text-[var(--accent)]",
  completed: "bg-[var(--good-soft)] text-[var(--good)]",
  cancelled: "bg-[var(--rose-soft)] text-[var(--rose)]",
};

const linguistTone: Record<LinguistStatus, string> = {
  approved:
    "bg-[var(--accent)] text-white ring-1 ring-[var(--accent)]",
  tested:
    "bg-[var(--amber-soft)] text-[var(--amber)] ring-1 ring-[color-mix(in_oklab,var(--amber)_25%,transparent)]",
  banned:
    "bg-[var(--rose-soft)] text-[var(--rose)] ring-1 ring-[color-mix(in_oklab,var(--rose)_25%,transparent)]",
};

export function StatusBadge({
  status,
  kind = "project",
}: {
  status: ProjectStatus | LinguistStatus;
  kind?: "project" | "linguist";
}) {
  const cls =
    kind === "project"
      ? projectTone[status as ProjectStatus]
      : linguistTone[status as LinguistStatus];
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${cls}`}
    >
      {status}
    </span>
  );
}

export function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex rounded-md bg-[color-mix(in_oklab,var(--ink)_6%,transparent)] px-2 py-0.5 text-xs font-medium text-[var(--ink-soft)]">
      {children}
    </span>
  );
}

export function Button({
  children,
  variant = "primary",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
}) {
  const styles = {
    primary:
      "bg-[var(--accent)] !text-white hover:bg-[var(--accent-2)] hover:!text-white",
    secondary:
      "border border-[var(--line)] bg-white text-[var(--ink)] hover:border-[var(--accent)]",
    ghost: "text-[var(--ink-soft)] hover:bg-[var(--accent-soft)] hover:text-[var(--ink)]",
    danger: "bg-[var(--rose)] !text-white hover:opacity-90 hover:!text-white",
  }[variant];

  return (
    <button
      className={`inline-flex items-center justify-center rounded-xl px-3.5 py-2 text-sm font-semibold transition disabled:opacity-50 ${styles} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="panel px-6 py-12 text-center">
      <h3 className="text-lg font-semibold">{title}</h3>
      <p className="mx-auto mt-2 max-w-md text-[var(--ink-soft)]">{description}</p>
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
  );
}

export function ScoreMeter({ label, score }: { label: string; score: number }) {
  const pct = Math.max(0, Math.min(100, (score / 5) * 100));
  return (
    <div>
      <div className="mb-1 flex justify-between text-sm">
        <span className="text-[var(--ink-soft)]">{label}</span>
        <span className="font-semibold">{score.toFixed(1)}</span>
      </div>
      <div className="score-bar">
        <span style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
