import { NextResponse } from "next/server";
import { CrowdinClient, CrowdinError, normalizeCrowdinOrganization } from "@/lib/crowdin";

export const runtime = "nodejs";
export const maxDuration = 300;

type Body = {
  action?: string;
  token?: string;
  organization?: string;
  projectId?: number;
  languageIds?: string[];
  fileIds?: number[];
  separateFiles?: boolean;
  dateFrom?: string;
  dateTo?: string;
  includePretranslated?: boolean;
};

function optionalDate(value: unknown) {
  if (value == null || value === "") return undefined;
  const text = String(value).trim();
  if (!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?)?$/.test(text)) {
    throw new CrowdinError("Dates use YYYY-MM-DD or a date and time.");
  }
  return text;
}

export async function POST(request: Request) {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const token = body.token?.trim() ?? "";
  if (!token) {
    return NextResponse.json({ error: "A Crowdin token is required." }, { status: 400 });
  }

  let organization = "";
  try {
    organization = normalizeCrowdinOrganization(body.organization ?? "");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid organization.";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  try {
    const api = new CrowdinClient(token, organization);
    if (body.action === "projects") {
      const projects = await api.listProjects();
      return NextResponse.json({ projects });
    }
    if (body.action === "settings") {
      const projectId = Number(body.projectId);
      if (!Number.isFinite(projectId)) {
        return NextResponse.json({ error: "Choose a Crowdin project." }, { status: 400 });
      }
      const settings = await api.projectSettings(projectId);
      return NextResponse.json(settings);
    }
    if (body.action === "analyse") {
      const projectId = Number(body.projectId);
      const languageIds = (body.languageIds ?? []).filter((id) => typeof id === "string" && id);
      if (!Number.isFinite(projectId)) {
        return NextResponse.json({ error: "Choose a Crowdin project." }, { status: 400 });
      }
      const result = await api.analyse({
        projectId,
        languageIds,
        fileIds: (body.fileIds ?? []).map(Number).filter((id) => Number.isFinite(id)),
        separateFiles: body.separateFiles === true,
        dateFrom: optionalDate(body.dateFrom),
        dateTo: optionalDate(body.dateTo),
        includePretranslated: body.includePretranslated === true,
      });
      return NextResponse.json({
        fileName: result.fileName,
        projectName: result.projectName,
        xlsxBase64: Buffer.from(result.bytes).toString("base64"),
      });
    }
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (error) {
    const message = error instanceof CrowdinError ? error.message : "Crowdin request failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
