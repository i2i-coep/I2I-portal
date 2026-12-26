"use client";

import { useState } from "react";
import Link from "next/link";
import type { ChiefAmbassadorTeam } from "@/lib/chief-ambassador/teams";

function matches(t: ChiefAmbassadorTeam, query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const haystack = [t.project_code, t.team_name, t.leader_name, t.mentor?.full_name, t.ambassador?.full_name]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return haystack.includes(needle);
}

export function ChiefAmbassadorTeamsGrid({ teams }: { teams: ChiefAmbassadorTeam[] }) {
  const [query, setQuery] = useState("");
  const filtered = teams.filter((t) => matches(t, query));

  return (
    <div>
      {teams.length > 4 && (
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by project code, team name, mentor, or ambassador…"
          className="w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted"
        />
      )}

      {filtered.length === 0 ? (
        <p className="mt-3 text-sm text-muted">No teams match &quot;{query}&quot;.</p>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {filtered.map((t) => (
            <Link
              key={t.id}
              href={`/portal/ambassador/oversight/teams/${t.id}`}
              className="rounded-xl border border-line bg-paper p-3 transition hover:border-marigold/40"
            >
              <p className="text-xs font-medium text-muted">{t.project_code ?? "PENDING"}</p>
              <p className="text-sm font-semibold text-ink">{t.team_name}</p>
              <p className="text-xs text-muted">{t.college_name}</p>
              <p className="mt-1.5 text-[11px] text-ink-light">
                Mentor: {t.mentor?.full_name ?? "Not assigned"} · Ambassador: {t.ambassador?.full_name ?? "Not assigned"}
              </p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
