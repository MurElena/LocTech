"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { normalizeCrowdinOrganization } from "@/lib/crowdin";
import type { WorkspaceAccount, WorkspaceUser } from "@/lib/types";

export function AccountIntegrations({
  user,
  account,
  saveAccount,
}: {
  user: WorkspaceUser;
  account: WorkspaceAccount;
  saveAccount: (
    account: WorkspaceAccount,
    activity?: { action: string; detail: string },
  ) => void;
}) {
  const saved = user.crowdin;
  const [organization, setOrganization] = useState(saved?.organization ?? "");
  const [token, setToken] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  function persist(next: WorkspaceUser, action: string) {
    saveAccount(
      {
        ...account,
        users: account.users.map((item) => (item.id === user.id ? next : item)),
      },
      { action, detail: next.email },
    );
  }

  function save(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    let org = "";
    try {
      org = normalizeCrowdinOrganization(organization);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Invalid organization.");
      return;
    }
    const nextToken = token.trim() || saved?.token || "";
    if (!nextToken) {
      setMessage("A personal access token is required.");
      return;
    }
    persist(
      { ...user, crowdin: { organization: org, token: nextToken } },
      "Saved Crowdin credentials",
    );
    setOrganization(org);
    setToken("");
    setMessage(saved?.token && !token.trim() ? "Organization saved." : "Crowdin credentials saved.");
  }

  function clearCredentials() {
    const { crowdin: _removed, ...rest } = user;
    persist(rest, "Removed Crowdin credentials");
    setToken("");
    setOrganization("");
    setMessage("Crowdin credentials removed.");
  }

  async function testConnection() {
    setMessage("");
    const nextToken = token.trim() || saved?.token || "";
    if (!nextToken) {
      setMessage("Enter a token first.");
      return;
    }
    let org = "";
    try {
      org = normalizeCrowdinOrganization(organization);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Invalid organization.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/integrations/crowdin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "projects", token: nextToken, organization: org }),
      });
      const payload = (await response.json()) as { projects?: unknown[]; error?: string };
      if (!response.ok) {
        setMessage(payload.error || "Crowdin rejected those credentials.");
        return;
      }
      const count = payload.projects?.length ?? 0;
      setMessage(
        count
          ? `Connected. This token can see ${count} project${count === 1 ? "" : "s"}.`
          : "Connected. This token cannot see any project yet.",
      );
    } catch {
      setMessage("Could not reach Crowdin.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4">
      <article className="panel space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold">Crowdin</h2>
            <p className="mt-1 max-w-xl text-sm text-[var(--ink-soft)]">
              Personal access token from Crowdin Account Settings, API. It needs
              access to projects and reports. Leave the organization empty for
              crowdin.com. For Enterprise, enter the name from name.crowdin.com.
            </p>
          </div>
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
              saved?.token
                ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                : "bg-[var(--line)] text-[var(--ink-soft)]"
            }`}
          >
            {saved?.token ? "Saved" : "Not set"}
          </span>
        </div>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={save}>
          <div className="field">
            <label htmlFor="crowdin-org">Organization</label>
            <input
              id="crowdin-org"
              value={organization}
              placeholder="Empty for crowdin.com"
              autoComplete="off"
              onChange={(event) => setOrganization(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="crowdin-token">Personal access token</label>
            <input
              id="crowdin-token"
              type="password"
              value={token}
              placeholder={saved?.token ? "Token saved" : "Paste a token"}
              autoComplete="new-password"
              onChange={(event) => setToken(event.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Button type="submit">Save</Button>
            <Button type="button" variant="secondary" disabled={busy} onClick={() => void testConnection()}>
              {busy ? "Checking…" : "Test connection"}
            </Button>
            {saved?.token ? (
              <Button type="button" variant="ghost" onClick={clearCredentials}>
                Remove
              </Button>
            ) : null}
          </div>
        </form>
        {saved?.token ? (
          <p className="text-sm text-[var(--ink-soft)]">
            The token stays hidden. Enter a new one only to replace it.
          </p>
        ) : null}
        {message ? <p className="text-sm text-[var(--ink-soft)]">{message}</p> : null}
      </article>
    </div>
  );
}
