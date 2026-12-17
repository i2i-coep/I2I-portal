"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

type Result = { updated: number; notFound: string[]; errors: string[]; message: string };

export function AmbassadorCapImportPanel() {
  const router = useRouter();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function upload(file: File) {
    setUploading(true);
    setError(null);
    setResult(null);
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/secretary/ambassador-cap-import", { method: "POST", body });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || `Import failed (${res.status})`);
      setResult(json);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed. Try again.");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="rounded-2xl border border-line bg-surface p-6">
      <h3 className="font-display text-base font-semibold text-ink">Project Caps (Mentor/Ambassador)</h3>
      <p className="mt-1 text-xs text-muted">
        Override the default 2-project cap for specific mentors or ambassadors — e.g. someone who
        should take up to 3. Upload a spreadsheet with columns &quot;Ambassador Email&quot; (or
        &quot;Email&quot;) and &quot;Project Limit&quot; (or &quot;Cap&quot;). Only rows for staff
        who already have an account are applied.
      </p>

      <input
        ref={inputRef}
        type="file"
        accept=".xlsx"
        className="hidden"
        id="ambassador-cap-import-input"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) upload(file);
        }}
      />
      <label
        htmlFor="ambassador-cap-import-input"
        className={`mt-3 inline-block cursor-pointer rounded-lg border border-line px-4 py-2.5 text-sm font-semibold text-ink-light transition ${
          uploading ? "cursor-not-allowed opacity-60" : "hover:border-marigold hover:text-marigold"
        }`}
        onClick={(e) => uploading && e.preventDefault()}
      >
        {uploading ? "Updating..." : "⬆ Upload Project Caps Spreadsheet"}
      </label>

      {error && <p className="mt-2 text-xs font-medium text-red-500">{error}</p>}

      {result && (
        <div className="mt-4 rounded-xl border border-marigold/30 bg-marigold/10 p-4 text-sm">
          <p className="font-medium text-ink">{result.message}</p>
          {result.notFound.length > 0 && (
            <p className="mt-1.5 text-xs text-red-500">No account found for: {result.notFound.join(", ")}</p>
          )}
          {result.errors.length > 0 && (
            <p className="mt-1.5 text-xs text-red-500">{result.errors.join(" / ")}</p>
          )}
        </div>
      )}
    </div>
  );
}
