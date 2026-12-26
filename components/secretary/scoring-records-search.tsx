"use client";

import { useState } from "react";
import { TeamScoringRecords, type ScoringMeetingRow } from "@/components/mentorship/team-scoring-records";

type Entry = {
  team: { id: string; project_code: string | null; team_name: string };
  teamMeetings: ScoringMeetingRow[];
  mentorName: string | null;
  ambassadorName: string | null;
  chiefAmbassadorName: string | null;
};

function matches(entry: Entry, query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const haystack = [
    entry.team.project_code,
    entry.team.team_name,
    entry.mentorName,
    entry.ambassadorName,
    entry.chiefAmbassadorName,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return haystack.includes(needle);
}

export function ScoringRecordsSearch({ entries }: { entries: Entry[] }) {
  const [query, setQuery] = useState("");
  const filtered = entries.filter((e) => matches(e, query));

  return (
    <div>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search by project code, team name, mentor, ambassador, or chief ambassador…"
        className="mt-4 w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink placeholder:text-muted"
      />

      {filtered.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-line bg-surface px-5 py-8 text-center text-sm text-muted">
          No teams match &quot;{query}&quot;.
        </p>
      ) : (
        <div className="mt-4 space-y-6">
          {filtered.map((e) => (
            <TeamScoringRecords
              key={e.team.id}
              team={e.team}
              teamMeetings={e.teamMeetings}
              mentorName={e.mentorName}
              ambassadorName={e.ambassadorName}
              chiefAmbassadorName={e.chiefAmbassadorName}
            />
          ))}
        </div>
      )}
    </div>
  );
}
