"use client";

import { useEffect, useState } from "react";

const SESSION_KEY = "loctech-session-user";
const SESSION_EVENT = "loctech-session";

export function readSessionUserId() {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(SESSION_KEY);
}

export function setSessionUserId(id: string | null) {
  if (typeof window === "undefined") return;
  if (id) localStorage.setItem(SESSION_KEY, id);
  else localStorage.removeItem(SESSION_KEY);
  window.dispatchEvent(new Event(SESSION_EVENT));
}

export function useSessionUserId() {
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => setUserId(readSessionUserId());
    sync();
    window.addEventListener(SESSION_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(SESSION_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return userId;
}
