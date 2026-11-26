"use client";

import Link from "next/link";
import { EmptyState, PageHeader, Tag } from "@/components/ui";
import { useStore } from "@/lib/store";
import { primaryContact } from "@/lib/types";

export default function ClientsPage() {
  const { data } = useStore();

  return (
    <div>
      <PageHeader
        eyebrow="Accounts"
        title="Clients"
        description="Client profiles, projects, and sell-side price lists by service."
        actions={
          <Link
            href="/clients/new"
            className="rounded-xl bg-[var(--accent)] px-3.5 py-2 text-sm font-semibold !text-white"
          >
            New client
          </Link>
        }
      />

      {data.clients.length === 0 ? (
        <EmptyState
          title="No clients yet"
          description="Add a client to track projects and price lists."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {data.clients.map((client) => {
            const projects = data.projects.filter(
              (p) => p.clientId === client.id,
            );
            const contact = primaryContact(client);
            const tags = client.priceLists.map((p) => p.serviceTag);
            const rateCount = client.priceLists.reduce(
              (s, p) => s + p.rates.length,
              0,
            );
            return (
              <Link
                key={client.id}
                href={`/clients/${client.id}`}
                className="panel block p-5 transition hover:-translate-y-0.5 hover:border-[var(--accent)]"
              >
                <h3 className="text-lg font-semibold">{client.name}</h3>
                <p className="mt-1 text-sm text-[var(--ink-soft)]">
                  {contact
                    ? `${contact.name}${contact.email ? ` · ${contact.email}` : ""}`
                    : "No contact"}
                  {client.contacts.length > 1
                    ? ` · +${client.contacts.length - 1} more`
                    : ""}
                </p>
                <p className="mt-3 text-sm">
                  {projects.length} project{projects.length === 1 ? "" : "s"} ·{" "}
                  {client.priceLists.length} price list
                  {client.priceLists.length === 1 ? "" : "s"} · {rateCount} rate
                  {rateCount === 1 ? "" : "s"}
                </p>
                {tags.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {tags.map((s) => (
                      <Tag key={s}>{s}</Tag>
                    ))}
                  </div>
                ) : null}
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
