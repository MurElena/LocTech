"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { seedData, STORAGE_KEY } from "./seed";
import { migrateAppData } from "./migrate";
import type {
  AppData,
  Assignment,
  Client,
  Invoice,
  Linguist,
  Project,
  Quote,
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
  getClient: (id: string) => Client | undefined;
  getLinguist: (id: string) => Linguist | undefined;
  getProject: (id: string) => Project | undefined;
  getInvoice: (id: string) => Invoice | undefined;
};

const StoreContext = createContext<StoreContextValue | null>(null);

function loadData(): AppData {
  if (typeof window === "undefined") return seedData;
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY) ??
      localStorage.getItem("loctech-data-v4") ??
      localStorage.getItem("loctech-data-v3") ??
      localStorage.getItem("loctech-data-v2") ??
      localStorage.getItem("loctech-data-v1");
    if (!raw) return structuredClone(seedData);
    return migrateAppData(JSON.parse(raw));
  } catch {
    return structuredClone(seedData);
  }
}

function persist(data: AppData) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(seedData);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setData(loadData());
    setReady(true);
  }, []);

  const commit = useCallback((next: AppData | ((prev: AppData) => AppData)) => {
    setData((prev) => {
      const value = typeof next === "function" ? next(prev) : next;
      persist(value);
      return value;
    });
  }, []);

  const reset = useCallback(() => {
    const fresh = structuredClone(seedData);
    persist(fresh);
    setData(fresh);
  }, []);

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
      });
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
      });
    },
    [commit],
  );

  const deleteLinguist = useCallback(
    (id: string) => {
      commit((prev) => ({
        ...prev,
        linguists: prev.linguists.filter((l) => l.id !== id),
      }));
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
      });
    },
    [commit],
  );

  const deleteProject = useCallback(
    (id: string) => {
      commit((prev) => ({
        ...prev,
        projects: prev.projects.filter((p) => p.id !== id),
      }));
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
      }));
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
      }));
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
      }));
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
      }));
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
      }));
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
    previousProjects: [],
    qualityScore: 3,
    deadlineScore: 3,
    paymentMethod: "wise",
    createdAt: new Date().toISOString().slice(0, 10),
  };
}

export function newClientDraft(): Client {
  return {
    id: uid("cli"),
    name: "",
    contacts: [{ id: uid("ct"), name: "", email: "" }],
    currency: "EUR",
    priceLists: [],
    invoiceTemplate: { ...DEFAULT_INVOICE_TEMPLATE },
    quoteTemplateFile: null,
    invoiceTemplateFile: null,
  };
}
