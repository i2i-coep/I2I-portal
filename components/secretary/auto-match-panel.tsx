"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type MatchedRow = { project_code: string | null; team_name: string; [key: string]: unknown };
type UnmatchedRow = { project_code: string | null; team_name: string };

export function AutoMatchPanel({
  endpoint,
  title,
  description,
  buttonLabel,
  matchedExtraLabel,
}: {
  endpoint: string;
  title: string;
  description: string;
  buttonLabel: string;
  /** Key on each matched row to show as the "assigned to" name, e.g. "ambassador_name". */
  matchedExtraLabel: string;
}) {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ matched: MatchedRow[]; unmatched: UnmatchedRow[]; message: string } | null>(
    null
  );

  async function run() {
    setRunning(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch(endpoint, { method: "POST" });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error || `Auto-match failed (${res.status})`);
      setResult(json);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Auto-match failed. Try again.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="rounded-2xl border border-line bg-surface p-6">
      <h3 className="font-display text-base font-semibold text-ink">{title}</h3>
      <p className="mt-1 text-xs text-muted">{description}</p>

      <button
        onClick={run}
        disabled={running}
        className="mt-4 rounded-lg bg-marigold px-4 py-2 text-sm font-semibold text-ink disabled:opacity-50"
      >
        {running ? "Matching..." : buttonLabel}
      </button>

      {error && (
        <p className="mt-3 rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-400">
          {error}
        </p>
      )}

      {result && (
        <div className="mt-4 space-y-3">
          <p className="text-sm font-medium text-ink">{result.message}</p>
          {result.matched.length > 0 && (
            <div className="rounded-lg border border-marigold/30 bg-marigold/10 p-3">
              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted">
                Matched ({result.matched.length})
              </p>
              <ul className="space-y-0.5 text-xs text-ink-light">
                {result.matched.map((m, i) => (
                  <li key={i}>
                    {m.project_code ?? "Pending"} — {m.team_name} → {String(m[matchedExtraLabel] ?? "")}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {result.unmatched.length > 0 && (
            <div className="rounded-lg border border-line bg-paper p-3">
              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted">
                Still needs a manual assignment ({result.unmatched.length})
              </p>
              <ul className="space-y-0.5 text-xs text-ink-light">
                {result.unmatched.map((t, i) => (
                  <li key={i}>
                    {t.project_code ?? "Pending"} — {t.team_name}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
