"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button, PageHeader } from "@/components/ui";
import { withNetPaymentDays } from "@/lib/cashflow";
import { fileToStoredTemplate, formatFileSize } from "@/lib/files";
import { newClientDraft, useStore } from "@/lib/store";
import { uid, type ClientContact } from "@/lib/types";

export default function NewClientPage() {
  const router = useRouter();
  const { ready, data, upsertClient } = useStore();
  const [draft, setDraft] = useState(newClientDraft);

  useEffect(() => {
    if (!ready || !data.account.billFrom) return;
    setDraft((current) => ({
      ...current,
      invoiceTemplate: {
        ...current.invoiceTemplate,
        billFrom: data.account.billFrom,
      },
    }));
  }, [ready, data.account.billFrom]);
  const [uploading, setUploading] = useState(false);

  function updateContact(index: number, patch: Partial<ClientContact>) {
    const contacts = draft.contacts.map((c, i) =>
      i === index ? { ...c, ...patch } : c,
    );
    setDraft({ ...draft, contacts });
  }

  return (
    <div>
      <PageHeader
        eyebrow="Clients"
        title="New client"
        description="Create an account profile. Add price lists and more templates on the client page."
      />
      <form
        className="panel max-w-xl space-y-4 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.name.trim()) return alert("Client name is required.");
          const contacts = draft.contacts.filter((c) => c.name.trim());
          upsertClient({ ...draft, contacts });
          router.push(`/clients/${draft.id}`);
        }}
      >
        <div className="field">
          <label>Client name</label>
          <input
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            required
          />
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-semibold">Contacts</h3>
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                setDraft({
                  ...draft,
                  contacts: [
                    ...draft.contacts,
                    { id: uid("ct"), name: "", email: "" },
                  ],
                })
              }
            >
              Add contact
            </Button>
          </div>
          <div className="space-y-3">
            {draft.contacts.map((contact, idx) => (
              <div
                key={contact.id}
                className="grid gap-2 rounded-xl border border-[var(--line)] bg-white p-3 sm:grid-cols-2"
              >
                <div className="field">
                  <label>Name</label>
                  <input
                    value={contact.name}
                    onChange={(e) => updateContact(idx, { name: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label>Email</label>
                  <input
                    type="email"
                    value={contact.email ?? ""}
                    onChange={(e) =>
                      updateContact(idx, { email: e.target.value })
                    }
                  />
                </div>
                <div className="field">
                  <label>Role</label>
                  <input
                    value={contact.role ?? ""}
                    onChange={(e) =>
                      updateContact(idx, { role: e.target.value })
                    }
                    placeholder="e.g. PM"
                  />
                </div>
                <div className="field">
                  <label>Phone</label>
                  <input
                    value={contact.phone ?? ""}
                    onChange={(e) =>
                      updateContact(idx, { phone: e.target.value })
                    }
                  />
                </div>
                {draft.contacts.length > 1 ? (
                  <div className="sm:col-span-2">
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() =>
                        setDraft({
                          ...draft,
                          contacts: draft.contacts.filter((_, i) => i !== idx),
                        })
                      }
                    >
                      Remove contact
                    </Button>
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="field">
            <label>Payment terms</label>
            <input
              value={draft.invoiceTemplate.paymentTerms}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  invoiceTemplate: {
                    ...draft.invoiceTemplate,
                    paymentTerms: e.target.value,
                  },
                })
              }
            />
          </div>
          <div className="field">
            <label>Net payment days</label>
            <input
              type="number"
              min={0}
              value={draft.invoiceTemplate.dueDays}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  invoiceTemplate: withNetPaymentDays(
                    draft.invoiceTemplate,
                    Number(e.target.value),
                  ),
                })
              }
            />
          </div>
        </div>
        <p className="text-sm text-[var(--ink-soft)]">
          The net payment date is the invoice date plus these days.
        </p>

        <div className="field">
          <label>Invoice template (xlsx, docx, or pdf)</label>
          <input
            type="file"
            accept=".xlsx,.xls,.docx,.pdf"
            disabled={uploading}
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              setUploading(true);
              try {
                const stored = await fileToStoredTemplate(file, "invoice");
                setDraft({ ...draft, invoiceTemplateFile: stored });
              } catch (err) {
                alert(err instanceof Error ? err.message : "Upload failed.");
              } finally {
                setUploading(false);
              }
            }}
          />
          {draft.invoiceTemplateFile ? (
            <p className="mt-2 text-sm text-[var(--ink-soft)]">
              {draft.invoiceTemplateFile.name} ·{" "}
              {formatFileSize(draft.invoiceTemplateFile.size)}
              <button
                type="button"
                className="ml-2 underline"
                onClick={() =>
                  setDraft({ ...draft, invoiceTemplateFile: null })
                }
              >
                Remove
              </button>
            </p>
          ) : (
            <p className="mt-1 text-xs text-[var(--ink-soft)]">
              Optional — you can also upload templates later on the client page.
            </p>
          )}
        </div>

        <div className="flex gap-2">
          <Button type="submit">Create client</Button>
          <Button type="button" variant="secondary" onClick={() => router.back()}>
            Cancel
          </Button>
        </div>
      </form>
    </div>
  );
}
