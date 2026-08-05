"use client";

import { useRouter } from "next/navigation";
import { LinguistForm } from "@/components/LinguistForm";
import { PageHeader } from "@/components/ui";
import { newLinguistDraft, useStore } from "@/lib/store";

export default function NewLinguistPage() {
  const router = useRouter();
  const { upsertLinguist } = useStore();
  const draft = newLinguistDraft();

  return (
    <div>
      <PageHeader
        eyebrow="Linguists"
        title="Add linguist"
        description="Capture profile, rates, scores, and payment details."
      />
      <LinguistForm
        initial={draft}
        onSubmit={(linguist) => {
          upsertLinguist(linguist);
          router.push(`/linguists/${linguist.id}`);
        }}
        onCancel={() => router.back()}
      />
    </div>
  );
}
