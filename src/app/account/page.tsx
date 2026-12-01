"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AccountIntegrations } from "@/components/AccountIntegrations";
import { Button, PageHeader } from "@/components/ui";
import { hashPassword, newPasswordSalt, passwordMatches } from "@/lib/password";
import { setSessionUserId, useSessionUserId } from "@/lib/session";
import { useStore } from "@/lib/store";
import {
  type ActivityEntry,
  type WorkspaceAccount,
  type WorkspaceUser,
} from "@/lib/types";

export default function AccountPage() {
  const router = useRouter();
  const { ready, data, saveAccount } = useStore();
  const userId = useSessionUserId();
  const sessionKnown = userId !== undefined;
  const user = sessionKnown
    ? data.account.users.find((item) => item.id === userId && item.active)
    : undefined;

  useEffect(() => {
    if (ready && sessionKnown && !user) router.replace("/signin");
  }, [ready, sessionKnown, user, router]);

  if (!ready || !sessionKnown || !user) return <div className="panel p-8">Loading account…</div>;
  return (
    <Profile
      user={user}
      account={data.account}
      activity={data.activity}
      saveAccount={saveAccount}
    />
  );
}

function Profile({
  user,
  account,
  activity,
  saveAccount,
}: {
  user: WorkspaceUser;
  account: WorkspaceAccount;
  activity: ActivityEntry[];
  saveAccount: (
    account: WorkspaceAccount,
    activity?: { action: string; detail: string },
  ) => void;
}) {
  const [firstName, setFirstName] = useState(user.firstName);
  const [lastName, setLastName] = useState(user.lastName);
  const [email, setEmail] = useState(user.email);
  const [currentPassword, setCurrentPassword] = useState("");
  const [nextPassword, setNextPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [tab, setTab] = useState<"profile" | "integrations">("profile");
  const mine = activity.filter((entry) => entry.userId === user.id).slice(0, 12);

  function replaceUser(next: WorkspaceUser, action: string) {
    saveAccount(
      {
        ...account,
        users: account.users.map((item) => (item.id === user.id ? next : item)),
      },
      { action, detail: next.email },
    );
  }

  function saveProfile(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    if (!firstName.trim() || !lastName.trim()) {
      setMessage("First and last name are required.");
      return;
    }
    if (!email.includes("@")) {
      setMessage("Enter a valid email.");
      return;
    }
    const taken = account.users.some(
      (item) =>
        item.id !== user.id &&
        item.email.toLowerCase() === email.trim().toLowerCase(),
    );
    if (taken) {
      setMessage("Another account already uses that email.");
      return;
    }
    replaceUser(
      {
        ...user,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim(),
      },
      "Updated profile",
    );
    setMessage("Profile saved.");
  }

  async function resetPassword(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    const currentOk = await passwordMatches(
      currentPassword,
      user.passwordSalt,
      user.passwordHash,
    );
    if (!currentOk) {
      setMessage("Current password does not match.");
      return;
    }
    if (nextPassword.length < 6) {
      setMessage("Use at least 6 characters for the new password.");
      return;
    }
    if (nextPassword !== confirmPassword) {
      setMessage("New password and confirmation do not match.");
      return;
    }
    const salt = newPasswordSalt();
    replaceUser(
      {
        ...user,
        firstName: firstName.trim() || user.firstName,
        lastName: lastName.trim() || user.lastName,
        email: email.trim() || user.email,
        passwordSalt: salt,
        passwordHash: await hashPassword(nextPassword, salt),
      },
      "Reset password",
    );
    setCurrentPassword("");
    setNextPassword("");
    setConfirmPassword("");
    setMessage("Password updated.");
  }

  function logOut() {
    setSessionUserId(null);
  }

  function deleteAccount() {
    if (!confirm("Delete this account? Your name stays on actions already recorded.")) return;
    saveAccount(
      {
        ...account,
        users: account.users.filter((item) => item.id !== user.id),
      },
      { action: "Deleted account", detail: user.email },
    );
    setSessionUserId(null);
  }

  return (
    <div className="max-w-3xl space-y-8">
      <PageHeader
        eyebrow="Workspace"
        title={`${user.firstName} ${user.lastName}`}
        description="Your account. Actions you take in LocTech are stored with your name."
      />

      <div className="tabs">
        {(
          [
            ["profile", "Profile"],
            ["integrations", "Integrations"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className="tab"
            data-active={tab === id}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "integrations" ? (
        <AccountIntegrations user={user} account={account} saveAccount={saveAccount} />
      ) : (
        <>
      <form className="panel space-y-4 p-5" onSubmit={saveProfile}>
        <h2 className="font-semibold">Profile</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="field">
            <label htmlFor="profile-first">Name</label>
            <input
              id="profile-first"
              value={firstName}
              onChange={(event) => setFirstName(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="profile-last">Surname</label>
            <input
              id="profile-last"
              value={lastName}
              onChange={(event) => setLastName(event.target.value)}
            />
          </div>
          <div className="field sm:col-span-2">
            <label htmlFor="profile-email">Email</label>
            <input
              id="profile-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
        </div>
        <Button type="submit">Save profile</Button>
      </form>

      <form className="panel space-y-4 p-5" onSubmit={resetPassword}>
        <h2 className="font-semibold">Password reset</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="field sm:col-span-2">
            <label htmlFor="current-password">Current password</label>
            <input
              id="current-password"
              type="password"
              value={currentPassword}
              autoComplete="current-password"
              onChange={(event) => setCurrentPassword(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="new-password">New password</label>
            <input
              id="new-password"
              type="password"
              value={nextPassword}
              autoComplete="new-password"
              onChange={(event) => setNextPassword(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="confirm-password">Confirm new password</label>
            <input
              id="confirm-password"
              type="password"
              value={confirmPassword}
              autoComplete="new-password"
              onChange={(event) => setConfirmPassword(event.target.value)}
            />
          </div>
        </div>
        <Button type="submit">Update password</Button>
      </form>

      {message ? <p className="text-sm text-[var(--ink-soft)]">{message}</p> : null}

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" onClick={logOut}>
          Log out
        </Button>
        <Button type="button" variant="danger" onClick={deleteAccount}>
          Delete account
        </Button>
      </div>

      <section>
        <h2 className="mb-3 font-semibold">Your recent actions</h2>
        {mine.length === 0 ? (
          <p className="text-sm text-[var(--ink-soft)]">
            Nothing recorded for this account yet.
          </p>
        ) : (
          <div className="panel table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Action</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {mine.map((entry) => (
                  <tr key={entry.id}>
                    <td>{formatWhen(entry.at)}</td>
                    <td>{entry.action}</td>
                    <td>{entry.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
        </>
      )}
    </div>
  );
}

function formatWhen(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("en-GB", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
