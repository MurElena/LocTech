"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui";
import type { CrowdinFile, CrowdinLanguage, CrowdinProject } from "@/lib/crowdin";
import type { CrowdinCredentials } from "@/lib/types";
import { parseXtmAnalysis, type XtmParseResult } from "@/lib/xtm-quoting";

export function CrowdinQuotePanel({
  credentials,
  serviceTags,
  onAnalysis,
}: {
  credentials?: CrowdinCredentials;
  serviceTags: string[];
  onAnalysis: (parsed: XtmParseResult) => void;
}) {
  const [projects, setProjects] = useState<CrowdinProject[]>([]);
  const [projectId, setProjectId] = useState("");
  const [fileBased, setFileBased] = useState(false);
  const [languages, setLanguages] = useState<CrowdinLanguage[]>([]);
  const [selectedLangs, setSelectedLangs] = useState<string[]>([]);
  const [files, setFiles] = useState<CrowdinFile[]>([]);
  const [limitFiles, setLimitFiles] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<number[]>([]);
  const [separateFiles, setSeparateFiles] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [includePretranslated, setIncludePretranslated] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [fileName, setFileName] = useState("");

  async function post(body: Record<string, unknown>) {
    const response = await fetch("/api/integrations/crowdin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: credentials?.token,
        organization: credentials?.organization ?? "",
        ...body,
      }),
    });
    const payload = (await response.json()) as {
      error?: string;
      projects?: CrowdinProject[];
      languages?: CrowdinLanguage[];
      files?: CrowdinFile[];
      fileBased?: boolean;
      fileName?: string;
      projectName?: string;
      xlsxBase64?: string;
    };
    if (!response.ok) throw new Error(payload.error || "Crowdin request failed.");
    return payload;
  }

  useEffect(() => {
    if (!credentials?.token) return;
    let cancelled = false;
    setBusy("projects");
    setError("");
    void (async () => {
      try {
        const response = await fetch("/api/integrations/crowdin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "projects",
            token: credentials.token,
            organization: credentials.organization ?? "",
          }),
        });
        const payload = (await response.json()) as { projects?: CrowdinProject[]; error?: string };
        if (cancelled) return;
        if (!response.ok) throw new Error(payload.error || "Could not load projects.");
        const next = payload.projects ?? [];
        setProjects(next);
        setProjectId((current) =>
          next.some((project) => String(project.id) === current) ? current : next[0] ? String(next[0].id) : "",
        );
        if (!next.length) setError("This token cannot see any Crowdin project.");
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load projects.");
      } finally {
        if (!cancelled) setBusy("");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [credentials?.token, credentials?.organization]);

  useEffect(() => {
    if (!credentials?.token || !projectId) return;
    let cancelled = false;
    setBusy("settings");
    setError("");
    void (async () => {
      try {
        const response = await fetch("/api/integrations/crowdin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "settings",
            token: credentials.token,
            organization: credentials.organization ?? "",
            projectId: Number(projectId),
          }),
        });
        const payload = (await response.json()) as {
          error?: string;
          languages?: CrowdinLanguage[];
          files?: CrowdinFile[];
          fileBased?: boolean;
        };
        if (cancelled) return;
        if (!response.ok) throw new Error(payload.error || "Could not load project settings.");
        const nextLanguages = payload.languages ?? [];
        setLanguages(nextLanguages);
        setSelectedLangs(nextLanguages.map((language) => language.id));
        setFileBased(Boolean(payload.fileBased));
        setFiles(payload.files ?? []);
        setLimitFiles(false);
        setSelectedFiles([]);
        setSeparateFiles(false);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load project settings.");
      } finally {
        if (!cancelled) setBusy("");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [credentials?.token, credentials?.organization, projectId]);

  const signedIn = Boolean(credentials?.token);

  function toggleId(list: string[], id: string) {
    return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
  }

  async function runAnalysis() {
    setError("");
    if (!serviceTags.length) {
      setError("Select at least one service.");
      return;
    }
    if (!projectId || !selectedLangs.length) {
      setError("Choose a project and at least one target language.");
      return;
    }
    if (limitFiles && !selectedFiles.length) {
      setError("Choose at least one file, or turn off the file limit.");
      return;
    }
    setBusy("analyse");
    try {
      const payload = await post({
        action: "analyse",
        projectId: Number(projectId),
        languageIds: selectedLangs,
        fileIds: limitFiles ? selectedFiles : [],
        separateFiles: limitFiles && separateFiles,
        dateFrom,
        dateTo,
        includePretranslated,
      });
      if (!payload.xlsxBase64 || !payload.fileName) {
        throw new Error("Crowdin did not return an analysis workbook.");
      }
      const bytes = Uint8Array.from(atob(payload.xlsxBase64), (char) => char.charCodeAt(0));
      const parsed = parseXtmAnalysis(
        bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
        payload.fileName,
      );
      if (!parsed.projectName && payload.projectName) parsed.projectName = payload.projectName;
      setFileName(payload.fileName);
      onAnalysis(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not build the Crowdin quote.");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="space-y-4">
      {signedIn ? null : (
        <p className="text-sm text-[var(--rose)]">
          Save a Crowdin token on your{" "}
          <Link href="/account" className="underline underline-offset-2">
            account Integrations tab
          </Link>{" "}
          before running an analysis.
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="field sm:col-span-2">
          <label htmlFor="crowdin-project">Project to quote</label>
          <select
            id="crowdin-project"
            value={projectId}
            disabled={!signedIn || !projects.length || busy === "projects"}
            onChange={(event) => setProjectId(event.target.value)}
          >
            {projects.length ? null : <option value="">No projects loaded</option>}
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name} (ID {project.id})
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="crowdin-from">Date from</label>
          <input
            id="crowdin-from"
            type="date"
            value={dateFrom}
            onChange={(event) => setDateFrom(event.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="crowdin-to">Date to</label>
          <input
            id="crowdin-to"
            type="datetime-local"
            value={dateTo}
            onChange={(event) => setDateTo(event.target.value)}
          />
        </div>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Target languages</legend>
        {languages.length ? (
          <>
            <button
              type="button"
              className="text-sm text-[var(--ink-soft)] underline underline-offset-2"
              onClick={() =>
                setSelectedLangs((current) =>
                  current.length === languages.length ? [] : languages.map((language) => language.id),
                )
              }
            >
              {selectedLangs.length === languages.length ? "Clear" : "All languages"}
            </button>
            <div className="flex max-h-40 flex-wrap gap-2 overflow-auto">
              {languages.map((language) => {
                const checked = selectedLangs.includes(language.id);
                return (
                  <label
                    key={language.id}
                    className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm ${
                      checked ? "border-[var(--accent)] bg-white" : "border-[var(--line)] bg-white text-[var(--ink-soft)]"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => setSelectedLangs((current) => toggleId(current, language.id))}
                    />
                    {language.name} [{language.id}]
                  </label>
                );
              })}
            </div>
          </>
        ) : (
          <p className="text-sm text-[var(--ink-soft)]">Choose a project to list its target languages.</p>
        )}
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Files</legend>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={limitFiles}
            disabled={!fileBased}
            onChange={(event) => {
              setLimitFiles(event.target.checked);
              if (!event.target.checked) {
                setSelectedFiles([]);
                setSeparateFiles(false);
              }
            }}
          />
          Limit the analysis to specific files
        </label>
        {fileBased ? (
          limitFiles ? (
            <div className="flex max-h-40 flex-col gap-1 overflow-auto rounded-xl border border-[var(--line)] bg-white p-2">
              {files.length ? (
                files.map((file) => {
                  const checked = selectedFiles.includes(file.id);
                  return (
                    <label key={file.id} className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedFiles((current) =>
                            checked ? current.filter((id) => id !== file.id) : [...current, file.id],
                          )
                        }
                      />
                      <span className="truncate">{file.path || file.name}</span>
                    </label>
                  );
                })
              ) : (
                <p className="text-sm text-[var(--ink-soft)]">This project has no files.</p>
              )}
            </div>
          ) : (
            <p className="text-sm text-[var(--ink-soft)]">All files are included.</p>
          )
        ) : (
          <p className="text-sm text-[var(--ink-soft)]">
            {projectId
              ? "This project is not file-based, so there is no file list."
              : "Choose a project to list its files."}
          </p>
        )}
        {limitFiles && selectedFiles.length > 1 ? (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={separateFiles}
              onChange={(event) => setSeparateFiles(event.target.checked)}
            />
            Separate block for each file
          </label>
        ) : null}
      </fieldset>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={includePretranslated}
          onChange={(event) => setIncludePretranslated(event.target.checked)}
        />
        Include unapproved strings that were only auto-translated
      </label>

      <Button type="button" disabled={!signedIn || busy !== ""} onClick={() => void runAnalysis()}>
        {busy === "analyse" ? "Creating the analysis…" : "Create analysis"}
      </Button>
      {fileName ? <p className="text-sm text-[var(--ink-soft)]">Analysis workbook: {fileName}</p> : null}
      {error ? <p className="text-sm text-[var(--rose)]">{error}</p> : null}
    </div>
  );
}
