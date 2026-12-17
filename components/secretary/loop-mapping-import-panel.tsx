"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

type RoleOutcome = { status: "assigned" | "skipped" | "error"; detail: string };
type RowResult = { code: string; mentor: RoleOutcome; ambassador: RoleOutcome };
type AccountCreated = { email: string; role: string; password: string; fullName: string };

export function LoopMappingImportPanel() {
  const router = useRouter();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [result, setResult] = useState<{ results: RowResult[]; accountsCreated: AccountCreated[]; message: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function downloadTemplate() {
    setExporting(true);
    setExportError(null);
    try {
      const res = await fetch("/api/secretary/loop-mapping-export");
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || `Export failed (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `i2i-loop-mapping-template-${new Date().toISOString().slice(0, 10)}.xlsx`;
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
      const res = await fetch("/api/secretary/loop-mapping-import", { method: "POST", body });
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

  const rowsWithAssignment = result?.results.filter((r) => r.mentor.status === "assigned" || r.ambassador.status === "assigned") ?? [];
  const rowsWithError = result?.results.filter((r) => r.mentor.status === "error" || r.ambassador.status === "error") ?? [];

  function roleLine(label: string, outcome: RoleOutcome) {
    if (outcome.status === "assigned") return `${label}: ${outcome.detail}`;
    if (outcome.status === "skipped") return `${label}: not yet decided`;
    return `${label} ✕ ${outcome.detail}`;
  }

  return (
    <div className="rounded-2xl border border-marigold/30 bg-surface p-6">
      <h3 className="font-display text-base font-semibold text-ink">Full Loop Mapping (Mentor + Ambassador, Bulk)</h3>
      <p className="mt-1 text-xs text-muted">
        One upload creates each project&apos;s mentor + ambassador loop in one go. Download the
        template, fill in one row per project with who you&apos;ve decided for Mentor and Ambassador
        (an ambassador can repeat across up to 2 rows — same for a mentor). If an email doesn&apos;t
        already have a portal account, also fill its First/Last Name and one will be created
        automatically; if the email already has an account, First/Last Name can be left blank. Leave
        Mentor or Ambassador blank for a project you haven&apos;t decided yet — it&apos;s skipped and
        left as-is, not treated as an error, so you can fill it in on a later upload. Chief
        Ambassador allotment stays separate — use the panels below for that. Re-uploading safely
        updates any project already mapped.
      </p>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button
          onClick={downloadTemplate}
          disabled={exporting}
          className="whitespace-nowrap rounded-lg bg-marigold px-4 py-2.5 text-sm font-semibold text-ink disabled:opacity-50"
        >
          {exporting ? "Preparing..." : "⬇ Download Loop Mapping Template"}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx"
          className="hidden"
          id="loop-mapping-import-input"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) uploadMapping(file);
          }}
        />
        <label
          htmlFor="loop-mapping-import-input"
          className={`cursor-pointer whitespace-nowrap rounded-lg border border-line px-4 py-2.5 text-center text-sm font-semibold text-ink-light transition ${
            importing ? "cursor-not-allowed opacity-60" : "hover:border-marigold hover:text-marigold"
          }`}
          onClick={(e) => importing && e.preventDefault()}
        >
          {importing ? "Importing..." : "⬆ Upload Completed Loop Mapping"}
        </label>
      </div>

      {exportError && <p className="mt-2 text-xs font-medium text-red-500">{exportError}</p>}
      {importError && <p className="mt-2 text-xs font-medium text-red-500">{importError}</p>}

      {result && (
        <div className="mt-4 rounded-xl border border-marigold/30 bg-marigold/10 p-4 text-sm">
          <p className="font-medium text-ink">{result.message}</p>

          {result.accountsCreated.length > 0 && (
            <div className="mt-2 max-h-40 space-y-1 overflow-y-auto rounded-lg border border-line bg-surface p-2 text-xs">
              <p className="font-semibold text-ink-light">New accounts created:</p>
              {result.accountsCreated.map((a, i) => (
                <p key={i} className="text-ink-light">
                  {a.fullName} ({a.email}, {a.role}) — password: {a.password}
                </p>
              ))}
            </div>
          )}

          {rowsWithAssignment.length > 0 && (
            <div className="mt-2 max-h-40 space-y-1 overflow-y-auto rounded-lg border border-line bg-surface p-2 text-xs">
              <p className="font-semibold text-ink-light">Loops updated:</p>
              {rowsWithAssignment.map((r, i) => (
                <p key={i} className="text-ink-light">
                  {r.code}: {roleLine("Mentor", r.mentor)} · {roleLine("Ambassador", r.ambassador)}
                </p>
              ))}
            </div>
          )}

          {rowsWithError.length > 0 && (
            <div className="mt-2 max-h-40 space-y-1 overflow-y-auto rounded-lg border border-red-500/20 bg-red-500/5 p-2 text-xs">
              <p className="font-semibold text-red-400">Rows with problems:</p>
              {rowsWithError.map((r, i) => (
                <p key={i} className="text-red-400">
                  {r.code}: {roleLine("Mentor", r.mentor)} · {roleLine("Ambassador", r.ambassador)}
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
