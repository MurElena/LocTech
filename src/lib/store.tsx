"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { seedData, STORAGE_KEY } from "./seed";
import { migrateAppData } from "./migrate";
import { applyOpenOverdue } from "./billing";
import { readSessionUserId } from "./session";
import type {
  ActivityEntry,
  AppData,
  Assignment,
  Client,
  Invoice,
  InvoiceBillingStatus,
  Linguist,
  Project,
  Quote,
  WorkspaceAccount,
} from "./types";
import { DEFAULT_INVOICE_TEMPLATE, assignmentCost, uid } from "./types";

type StoreContextValue = {
  ready: boolean;
  data: AppData;
  reset: () => void;
  upsertClient: (client: Client) => void;
  upsertLinguist: (linguist: Linguist) => void;
  deleteLinguist: (id: string) => void;
  upsertProject: (project: Project) => void;
  deleteProject: (id: string) => void;
  addQuote: (projectId: string, quote: Quote) => void;
  upsertAssignment: (projectId: string, assignment: Assignment) => void;
  removeAssignment: (projectId: string, assignmentId: string) => void;
  createPO: (projectId: string, assignmentId: string) => string | null;
  createInvoice: (invoice: Invoice) => void;
  setProjectsInvoiceStatus: (
    projectIds: string[],
    status: InvoiceBillingStatus,
  ) => void;
  confirmPayments: (
    items: { projectId: string; assignmentId: string }[],
  ) => void;
  addQuotingSystem: (name: string) => void;
  saveAccount: (
    account: WorkspaceAccount,
    activity?: { action: string; detail: string },
  ) => void;
  getClient: (id: string) => Client | undefined;
  getLinguist: (id: string) => Linguist | undefined;
  getProject: (id: string) => Project | undefined;
  getInvoice: (id: string) => Invoice | undefined;
};

const StoreContext = createContext<StoreContextValue | null>(null);

const LEGACY_STORAGE_KEYS = [
  STORAGE_KEY,
  "loctech-data-v4",
  "loctech-data-v3",
  "loctech-data-v2",
  "loctech-data-v1",
] as const;

function readLegacyLocalStorage(): AppData | null {
  if (typeof window === "undefined") return null;
  try {
    for (const key of LEGACY_STORAGE_KEYS) {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      return migrateAppData(JSON.parse(raw));
    }
  } catch {
    return null;
  }
  return null;
}

function clearLegacyLocalStorage() {
  if (typeof window === "undefined") return;
  for (const key of LEGACY_STORAGE_KEYS) {
    localStorage.removeItem(key);
  }
}

async function fetchAppData(): Promise<{ data: AppData; empty: boolean }> {
  const res = await fetch("/api/data");
  if (!res.ok) throw new Error("Failed to load data");
  const json = (await res.json()) as { data: AppData; empty: boolean };
  return {
    data: migrateAppData(json.data),
    empty: Boolean(json.empty),
  };
}

async function putAppData(data: AppData): Promise<void> {
  const res = await fetch("/api/data", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ data }),
  });
  if (!res.ok) throw new Error("Failed to save data");
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(seedData);
  const [ready, setReady] = useState(false);
  const saveQueue = useRef(Promise.resolve());

  const persist = useCallback((next: AppData) => {
    saveQueue.current = saveQueue.current
      .then(() => putAppData(next))
      .catch((err) => {
        console.error("Failed to persist LocTech data to SQLite", err);
      });
  }, []);

  useEffect(() => {
    if (!ready) return;
    const next = applyOpenOverdue(data);
    if (next === data) return;
    setData(next);
    persist(next);
  }, [ready, data, persist]);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      try {
        const { data: serverData, empty } = await fetchAppData();
        let next = serverData;

        if (empty) {
          const legacy = readLegacyLocalStorage();
          next = legacy ?? structuredClone(seedData);
          await putAppData(next);
          clearLegacyLocalStorage();
        }

        if (!cancelled) {
          const billed = applyOpenOverdue(next);
          setData(billed);
          setReady(true);
          if (billed !== next) void putAppData(billed);
        }
      } catch (err) {
        console.error("Failed to load LocTech data", err);
        if (!cancelled) {
          const legacy = readLegacyLocalStorage();
          const billed = applyOpenOverdue(legacy ?? structuredClone(seedData));
          setData(billed);
          setReady(true);
        }
      }
    }

    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  const commit = useCallback(
    (
      next: AppData | ((prev: AppData) => AppData),
      activity?:
        | { action: string; detail: string }
        | ((prev: AppData) => { action: string; detail: string }),
    ) => {
      setData((prev) => {
        const value = typeof next === "function" ? next(prev) : next;
        if (!activity) {
          persist(value);
          return value;
        }
        const meta = typeof activity === "function" ? activity(prev) : activity;
        const userId = readSessionUserId() ?? "";
        const user = prev.account.users.find((item) => item.id === userId);
        const entry: ActivityEntry = {
          id: uid("act"),
          userId,
          userName: user
            ? `${user.firstName} ${user.lastName}`
            : "Signed out",
          at: new Date().toISOString(),
          action: meta.action,
          detail: meta.detail,
        };
        const recorded = {
          ...value,
          activity: [entry, ...(value.activity ?? [])].slice(0, 200),
        };
        persist(recorded);
        return recorded;
      });
    },
    [persist],
  );

  const reset = useCallback(() => {
    void (async () => {
      try {
        const res = await fetch("/api/data", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "reset" }),
        });
        if (!res.ok) throw new Error("reset failed");
        const json = (await res.json()) as { data: AppData };
        clearLegacyLocalStorage();
        setData(migrateAppData(json.data));
      } catch (err) {
        console.error("Failed to reset LocTech data", err);
        const fresh = structuredClone(seedData);
        persist(fresh);
        setData(fresh);
      }
    })();
  }, [persist]);

  const upsertClient = useCallback(
    (client: Client) => {
      commit((prev) => {
        const exists = prev.clients.some((c) => c.id === client.id);
        return {
          ...prev,
          clients: exists
            ? prev.clients.map((c) => (c.id === client.id ? client : c))
            : [...prev.clients, client],
        };
      }, { action: "Saved client", detail: client.name });
    },
    [commit],
  );

  const upsertLinguist = useCallback(
    (linguist: Linguist) => {
      commit((prev) => {
        const exists = prev.linguists.some((l) => l.id === linguist.id);
        return {
          ...prev,
          linguists: exists
            ? prev.linguists.map((l) => (l.id === linguist.id ? linguist : l))
            : [...prev.linguists, linguist],
        };
      }, {
        action: "Saved linguist",
        detail: `${linguist.firstName} ${linguist.lastName}`,
      });
    },
    [commit],
  );

  const deleteLinguist = useCallback(
    (id: string) => {
      commit(
        (prev) => ({
          ...prev,
          linguists: prev.linguists.filter((l) => l.id !== id),
        }),
        (prev) => ({
          action: "Removed linguist",
          detail:
            prev.linguists.find((item) => item.id === id)?.email ?? id,
        }),
      );
    },
    [commit],
  );

  const upsertProject = useCallback(
    (project: Project) => {
      commit((prev) => {
        const exists = prev.projects.some((p) => p.id === project.id);
        return {
          ...prev,
          projects: exists
            ? prev.projects.map((p) => (p.id === project.id ? project : p))
            : [...prev.projects, project],
        };
      }, { action: "Saved project", detail: project.name || project.id });
    },
    [commit],
  );

  const deleteProject = useCallback(
    (id: string) => {
      commit(
        (prev) => ({
          ...prev,
          projects: prev.projects.filter((p) => p.id !== id),
        }),
        (prev) => ({
          action: "Removed project",
          detail: prev.projects.find((item) => item.id === id)?.name ?? id,
        }),
      );
    },
    [commit],
  );

  const addQuote = useCallback(
    (projectId: string, quote: Quote) => {
      commit((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId
            ? {
                ...p,
                quotes: [...p.quotes, quote],
                revenue: quote.total,
                currency: quote.currency,
              }
            : p,
        ),
      }), { action: "Added quote", detail: quote.number });
    },
    [commit],
  );

  const upsertAssignment = useCallback(
    (projectId: string, assignment: Assignment) => {
      const normalized = {
        ...assignment,
        cost: assignmentCost(assignment),
      };
      commit((prev) => ({
        ...prev,
        projects: prev.projects.map((p) => {
          if (p.id !== projectId) return p;
          const exists = p.assignments.some((a) => a.id === normalized.id);
          return {
            ...p,
            assignments: exists
              ? p.assignments.map((a) =>
                  a.id === normalized.id ? normalized : a,
                )
              : [...p.assignments, normalized],
          };
        }),
      }), { action: "Assigned linguist", detail: normalized.role });
    },
    [commit],
  );

  const removeAssignment = useCallback(
    (projectId: string, assignmentId: string) => {
      commit((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId
            ? {
                ...p,
                assignments: p.assignments.filter((a) => a.id !== assignmentId),
              }
            : p,
        ),
      }), { action: "Removed assignment", detail: assignmentId });
    },
    [commit],
  );

  const createPO = useCallback(
    (projectId: string, assignmentId: string) => {
      let poNumber: string | null = null;
      commit((prev) => ({
        ...prev,
        projects: prev.projects.map((p) => {
          if (p.id !== projectId) return p;
          return {
            ...p,
            assignments: p.assignments.map((a) => {
              if (a.id !== assignmentId) return a;
              if (a.poNumber) {
                poNumber = a.poNumber;
                return a;
              }
              poNumber = `PO-${new Date().getFullYear()}-${String(
                Math.floor(Math.random() * 9000) + 1000,
              )}`;
              return {
                ...a,
                poNumber,
                poCreatedAt: new Date().toISOString().slice(0, 10),
              };
            }),
          };
        }),
      }), { action: "Created purchase order", detail: assignmentId });
      return poNumber;
    },
    [commit],
  );

  const createInvoice = useCallback(
    (invoice: Invoice) => {
      const projectIds = new Set(invoice.lines.map((l) => l.projectId));
      commit((prev) => ({
        ...prev,
        invoices: [...prev.invoices, invoice],
        projects: prev.projects.map((p) =>
          projectIds.has(p.id)
            ? {
                ...p,
                invoiceStatus: "invoiced" as const,
                invoiceId: invoice.id,
              }
            : p,
        ),
      }), { action: "Created invoice", detail: invoice.number });
    },
    [commit],
  );

  const setProjectsInvoiceStatus = useCallback(
    (projectIds: string[], status: InvoiceBillingStatus) => {
      const ids = new Set(projectIds);
      commit((prev) => ({
        ...prev,
        projects: prev.projects.map((project) =>
          ids.has(project.id) ? { ...project, invoiceStatus: status } : project,
        ),
      }), {
        action: "Changed invoice status",
        detail: `${status} · ${projectIds.length}`,
      });
    },
    [commit],
  );

  const confirmPayments = useCallback(
    (items: { projectId: string; assignmentId: string }[]) => {
      const ids = new Set(
        items.map((item) => `${item.projectId}:${item.assignmentId}`),
      );
      commit((prev) => ({
        ...prev,
        projects: prev.projects.map((project) => ({
          ...project,
          assignments: project.assignments.map((assignment) =>
            ids.has(`${project.id}:${assignment.id}`)
              ? { ...assignment, paymentDone: true }
              : assignment,
          ),
        })),
      }), { action: "Confirmed payments", detail: `${items.length} jobs` });
    },
    [commit],
  );

  const addQuotingSystem = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      commit((prev) => {
        const existing = prev.quotingSystems ?? [];
        const known = new Set(
          [...existing, "Manual", "Upload", "XTM", "Crowdin"].map((item) =>
            item.toLowerCase(),
          ),
        );
        if (known.has(trimmed.toLowerCase())) return prev;
        return { ...prev, quotingSystems: [...existing, trimmed] };
      }, { action: "Added quoting system", detail: trimmed });
    },
    [commit],
  );

  const saveAccount = useCallback(
    (
      account: WorkspaceAccount,
      activity = { action: "Updated account", detail: account.email },
    ) => {
      commit((prev) => ({ ...prev, account }), activity);
    },
    [commit],
  );

  const getClient = useCallback(
    (id: string) => data.clients.find((c) => c.id === id),
    [data.clients],
  );
  const getLinguist = useCallback(
    (id: string) => data.linguists.find((l) => l.id === id),
    [data.linguists],
  );
  const getProject = useCallback(
    (id: string) => data.projects.find((p) => p.id === id),
    [data.projects],
  );
  const getInvoice = useCallback(
    (id: string) => data.invoices.find((i) => i.id === id),
    [data.invoices],
  );

  const value = useMemo(
    () => ({
      ready,
      data,
      reset,
      upsertClient,
      upsertLinguist,
      deleteLinguist,
      upsertProject,
      deleteProject,
      addQuote,
      upsertAssignment,
      removeAssignment,
      createPO,
      createInvoice,
      setProjectsInvoiceStatus,
      confirmPayments,
      addQuotingSystem,
      saveAccount,
      getClient,
      getLinguist,
      getProject,
      getInvoice,
    }),
    [
      ready,
      data,
      reset,
      upsertClient,
      upsertLinguist,
      deleteLinguist,
      upsertProject,
      deleteProject,
      addQuote,
      upsertAssignment,
      removeAssignment,
      createPO,
      createInvoice,
      setProjectsInvoiceStatus,
      confirmPayments,
      addQuotingSystem,
      saveAccount,
      getClient,
      getLinguist,
      getProject,
      getInvoice,
    ],
  );

  return (
    <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used within StoreProvider");
  return ctx;
}

export function newProjectDraft(clientId: string): Project {
  const today = new Date().toISOString().slice(0, 10);
  return {
    id: uid("prj"),
    name: "",
    clientId,
    status: "quote",
    sourceLang: "EN",
    targetLangs: ["DE"],
    wordCount: 0,
    deadline: today,
    startDate: today,
    description: "",
    revenue: 0,
    currency: "EUR",
    quotes: [],
    assignments: [],
    tags: [],
    createdAt: today,
    invoiceStatus: "open",
  };
}

export function newLinguistDraft(): Linguist {
  return {
    id: uid("lng"),
    firstName: "",
    lastName: "",
    email: "",
    country: "",
    languagePairs: [
      { id: uid("pair"), sourceLang: "EN", targetLang: "DE" },
    ],
    serviceTags: ["Translation"],
    rates: [
      {
        id: uid("rt"),
        service: "Translation",
        sourceLang: "EN",
        targetLang: "DE",
        unit: "per_word",
        amount: 0.08,
        currency: "EUR",
      },
    ],
    status: "tested",
    approvedClientIds: [],
    bannedClientIds: [],
    previousProjects: [],
    qualityScore: 3,
    deadlineScore: 3,
    paymentMethod: "wise",
    createdAt: new Date().toISOString().slice(0, 10),
  };
}

export function newClientDraft(billFrom?: string): Client {
  return {
    id: uid("cli"),
    name: "",
    contacts: [{ id: uid("ct"), name: "", email: "" }],
    currency: "EUR",
    priceLists: [],
    invoiceTemplate: {
      ...DEFAULT_INVOICE_TEMPLATE,
      billFrom: billFrom?.trim() || DEFAULT_INVOICE_TEMPLATE.billFrom,
    },
    catMappings: [],
    quoteTemplates: [],
    quotes: [],
    quoteTemplateFile: null,
    invoiceTemplateFile: null,
  };
}
