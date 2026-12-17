"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

export function MentorMappingImportPanel() {
  const router = useRouter();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    assigned: number;
    teamNotFound: string[];
    mentorNotFound: string[];
    capExceeded: string[];
    message: string;
  } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function downloadTemplate() {
    setExporting(true);
    setExportError(null);
    try {
      const res = await fetch("/api/secretary/mentor-mapping-export");
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || `Export failed (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `i2i-mentor-mapping-template-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Export failed. Try again.");
    } finally {
      setExporting(false);
    }
  }

  async function uploadMapping(file: File) {
    setImporting(true);
    setImportError(null);
    setResult(null);
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/secretary/mentor-mapping-import", { method: "POST", body });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || `Import failed (${res.status})`);
      setResult(json);
      router.refresh();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Import failed. Try again.");
    } finally {
      setImporting(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="rounded-2xl border border-line bg-surface p-6">
      <h3 className="font-display text-base font-semibold text-ink">Mentor-Only Mapping (Touch-up)</h3>
      <p className="mt-1 text-xs text-muted">
        For mentor-only corrections after the Full Loop Mapping above — swap a single team&apos;s
        mentor without touching its ambassador. Requires the mentor&apos;s account to already exist.
        Download the list of teams still needing a mentor, fill in each row&apos;s Mentor Email, then
        upload it here. Re-uploading safely updates any team already mapped.
      </p>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button
          onClick={downloadTemplate}
          disabled={exporting}
          className="whitespace-nowrap rounded-lg bg-marigold px-4 py-2.5 text-sm font-semibold text-ink disabled:opacity-50"
        >
          {exporting ? "Preparing..." : "⬇ Download Mentor Mapping Template"}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx"
          className="hidden"
          id="mentor-mapping-import-input"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) uploadMapping(file);
          }}
        />
        <label
          htmlFor="mentor-mapping-import-input"
          className={`cursor-pointer whitespace-nowrap rounded-lg border border-line px-4 py-2.5 text-center text-sm font-semibold text-ink-light transition ${
            importing ? "cursor-not-allowed opacity-60" : "hover:border-marigold hover:text-marigold"
          }`}
          onClick={(e) => importing && e.preventDefault()}
        >
          {importing ? "Importing..." : "⬆ Upload Completed Mapping"}
        </label>
      </div>

      {exportError && <p className="mt-2 text-xs font-medium text-red-500">{exportError}</p>}
      {importError && <p className="mt-2 text-xs font-medium text-red-500">{importError}</p>}

      {result && (
        <div className="mt-4 rounded-xl border border-marigold/30 bg-marigold/10 p-4 text-sm">
          <p className="font-medium text-ink">{result.message}</p>
          {result.teamNotFound.length > 0 && (
            <p className="mt-1.5 text-xs text-red-500">Project codes not found: {result.teamNotFound.join(", ")}</p>
          )}
          {result.mentorNotFound.length > 0 && (
            <p className="mt-1.5 text-xs text-red-500">Mentor emails not found (check spelling / is_active): {result.mentorNotFound.join(", ")}</p>
          )}
          {result.capExceeded.length > 0 && (
            <p className="mt-1.5 text-xs text-red-500">Couldn&apos;t assign (cap or other rule): {result.capExceeded.join(", ")}</p>
          )}
        </div>
      )}
    </div>
  );
}
