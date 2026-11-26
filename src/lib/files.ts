import type { StoredTemplateFile, TemplateKind } from "./types";
import { uid } from "./types";

const ALLOWED_EXT = [".xlsx", ".xls", ".docx", ".pdf"];

export function isAllowedTemplateFile(file: File) {
  const name = file.name.toLowerCase();
  return ALLOWED_EXT.some((ext) => name.endsWith(ext));
}

export function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function fileToStoredTemplate(
  file: File,
  kind: TemplateKind,
): Promise<StoredTemplateFile> {
  return new Promise((resolve, reject) => {
    if (!isAllowedTemplateFile(file)) {
      reject(new Error("Only .xlsx, .docx, or .pdf files are allowed."));
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      reject(new Error("File must be under 4 MB."));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      resolve({
        id: uid("file"),
        name: file.name,
        mimeType: file.type || "application/octet-stream",
        size: file.size,
        uploadedAt: new Date().toISOString(),
        dataUrl: String(reader.result),
        kind,
      });
    };
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.readAsDataURL(file);
  });
}

export function downloadStoredFile(file: StoredTemplateFile) {
  const a = document.createElement("a");
  a.href = file.dataUrl;
  a.download = file.name;
  a.click();
}
