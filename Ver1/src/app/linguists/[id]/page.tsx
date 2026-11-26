"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { LinguistForm } from "@/components/LinguistForm";
import { Button, PageHeader, StatusBadge, Tag } from "@/components/ui";
import { useStore } from "@/lib/store";
import { linguistName, formatPairs } from "@/lib/types";

export default function LinguistDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { ready, getLinguist, upsertLinguist, deleteLinguist, data } = useStore();
  const linguist = getLinguist(params.id);

  if (!ready) {
    return <div className="panel p-8">Loading linguist…</div>;
  }

  const relatedProjects = data.projects.filter((p) =>
    p.assignments.some((a) => a.linguistId === params.id),
  );

  if (!linguist) {
    return (
      <div className="panel p-8">
        <h1 className="text-xl font-semibold">Linguist not found</h1>
        <Link href="/linguists" className="mt-3 inline-block text-[var(--accent)]">
          Back to linguists
        </Link>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        eyebrow="Linguist profile"
        title={linguistName(linguist)}
        description={formatPairs(linguist.languagePairs)}
        actions={
          <>
            <StatusBadge status={linguist.status} kind="linguist" />
            <Button
              variant="danger"
              onClick={() => {
                if (confirm("Remove this linguist from the database?")) {
                  deleteLinguist(linguist.id);
                  router.push("/linguists");
                }
              }}
            >
              Delete
            </Button>
          </>
        }
      />

      {relatedProjects.length > 0 ? (
        <div className="mb-6 panel p-5">
          <h2 className="mb-3 font-semibold">Assigned projects</h2>
          <div className="flex flex-wrap gap-2">
            {relatedProjects.map((p) => (
              <Link key={p.id} href={`/projects/${p.id}`}>
                <Tag>{p.name}</Tag>
              </Link>
            ))}
          </div>
        </div>
      ) : null}

      <LinguistForm
        key={linguist.id}
        initial={linguist}
        submitLabel="Save linguist"
        onSubmit={(next) => {
          upsertLinguist(next);
          alert("Linguist saved.");
        }}
      />
    </div>
  );
}
