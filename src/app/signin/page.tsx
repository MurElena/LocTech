"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import {
  DEMO_PASSWORD,
  hashPassword,
  newPasswordSalt,
  passwordMatches,
} from "@/lib/password";
import { setSessionUserId } from "@/lib/session";
import { useStore } from "@/lib/store";
import { uid, type WorkspaceUser } from "@/lib/types";

export default function SignInPage() {
  const { ready, data, saveAccount } = useStore();
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [error, setError] = useState("");

  async function signIn(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    const match = data.account.users.find(
      (item) => item.email.toLowerCase() === email.trim().toLowerCase(),
    );
    if (!match || !match.active) {
      setError("No active account uses that email.");
      return;
    }
    const ok = await passwordMatches(
      password,
      match.passwordSalt,
      match.passwordHash,
    );
    if (!ok) {
      setError("Password does not match.");
      return;
    }
    setSessionUserId(match.id);
    router.replace("/account");
  }

  async function createAccount(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (!firstName.trim() || !lastName.trim()) {
      setError("First and last name are required.");
      return;
    }
    if (!email.includes("@")) {
      setError("Enter a valid email.");
      return;
    }
    if (password.length < 6) {
      setError("Use at least 6 characters for the password.");
      return;
    }
    if (
      data.account.users.some(
        (item) => item.email.toLowerCase() === email.trim().toLowerCase(),
      )
    ) {
      setError("An account with that email already exists.");
      return;
    }
    const salt = newPasswordSalt();
    const user: WorkspaceUser = {
      id: uid("usr"),
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      email: email.trim(),
      role: "project_manager",
      active: true,
      passwordSalt: salt,
      passwordHash: await hashPassword(password, salt),
    };
    saveAccount(
      { ...data.account, users: [...data.account.users, user] },
      { action: "Created account", detail: user.email },
    );
    setSessionUserId(user.id);
    router.replace("/account");
  }

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-[var(--ink-soft)]">Loading…</p>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-5">
      <form
        className="panel w-full max-w-sm space-y-4 p-6"
        onSubmit={creating ? createAccount : signIn}
      >
        <div>
          <h1 className="text-xl font-semibold">
            {creating ? "Create account" : "Sign in"}
          </h1>
          <p className="mt-1 text-sm text-[var(--ink-soft)]">
            {creating
              ? "A project manager account keeps your name on the actions you take."
              : `Sample accounts use the password ${DEMO_PASSWORD}.`}
          </p>
        </div>
        {creating ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="field">
              <label htmlFor="first-name">First name</label>
              <input
                id="first-name"
                value={firstName}
                onChange={(event) => setFirstName(event.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="last-name">Last name</label>
              <input
                id="last-name"
                value={lastName}
                onChange={(event) => setLastName(event.target.value)}
              />
            </div>
          </div>
        ) : null}
        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            value={email}
            autoComplete="username"
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            value={password}
            autoComplete={creating ? "new-password" : "current-password"}
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>
        {error ? <p className="text-sm text-[var(--rose)]">{error}</p> : null}
        <Button type="submit" className="w-full">
          {creating ? "Create account" : "Sign in"}
        </Button>
        <button
          type="button"
          className="w-full text-center text-sm text-[var(--ink-soft)] underline underline-offset-2 hover:text-[var(--ink)]"
          onClick={() => {
            setCreating((value) => !value);
            setError("");
          }}
        >
          {creating ? "I already have an account" : "Create account"}
        </button>
      </form>
    </div>
  );
}
