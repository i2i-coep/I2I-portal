import { getAmbassadorCriteriaForMeetingType } from "@/lib/mentorship/ambassador-criteria";
import { MEETING_TYPES, getCriteriaForMeetingType } from "@/lib/mentorship/meeting-criteria";

export type ScoringMeetingRow = {
  id: string;
  team_id: string;
  meeting_type: string;
  meeting_date: string;
  mentor_score: number | null;
  mentor_comment: string | null;
  score_criterion_1: number | null;
  score_criterion_2: number | null;
  score_criterion_3: number | null;
  score_criterion_4: number | null;
  score_criterion_5: number | null;
  ambassador_score: number | null;
  members_present: number | null;
  minutes_notes: string | null;
  ambassador_score_criterion_1: number | null;
  ambassador_score_criterion_2: number | null;
  ambassador_score_criterion_3: number | null;
  ambassador_score_criterion_4: number | null;
  ambassador_score_criterion_5: number | null;
};

function formatDate(date: string) {
  return new Date(date).toLocaleDateString(undefined, { dateStyle: "medium" });
}

// Shared by the Secretary's Phase 3 page (looped over every team) and the
// Chief Ambassador's per-team Overview page (a single team) — every score
// and minutes-of-meeting entry either the mentor or the ambassador has
// logged, read-only, same two-table layout either way.
export function TeamScoringRecords({
  team,
  teamMeetings,
  mentorName,
  ambassadorName,
  chiefAmbassadorName,
}: {
  team: { id: string; project_code: string | null; team_name: string };
  teamMeetings: ScoringMeetingRow[];
  mentorName?: string | null;
  ambassadorName?: string | null;
  chiefAmbassadorName?: string | null;
}) {
  const mentorScored = teamMeetings.filter((m) => m.mentor_score != null);
  const ambassadorScored = teamMeetings.filter((m) => m.ambassador_score != null);
  const mentorAvg =
    mentorScored.length > 0
      ? (mentorScored.reduce((s, m) => s + (m.mentor_score ?? 0), 0) / mentorScored.length).toFixed(2)
      : null;
  const ambassadorAvg =
    ambassadorScored.length > 0
      ? (ambassadorScored.reduce((s, m) => s + (m.ambassador_score ?? 0), 0) / ambassadorScored.length).toFixed(2)
      : null;

  const showContactLine = mentorName !== undefined || ambassadorName !== undefined || chiefAmbassadorName !== undefined;

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-paper px-5 py-3.5">
        <div>
          <p className="text-xs font-medium text-muted">{team.project_code ?? "PENDING"}</p>
          <h3 className="font-display text-base font-semibold text-ink">{team.team_name}</h3>
          {showContactLine && (
            <p className="mt-0.5 text-xs text-muted">
              Mentor: {mentorName ?? "Not assigned"} · Ambassador: {ambassadorName ?? "Not assigned"}
              {chiefAmbassadorName !== undefined && <> · Chief Ambassador: {chiefAmbassadorName ?? "Not assigned"}</>}
            </p>
          )}
        </div>
        <div className="flex gap-4 text-right">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">
              Mentor Avg ({mentorScored.length}/{MEETING_TYPES.length})
            </p>
            <p className="font-display text-base font-bold text-marigold">{mentorAvg ?? "—"}/10</p>
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">
              Ambassador Avg ({ambassadorScored.length}/{MEETING_TYPES.length})
            </p>
            <p className="font-display text-base font-bold text-marigold">{ambassadorAvg ?? "—"}/10</p>
          </div>
        </div>
      </div>

      <div className="p-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-marigold">Mentor Scoring</p>
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="border-b border-line bg-paper text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Week</th>
                <th className="px-3 py-2 font-medium">Date</th>
                <th className="px-3 py-2 font-medium">Criteria Breakdown</th>
                <th className="px-3 py-2 font-medium">Average</th>
                <th className="px-3 py-2 font-medium">Comment</th>
              </tr>
            </thead>
            <tbody>
              {MEETING_TYPES.map((type, i) => {
                const m = teamMeetings.find((x) => x.meeting_type === type);
                const criteria = getCriteriaForMeetingType(type);
                return (
                  <tr key={type} className="border-b border-line last:border-0">
                    <td className="px-3 py-2.5 font-medium text-ink">Week {i + 1}</td>
                    <td className="px-3 py-2.5 text-muted">{m ? formatDate(m.meeting_date) : "—"}</td>
                    <td className="px-3 py-2.5">
                      {m?.mentor_score != null ? (
                        <div className="flex flex-wrap gap-x-2.5 gap-y-1 text-xs text-ink-light">
                          {criteria.map((c) => (
                            <span key={c.key}>
                              {c.label}: <span className="font-semibold text-ink">{m[c.key] ?? "—"}</span>
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-muted">{m ? "Not scored yet" : "Not raised yet"}</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      {m?.mentor_score != null ? (
                        <span className="font-display font-bold text-marigold">{m.mentor_score}/10</span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-ink-light">{m?.mentor_comment || "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <p className="mb-2 mt-5 text-xs font-semibold uppercase tracking-widest text-sky-400">
          Ambassador Scoring &amp; Minutes
        </p>
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[920px] text-left text-sm">
            <thead className="border-b border-line bg-paper text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Week</th>
                <th className="px-3 py-2 font-medium">Date</th>
                <th className="px-3 py-2 font-medium">Criteria Breakdown</th>
                <th className="px-3 py-2 font-medium">Average</th>
                <th className="px-3 py-2 font-medium">Present</th>
                <th className="px-3 py-2 font-medium">Minutes</th>
              </tr>
            </thead>
            <tbody>
              {MEETING_TYPES.map((type, i) => {
                const m = teamMeetings.find((x) => x.meeting_type === type);
                const criteria = getAmbassadorCriteriaForMeetingType(type);
                return (
                  <tr key={type} className="border-b border-line last:border-0">
                    <td className="px-3 py-2.5 font-medium text-ink">Week {i + 1}</td>
                    <td className="px-3 py-2.5 text-muted">{m ? formatDate(m.meeting_date) : "—"}</td>
                    <td className="px-3 py-2.5">
                      {m?.ambassador_score != null ? (
                        <div className="flex flex-wrap gap-x-2.5 gap-y-1 text-xs text-ink-light">
                          {criteria.map((c) => (
                            <span key={c.key}>
                              {c.label}: <span className="font-semibold text-ink">{m[c.key] ?? "—"}</span>
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-muted">{m ? "Not scored yet" : "Not raised yet"}</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      {m?.ambassador_score != null ? (
                        <span className="font-display font-bold text-marigold">{m.ambassador_score}/10</span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-ink-light">{m?.members_present ?? "—"}</td>
                    <td className="px-3 py-2.5 max-w-xs text-ink-light">{m?.minutes_notes || "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
