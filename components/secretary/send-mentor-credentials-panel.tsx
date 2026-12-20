"use client";

import { useState } from "react";

type Result = { id: string; full_name: string; email: string; status: "sent" | "error"; error?: string };
type Response = { total: number; sent: number; failed: number; results: Result[]; message: string };

export function SendMentorCredentialsPanel() {
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Response | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  async function sendAll() {
    setSending(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/secretary/send-all-mentor-credentials", { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Send failed");
      setResult(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Send failed. Try again.");
    } finally {
      setSending(false);
      setConfirming(false);
    }
  }

  async function exportCredentials() {
    setExporting(true);
    setExportError(null);
    try {
      const res = await fetch("/api/secretary/mentor-credentials-export");
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || `Export failed (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `i2i-mentor-login-credentials-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setExportError(e instanceof Error ? e.message : "Export failed. Try again.");
    } finally {
      setExporting(false);
    }
  }

  const failedRows = result?.results.filter((r) => r.status === "error") ?? [];

  return (
    <div className="rounded-2xl border border-line bg-surface p-6">
      <h3 className="font-display text-base font-semibold text-ink">Send Mentor Login Credentials</h3>
      <p className="mt-1 text-xs text-muted">
        Emails every active Mentor their login email and password in one go — the same welcome email
        normally queued when their account is created. Anyone whose email was never sent gets it
        freshly generated now. This sends real email immediately; there&apos;s no undo. If your email
        provider is rate-limited, use the download button instead to get an Excel sheet with every
        mentor&apos;s exact login details and ready-to-paste email text, for sending manually.
      </p>

      {!confirming ? (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            onClick={() => setConfirming(true)}
            className="rounded-lg border border-line px-4 py-2.5 text-sm font-semibold text-ink-light transition hover:border-marigold hover:text-marigold"
          >
            Send to All Mentors
          </button>
          <button
            onClick={exportCredentials}
            disabled={exporting}
            className="rounded-lg border border-line px-4 py-2.5 text-sm font-semibold text-ink-light transition hover:border-marigold hover:text-marigold disabled:cursor-not-allowed disabled:opacity-60"
          >
            {exporting ? "Preparing..." : "Download Credentials (for manual send)"}
          </button>
        </div>
      ) : (
        <div className="mt-3 rounded-xl border border-marigold/30 bg-marigold/10 p-4">
          <p className="text-sm font-medium text-ink">
            This will immediately email login credentials to every active mentor. Continue?
          </p>
          <div className="mt-3 flex gap-2">
            <button
              onClick={sendAll}
              disabled={sending}
              className="rounded-lg bg-marigold px-4 py-2 text-sm font-semibold text-ink disabled:cursor-not-allowed disabled:opacity-60"
            >
              {sending ? "Sending... this may take up to a minute" : "Yes, send to all mentors"}
            </button>
            <button
              onClick={() => setConfirming(false)}
              disabled={sending}
              className="rounded-lg border border-line px-4 py-2 text-sm font-medium text-ink-light hover:bg-paper"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && <p className="mt-3 text-xs font-medium text-red-500">{error}</p>}
      {exportError && <p className="mt-3 text-xs font-medium text-red-500">{exportError}</p>}

      {result && (
        <div className="mt-4 rounded-xl border border-line bg-paper p-4 text-sm">
          <p className="font-medium text-ink">{result.message}</p>
          {failedRows.length > 0 && (
            <ul className="mt-2 space-y-1 text-xs text-red-500">
              {failedRows.map((r) => (
                <li key={r.id}>
                  {r.full_name} ({r.email}): {r.error}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
