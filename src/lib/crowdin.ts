import * as XLSX from "xlsx";

/**
 * Crowdin cost-estimate analysis, following crowdin_analysis.py.
 * Login is a personal access token (Bearer) plus an optional Enterprise
 * organization. The script's Excel is what the XTM quote parser reads.
 */

const FUZZY_BANDS = ["99-95", "94-85", "84-75"] as const;

const TM_ROWS: [string, string, string][] = [
  ["101% (Perfect) match", "tm", "perfect"],
  ["100% match", "tm", "100"],
  ...FUZZY_BANDS.map(
    (band) =>
      [`${band.split("-").reverse().join("-")} Fuzzy match`, "tm", band] as [
        string,
        string,
        string,
      ],
  ),
];

const INTERNAL_ROWS: [string, string, string][] = [
  ["101% repetition", "internal", "perfect"],
  ["100% repetition", "internal", "100"],
  ...FUZZY_BANDS.map(
    (band) =>
      [
        `${band.split("-").reverse().join("-")} Internal fuzzy`,
        "internal",
        band,
      ] as [string, string, string],
  ),
];

const NO_MATCH = ["none", "none"] as const;
const ALL_BUCKETS = [
  ...TM_ROWS.map((row) => [row[1], row[2]] as const),
  ...INTERNAL_ROWS.map((row) => [row[1], row[2]] as const),
  NO_MATCH,
];

const UNITS = ["strings", "words", "chars_with_spaces", "chars"] as const;
type Unit = (typeof UNITS)[number];
type Counts = Record<Unit, Record<string, number>>;

const SOURCES: Record<string, string> = {
  tmMatch: "tm",
  internalMatch: "internal",
  default: "none",
};

export class CrowdinError extends Error {}

export type CrowdinProject = { id: number; name: string };
export type CrowdinLanguage = { id: string; name: string };
export type CrowdinFile = { id: number; name: string; path: string };

export type CrowdinAnalyseOptions = {
  projectId: number;
  languageIds: string[];
  fileIds?: number[];
  separateFiles?: boolean;
  dateFrom?: string;
  dateTo?: string;
  includePretranslated?: boolean;
};

export function normalizeCrowdinOrganization(value: string) {
  const stripped = value
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/(\.api)?\.crowdin\.com.*$/i, "");
  if (stripped && !/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(stripped)) {
    throw new CrowdinError(
      "The organization name is only the first part of name.crowdin.com.",
    );
  }
  return stripped;
}

function bucketKey(source: string, name: string) {
  return `${source}|${name}`;
}

function emptyCounts(): Counts {
  const counts = {} as Counts;
  for (const unit of UNITS) {
    counts[unit] = {};
    for (const [source, name] of ALL_BUCKETS) {
      counts[unit][bucketKey(source, name)] = 0;
    }
  }
  return counts;
}

function asWhole(value: unknown, where: string) {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number) || !Number.isInteger(number)) {
    throw new CrowdinError(
      `Expected a whole number at '${where}', got ${String(value).slice(0, 60)}.`,
    );
  }
  return number;
}

function parseBlock(block: Record<string, unknown>) {
  const matches = block.detailedMatches as Record<string, Record<string, Record<string, unknown>>> | undefined;
  const stats = block.detailedStatistics as { untranslated?: Record<string, unknown> } | undefined;
  if (!matches || !stats?.untranslated) {
    throw new CrowdinError("Unexpected Crowdin report layout.");
  }
  const counts = emptyCounts();
  let sawNoMatch = false;
  for (const [group, buckets] of Object.entries(matches)) {
    if (group === "total" || !buckets || typeof buckets !== "object") continue;
    for (const [name, perUnit] of Object.entries(buckets)) {
      const source = SOURCES[group];
      const key =
        source === "none" && name === "noMatch"
          ? bucketKey("none", "none")
          : bucketKey(source ?? "", name);
      const known = UNITS.some((unit) => key in counts[unit]);
      if (!known) {
        const any = UNITS.some((unit) => {
          const number = Number(perUnit?.[unit] ?? 0);
          return Number.isFinite(number) && number !== 0;
        });
        if (any) throw new CrowdinError(`Unknown match type '${group}.${name}'.`);
        continue;
      }
      if (key === bucketKey("none", "none")) sawNoMatch = true;
      for (const unit of UNITS) {
        counts[unit][key] += asWhole(perUnit?.[unit], `${group}.${name}.${unit}`);
      }
    }
  }
  if (!sawNoMatch) throw new CrowdinError("The breakdown has no 'No match' figure.");
  for (const unit of UNITS) {
    const total = asWhole(stats.untranslated[unit], `untranslated.${unit}`);
    const actual = Object.values(counts[unit]).reduce((sum, n) => sum + n, 0);
    if (actual !== total) {
      throw new CrowdinError(
        `${unit}: categories add up to ${actual}, Crowdin's untranslated total is ${total}.`,
      );
    }
  }
  return counts;
}

export class CrowdinClient {
  private base: string;
  private token: string;

  constructor(token: string, organization?: string) {
    const org = organization ? normalizeCrowdinOrganization(organization) : "";
    this.base = org
      ? `https://${org}.api.crowdin.com/api/v2`
      : "https://api.crowdin.com/api/v2";
    this.token = token.trim();
    if (!this.token) throw new CrowdinError("A token is required.");
  }

  private async request(method: string, path: string, body?: unknown): Promise<unknown> {
    let lastError = "Crowdin request failed.";
    for (let attempt = 0; attempt < 6; attempt++) {
      let response: Response;
      try {
        response = await fetch(this.base + path, {
          method,
          headers: {
            Authorization: `Bearer ${this.token}`,
            Accept: "application/json",
            ...(body ? { "Content-Type": "application/json" } : {}),
          },
          body: body ? JSON.stringify(body) : undefined,
        });
      } catch {
        if (method !== "GET" || attempt === 5) {
          throw new CrowdinError("Network error talking to Crowdin.");
        }
        await sleep(2 ** attempt * 1000);
        continue;
      }
      const retryable = response.status === 429 || (method === "GET" && response.status >= 500);
      if (retryable && attempt < 5) {
        const wait = Number(response.headers.get("Retry-After"));
        await sleep((Number.isFinite(wait) && wait > 0 ? wait : 2 ** attempt) * 1000);
        continue;
      }
      if (response.status === 401) {
        throw new CrowdinError(
          "Authentication failed (401). Check the token and organization name.",
        );
      }
      if (!response.ok) {
        const text = await response.text();
        lastError = `${method} ${path} failed (${response.status}): ${text.slice(0, 400)}`;
        throw new CrowdinError(lastError);
      }
      return response.json();
    }
    throw new CrowdinError(lastError);
  }

  private async get(path: string, params?: Record<string, string | number>) {
    const query = params
      ? `?${new URLSearchParams(
          Object.entries(params).map(([key, value]) => [key, String(value)]),
        )}`
      : "";
    const payload = (await this.request("GET", path + query)) as { data: unknown };
    return payload.data;
  }

  private async getAll(path: string, extra?: Record<string, string | number>) {
    const items: Record<string, unknown>[] = [];
    let offset = 0;
    while (true) {
      const page = (await this.get(path, { limit: 500, offset, ...extra })) as {
        data: Record<string, unknown>;
      }[];
      items.push(...page.map((entry) => entry.data));
      if (page.length < 500) return items;
      offset += 500;
    }
  }

  async listProjects(): Promise<CrowdinProject[]> {
    const projects = await this.getAll("/projects");
    return projects
      .map((project) => ({
        id: Number(project.id),
        name: String(project.name ?? project.id),
      }))
      .filter((project) => Number.isFinite(project.id))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async projectSettings(projectId: number) {
    const project = (await this.get(`/projects/${projectId}`)) as {
      name?: string;
      type?: number | string;
      targetLanguages?: { id?: string; name?: string }[];
    };
    const languages = (project.targetLanguages ?? [])
      .map((language) => ({
        id: String(language.id ?? ""),
        name: String(language.name ?? language.id ?? ""),
      }))
      .filter((language) => language.id)
      .sort((a, b) => a.name.localeCompare(b.name));
    const fileBased = Number(project.type ?? 0) === 0;
    const files = fileBased ? await this.listFiles(projectId) : [];
    return {
      name: String(project.name ?? projectId),
      fileBased,
      languages,
      files,
    };
  }

  async listFiles(projectId: number): Promise<CrowdinFile[]> {
    const files = await this.getAll(`/projects/${projectId}/files`, { recursion: 1 });
    return files
      .map((file) => ({
        id: Number(file.id),
        name: String(file.name ?? file.id),
        path: String(file.path || file.name || file.id),
      }))
      .filter((file) => Number.isFinite(file.id))
      .sort((a, b) => a.path.localeCompare(b.path));
  }

  async analyse(options: CrowdinAnalyseOptions) {
    const languageIds = options.languageIds.filter(Boolean);
    if (!languageIds.length) throw new CrowdinError("Select at least one target language.");
    const settings = await this.projectSettings(options.projectId);
    const chosen = languageIds
      .map((id) => settings.languages.find((language) => language.id === id))
      .filter((language): language is CrowdinLanguage => Boolean(language));
    if (!chosen.length) throw new CrowdinError("None of the selected languages are on that project.");

    const requested = (options.fileIds ?? []).filter((id) => Number.isFinite(id));
    const known = new Map(settings.files.map((file) => [file.id, file]));
    const picked = requested.map((id) => known.get(id)).filter((file): file is CrowdinFile => Boolean(file));
    const separate = Boolean(options.separateFiles) && picked.length > 1;
    const scopes = separate
      ? picked.map((file) => ({
          ids: [file.id],
          label: file.path || file.name,
          tag: String(file.id),
        }))
      : [
          {
            ids: picked.map((file) => file.id),
            label: picked.length
              ? picked.map((file) => file.name).join(", ")
              : `All files - ${settings.name}`,
            tag: picked.length ? "selection" : "all",
          },
        ];

    const blocks: AnalysisBlock[] = [];
    for (const language of chosen) {
      const report = await this.costEstimate(
        options.projectId,
        reportSchema(language.id, {
          fileIds: scopes.flatMap((scope) => scope.ids),
          dateFrom: options.dateFrom,
          dateTo: options.dateTo,
          includePretranslated: options.includePretranslated,
        }),
      );
      const entry = languageEntry(report, language.id);
      if (!entry || scopes.length === 1) {
        blocks.push({
          fileLabel: scopes[0].label,
          language: language.name,
          date: new Date(),
          counts: entry ? parseBlock(entry) : emptyCounts(),
        });
        continue;
      }
      const fileRows = Array.isArray(entry.files) ? entry.files : [];
      const byId = new Map<string, Record<string, unknown>>();
      for (const item of fileRows) {
        const row = item as { file?: { id?: number | string } };
        if (row.file?.id != null) byId.set(String(row.file.id), item as Record<string, unknown>);
      }
      for (const scope of scopes) {
        const item = byId.get(String(scope.ids[0]));
        blocks.push({
          fileLabel: scope.label,
          language: language.name,
          date: new Date(),
          counts: item ? parseBlock(item) : emptyCounts(),
        });
      }
    }
    const stamp = timestamp(new Date());
    const safe =
      settings.name.replace(/[^\w-]+/g, "_").replace(/^_|_$/g, "") || String(options.projectId);
    return {
      fileName: `${safe}_analysis_${stamp}.xlsx`,
      projectName: settings.name,
      bytes: workbookBytes(blocks),
    };
  }

  private async costEstimate(projectId: number, schema: Record<string, unknown>) {
    const path = `/projects/${projectId}/reports`;
    const created = (await this.request("POST", path, {
      name: "costs-estimation-pe",
      schema,
    })) as { data: { identifier: string; status: string } };
    let job = created.data;
    const deadline = Date.now() + 180_000;
    let delay = 1000;
    while (job.status !== "finished") {
      if (job.status === "failed" || job.status === "canceled" || job.status === "cancelled") {
        throw new CrowdinError(`Report generation ${job.status}.`);
      }
      if (Date.now() > deadline) throw new CrowdinError("Timed out waiting for the Crowdin report.");
      await sleep(delay);
      delay = Math.min(delay * 1.5, 10_000);
      job = (await this.get(`${path}/${job.identifier}`)) as { identifier: string; status: string };
    }
    const link = (await this.get(`${path}/${job.identifier}/download`)) as { url?: string };
    if (!link.url) throw new CrowdinError("Crowdin did not return a report download link.");
    const response = await fetch(link.url);
    if (!response.ok) throw new CrowdinError("Could not download the Crowdin report.");
    return response.json() as Promise<unknown>;
  }
}

function reportSchema(
  languageId: string,
  options: {
    fileIds?: number[];
    dateFrom?: string;
    dateTo?: string;
    includePretranslated?: boolean;
  },
) {
  const schema: Record<string, unknown> = {
    languageId,
    unit: "words",
    currency: "USD",
    format: "json",
    baseRates: { fullTranslation: 1, proofread: 0 },
    individualRates: [],
    netRateSchemes: {
      tmMatch: ["perfect", "100", ...FUZZY_BANDS].map((matchType) => ({
        matchType,
        price: 0.5,
      })),
    },
    calculateInternalMatches: true,
    includePreTranslatedStrings: Boolean(options.includePretranslated),
    skipArchiving: true,
  };
  if (options.fileIds?.length) schema.fileIds = options.fileIds;
  if (options.dateFrom) schema.dateFrom = options.dateFrom;
  if (options.dateTo) schema.dateTo = options.dateTo;
  return schema;
}

function languageEntry(report: unknown, languageId: string) {
  const data = (report as { data?: unknown }).data;
  if (!Array.isArray(data)) throw new CrowdinError("The report has no data list.");
  if (!data.length) return null;
  const entry = data.find(
    (item) => (item as { language?: { id?: string } }).language?.id === languageId,
  ) as Record<string, unknown> | undefined;
  if (!entry) throw new CrowdinError(`The report has no entry for language '${languageId}'.`);
  return entry;
}

type AnalysisBlock = {
  fileLabel: string;
  language: string;
  date: Date;
  counts: Counts;
};

function timestamp(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}`;
}

function dataRow(label: string, values: Record<Unit, number>, totals: Record<Unit, number>) {
  const percent = (unit: Unit) =>
    totals[unit] ? Math.round((values[unit] / totals[unit]) * 100) : 0;
  return [
    label,
    values.strings,
    values.words,
    percent("words"),
    values.chars_with_spaces,
    percent("chars_with_spaces"),
    values.chars,
  ];
}

function valuesFor(counts: Counts, source: string, bucket: string) {
  const key = bucketKey(source, bucket);
  return {
    strings: counts.strings[key] ?? 0,
    words: counts.words[key] ?? 0,
    chars_with_spaces: counts.chars_with_spaces[key] ?? 0,
    chars: counts.chars[key] ?? 0,
  } satisfies Record<Unit, number>;
}

/** Same sheet layout as crowdin_analysis.py write_excel. */
export function workbookBytes(blocks: AnalysisBlock[]) {
  const rows: unknown[][] = [];
  blocks.forEach((block, index) => {
    if (index) rows.push([]);
    const date = `${block.date.getFullYear()}-${String(block.date.getMonth() + 1).padStart(2, "0")}-${String(block.date.getDate()).padStart(2, "0")} ${String(block.date.getHours()).padStart(2, "0")}:${String(block.date.getMinutes()).padStart(2, "0")}`;
    rows.push(["File", block.fileLabel, "Target language", block.language, "Date", date]);
    rows.push([
      "Initial",
      "Strings",
      "Words",
      "Word %",
      "Characters",
      "Characters %",
      "Characters excluding spaces",
    ]);
    const totals = {
      strings: Object.values(block.counts.strings).reduce((sum, n) => sum + n, 0),
      words: Object.values(block.counts.words).reduce((sum, n) => sum + n, 0),
      chars_with_spaces: Object.values(block.counts.chars_with_spaces).reduce((sum, n) => sum + n, 0),
      chars: Object.values(block.counts.chars).reduce((sum, n) => sum + n, 0),
    } satisfies Record<Unit, number>;
    rows.push(dataRow("Total count", totals, totals));
    for (const [title, group] of [
      ["Translation memory-matching", TM_ROWS],
      ["Internal matching", INTERNAL_ROWS],
    ] as const) {
      rows.push([title]);
      for (const [label, source, bucket] of group) {
        rows.push(dataRow(label, valuesFor(block.counts, source, bucket), totals));
      }
    }
    rows.push(dataRow("No matching", valuesFor(block.counts, "none", "none"), totals));
  });
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Sheet1");
  const out = XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer;
  return new Uint8Array(out);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Workbook used to confirm Crowdin rows quote with the XTM weights. */
export function exampleCrowdinWorkbook() {
  const counts = emptyCounts();
  const set = (source: string, bucket: string, words: number) => {
    counts.words[bucketKey(source, bucket)] = words;
    counts.strings[bucketKey(source, bucket)] = words;
  };
  set("tm", "perfect", 10);
  set("tm", "100", 20);
  set("tm", "99-95", 30);
  set("internal", "perfect", 5);
  set("internal", "100", 5);
  set("internal", "99-95", 8);
  set("none", "none", 40);
  return workbookBytes([
    {
      fileLabel: "All files - Demo",
      language: "German",
      date: new Date(2026, 10, 30, 12, 0),
      counts,
    },
  ]);
}
