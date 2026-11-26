"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { useStore } from "@/lib/store";
import {
  LANGUAGES,
  LINGUIST_STATUSES,
  PAYMENT_METHODS,
  SERVICES,
  uid,
  type LanguagePair,
  type Linguist,
  type Rate,
  type RateUnit,
  type ServiceType,
} from "@/lib/types";

export function LinguistForm({
  initial,
  onSubmit,
  onCancel,
  submitLabel = "Save",
}: {
  initial: Linguist;
  onSubmit: (linguist: Linguist) => void;
  onCancel?: () => void;
  submitLabel?: string;
}) {
  const { data } = useStore();
  const [draft, setDraft] = useState<Linguist>(initial);

  function updateRate(index: number, patch: Partial<Rate>) {
    const rates = draft.rates.map((r, i) =>
      i === index ? { ...r, ...patch } : r,
    );
    setDraft({ ...draft, rates });
  }

  function updatePair(index: number, patch: Partial<LanguagePair>) {
    const languagePairs = draft.languagePairs.map((p, i) =>
      i === index ? { ...p, ...patch } : p,
    );
    setDraft({ ...draft, languagePairs });
  }

  function addRate() {
    const pair = draft.languagePairs[0];
    setDraft({
      ...draft,
      rates: [
        ...draft.rates,
        {
          id: uid("rt"),
          service: "Translation",
          sourceLang: pair?.sourceLang ?? "EN",
          targetLang: pair?.targetLang ?? "DE",
          unit: "per_word",
          amount: 0.08,
          currency: "EUR",
        },
      ],
    });
  }

  function toggleApprovedClient(clientId: string) {
    const has = draft.approvedClientIds.includes(clientId);
    setDraft({
      ...draft,
      approvedClientIds: has
        ? draft.approvedClientIds.filter((id) => id !== clientId)
        : [...draft.approvedClientIds, clientId],
    });
  }

  function toggleBannedClient(clientId: string) {
    const current = draft.bannedClientIds ?? [];
    const has = current.includes(clientId);
    setDraft({
      ...draft,
      bannedClientIds: has
        ? current.filter((id) => id !== clientId)
        : [...current, clientId],
    });
  }

  return (
    <form
      className="panel max-w-3xl space-y-4 p-5 fade-up"
      onSubmit={(e) => {
        e.preventDefault();
        if (!draft.firstName.trim() || !draft.lastName.trim()) {
          alert("First and last name are required.");
          return;
        }
        if (!draft.languagePairs.length) {
          alert("Add at least one language pair.");
          return;
        }
        onSubmit(draft);
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="field">
          <label>First name</label>
          <input
            value={draft.firstName}
            onChange={(e) => setDraft({ ...draft, firstName: e.target.value })}
            required
          />
        </div>
        <div className="field">
          <label>Last name</label>
          <input
            value={draft.lastName}
            onChange={(e) => setDraft({ ...draft, lastName: e.target.value })}
            required
          />
        </div>
        <div className="field">
          <label>Email</label>
          <input
            type="email"
            value={draft.email}
            onChange={(e) => setDraft({ ...draft, email: e.target.value })}
          />
        </div>
        <div className="field">
          <label>Phone</label>
          <input
            value={draft.phone ?? ""}
            onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
          />
        </div>
        <div className="field">
          <label>Country</label>
          <input
            value={draft.country}
            onChange={(e) => setDraft({ ...draft, country: e.target.value })}
          />
        </div>
        <div className="field">
          <label>Status</label>
          <select
            value={draft.status}
            onChange={(e) =>
              setDraft({
                ...draft,
                status: e.target.value as Linguist["status"],
              })
            }
          >
            {LINGUIST_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-semibold">Language pairs</h3>
          <Button
            type="button"
            variant="secondary"
            onClick={() =>
              setDraft({
                ...draft,
                languagePairs: [
                  ...draft.languagePairs,
                  { id: uid("pair"), sourceLang: "EN", targetLang: "DE" },
                ],
              })
            }
          >
            Add pair
          </Button>
        </div>
        <div className="space-y-2">
          {draft.languagePairs.map((pair, idx) => (
            <div
              key={pair.id}
              className="grid gap-2 rounded-xl border border-[var(--line)] bg-white p-3 sm:grid-cols-[1fr_1fr_auto]"
            >
              <div className="field">
                <label>Source</label>
                <select
                  value={pair.sourceLang}
                  onChange={(e) =>
                    updatePair(idx, { sourceLang: e.target.value })
                  }
                >
                  {LANGUAGES.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Target</label>
                <select
                  value={pair.targetLang}
                  onChange={(e) =>
                    updatePair(idx, { targetLang: e.target.value })
                  }
                >
                  {LANGUAGES.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-end">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={draft.languagePairs.length === 1}
                  onClick={() =>
                    setDraft({
                      ...draft,
                      languagePairs: draft.languagePairs.filter(
                        (_, i) => i !== idx,
                      ),
                    })
                  }
                >
                  Remove
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div>
        <h3 className="mb-3 font-semibold">Service tags</h3>
        <p className="mb-2 text-sm text-[var(--ink-soft)]">
          Used to match quote line services (e.g. Translation, Post-editing).
        </p>
        <input
          value={draft.serviceTags.join(", ")}
          onChange={(e) =>
            setDraft({
              ...draft,
              serviceTags: e.target.value
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
            })
          }
          placeholder="Translation, Post-editing, Evaluation"
        />
      </div>

      <div>
        <h3 className="mb-3 font-semibold">Approved for clients</h3>
        <div className="flex flex-wrap gap-2">
          {data.clients.map((client) => {
            const active = draft.approvedClientIds.includes(client.id);
            return (
              <button
                key={client.id}
                type="button"
                onClick={() => toggleApprovedClient(client.id)}
                aria-pressed={active}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-semibold transition ${
                  active
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "border-[var(--line)] bg-white text-[var(--ink-soft)] hover:border-[var(--accent)] hover:text-[var(--ink)]"
                }`}
              >
                <span
                  className={`flex h-4 w-4 items-center justify-center rounded-md text-[10px] ${
                    active
                      ? "bg-[var(--accent)] text-white"
                      : "border border-[var(--line)] bg-white"
                  }`}
                  aria-hidden
                >
                  {active ? "✓" : ""}
                </span>
                {client.name}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <h3 className="mb-1 font-semibold">Banned from clients</h3>
        <p className="mb-3 text-sm text-[var(--ink-soft)]">
          A banned linguist, or a linguist banned from the project&apos;s client,
          is hidden when assigning work on that project.
        </p>
        <div className="flex flex-wrap gap-2">
          {data.clients.map((client) => {
            const active = (draft.bannedClientIds ?? []).includes(client.id);
            return (
              <button
                key={client.id}
                type="button"
                onClick={() => toggleBannedClient(client.id)}
                aria-pressed={active}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-semibold transition ${
                  active
                    ? "border-[var(--rose)] bg-[var(--rose-soft)] text-[var(--rose)]"
                    : "border-[var(--line)] bg-white text-[var(--ink-soft)] hover:border-[var(--rose)] hover:text-[var(--ink)]"
                }`}
              >
                <span
                  className={`flex h-4 w-4 items-center justify-center rounded-md text-[10px] ${
                    active
                      ? "bg-[var(--rose)] text-white"
                      : "border border-[var(--line)] bg-white"
                  }`}
                  aria-hidden
                >
                  {active ? "✓" : ""}
                </span>
                {client.name}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-semibold">Rates</h3>
          <Button type="button" variant="secondary" onClick={addRate}>
            Add rate
          </Button>
        </div>
        <div className="space-y-3">
          {draft.rates.map((rate, idx) => (
            <div
              key={rate.id}
              className="grid gap-2 rounded-xl border border-[var(--line)] bg-white p-3 sm:grid-cols-6"
            >
              <div className="field sm:col-span-2">
                <label>Service</label>
                <select
                  value={rate.service}
                  onChange={(e) =>
                    updateRate(idx, {
                      service: e.target.value as ServiceType,
                    })
                  }
                >
                  {SERVICES.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Src</label>
                <select
                  value={rate.sourceLang}
                  onChange={(e) =>
                    updateRate(idx, { sourceLang: e.target.value })
                  }
                >
                  {LANGUAGES.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Tgt</label>
                <select
                  value={rate.targetLang}
                  onChange={(e) =>
                    updateRate(idx, { targetLang: e.target.value })
                  }
                >
                  {LANGUAGES.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Unit</label>
                <select
                  value={rate.unit}
                  onChange={(e) =>
                    updateRate(idx, { unit: e.target.value as RateUnit })
                  }
                >
                  <option value="per_word">/word</option>
                  <option value="per_hour">/hour</option>
                  <option value="flat">flat</option>
                </select>
              </div>
              <div className="field">
                <label>Amount</label>
                <input
                  type="number"
                  step="0.001"
                  value={rate.amount}
                  onChange={(e) =>
                    updateRate(idx, {
                      amount: Number(e.target.value) || 0,
                    })
                  }
                />
              </div>
              <div className="field sm:col-span-2">
                <label>Currency</label>
                <input
                  value={rate.currency}
                  onChange={(e) =>
                    updateRate(idx, {
                      currency: e.target.value.toUpperCase(),
                    })
                  }
                />
              </div>
              <div className="flex items-end sm:col-span-4">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={draft.rates.length === 1}
                  onClick={() =>
                    setDraft({
                      ...draft,
                      rates: draft.rates.filter((_, i) => i !== idx),
                    })
                  }
                >
                  Remove rate
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="field">
          <label>Quality score (0–5)</label>
          <input
            type="number"
            min={0}
            max={5}
            step={0.1}
            value={draft.qualityScore}
            onChange={(e) =>
              setDraft({
                ...draft,
                qualityScore: Number(e.target.value) || 0,
              })
            }
          />
        </div>
        <div className="field">
          <label>Deadline score (0–5)</label>
          <input
            type="number"
            min={0}
            max={5}
            step={0.1}
            value={draft.deadlineScore}
            onChange={(e) =>
              setDraft({
                ...draft,
                deadlineScore: Number(e.target.value) || 0,
              })
            }
          />
        </div>
        <div className="field">
          <label>Payment method</label>
          <select
            value={draft.paymentMethod}
            onChange={(e) =>
              setDraft({
                ...draft,
                paymentMethod: e.target.value as Linguist["paymentMethod"],
              })
            }
          >
            {PAYMENT_METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Payment details</label>
          <input
            value={draft.paymentDetails ?? ""}
            onChange={(e) =>
              setDraft({ ...draft, paymentDetails: e.target.value })
            }
            placeholder="Handle / IBAN / account"
          />
        </div>
      </div>

      <div className="field">
        <label>Previous projects (tags, comma-separated)</label>
        <input
          value={draft.previousProjects.join(", ")}
          onChange={(e) =>
            setDraft({
              ...draft,
              previousProjects: e.target.value
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean),
            })
          }
        />
      </div>

      <div className="field">
        <label>Notes</label>
        <textarea
          rows={3}
          value={draft.notes ?? ""}
          onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
        />
      </div>

      <div className="flex gap-2 pt-2">
        <Button type="submit">{submitLabel}</Button>
        {onCancel ? (
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}
