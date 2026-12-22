import { createClient } from "@/lib/supabase/server";
import { AssignmentPanel } from "@/components/secretary/assignment-panel";
import { ReassignmentPanel } from "@/components/secretary/reassignment-panel";
import { MentorMappingImportPanel } from "@/components/secretary/mentor-mapping-import-panel";
import { LoopMappingImportPanel } from "@/components/secretary/loop-mapping-import-panel";
import { AmbassadorCapImportPanel } from "@/components/secretary/ambassador-cap-import-panel";
import { SendMentorCredentialsPanel } from "@/components/secretary/send-mentor-credentials-panel";
import { AutoMatchPanel } from "@/components/secretary/auto-match-panel";
import { TimelineLockPanel } from "@/components/secretary/timeline-lock-panel";
import { TeamScoringRecords } from "@/components/mentorship/team-scoring-records";

export default async function Phase3Page() {
  const supabase = await createClient();

  // Teams shortlisted into Phase 3.0+ that don't yet have BOTH a mentor and
  // an ambassador assigned. Deliberately NOT gated on Phase 2
  // funding_status (approved/partial) — the Secretary can assign mentor/
  // ambassador/chief ambassador ahead of the funding decision, same as
  // participants can now see Phase 3.1 before funding is decided.
  const { data: eligibleTeams } = await supabase
    .from("teams")
    .select("id, project_code, team_name")
    .in("status", ["shortlisted_phase2", "shortlisted_phase3", "funded", "completed"]);

  const { data: assignments } = await supabase
    .from("project_assignments")
    .select("team_id, assignment_role, staff_id, staff_profiles(full_name)");

  // AssignmentPanel only ever shows teams with ZERO assignments of any
  // kind — the moment a team has even one role filled in, it moves to
  // ReassignmentPanel below, which can also fill in a still-missing role
  // (not just reassign/remove an existing one), so there's no gap between
  // the two panels.
  const assignedTeamIds = new Set((assignments ?? []).map((a) => a.team_id));

  const unassignedTeams = (eligibleTeams ?? []).filter((t) => !assignedTeamIds.has(t.id));

  // Every team that has at least one role (mentor/ambassador/chief
  // ambassador) already assigned, so the Secretary can fill in a gap,
  // reassign, or remove it.
  const { data: assignedTeamRows } = await supabase
    .from("teams")
    .select("id, project_code, team_name")
    .in("id", [...assignedTeamIds]);

  const assignedTeamsForReassignment = (assignedTeamRows ?? []).map((t) => {
    const rowsForTeam = (assignments ?? []).filter((a) => a.team_id === t.id);
    const toStaff = (role: string) => {
      const row = rowsForTeam.find((a) => a.assignment_role === role);
      if (!row) return null;
      const staff = row.staff_profiles as unknown as { full_name: string } | null;
      return { staff_id: row.staff_id, full_name: staff?.full_name ?? "—" };
    };
    return {
      ...t,
      mentor: toStaff("mentor"),
      ambassador: toStaff("ambassador"),
      chief_ambassador: toStaff("chief_ambassador"),
    };
  });

  const { data: phase3Teams } = await supabase
    .from("teams")
    .select("id, project_code, team_name, status, timeline_locked")
    .in("status", ["shortlisted_phase3", "funded", "completed"])
    .order("project_code", { ascending: true });

  const phase3TeamIds = (phase3Teams ?? []).map((t) => t.id);
  const { data: meetingsRaw } = phase3TeamIds.length
    ? await supabase
        .from("meetings")
        .select(
          "id, team_id, meeting_type, meeting_date, mentor_score, mentor_comment, score_criterion_1, score_criterion_2, score_criterion_3, score_criterion_4, score_criterion_5, ambassador_score, members_present, minutes_notes, ambassador_score_criterion_1, ambassador_score_criterion_2, ambassador_score_criterion_3, ambassador_score_criterion_4, ambassador_score_criterion_5"
        )
        .in("team_id", phase3TeamIds)
    : { data: [] };
  const meetings = meetingsRaw ?? [];

  const assignmentByTeam = new Map(assignedTeamsForReassignment.map((t) => [t.id, t]));

  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-widest text-marigold">Phase 3.1</p>
      <h1 className="mt-1 font-display text-2xl font-bold text-ink">
        Mentorship &amp; Milestones
      </h1>
      <p className="mt-1 text-sm text-muted">
        Review internal feedback logs registered by Mentors &amp; Ambassadors.
      </p>

      <div className="mt-6">
        <SendMentorCredentialsPanel />
      </div>

      <div className="mt-6">
        <AmbassadorCapImportPanel />
      </div>

      <div className="mt-6">
        <LoopMappingImportPanel />
      </div>

      <div className="mt-6">
        <MentorMappingImportPanel />
      </div>

      <div className="mt-6 grid gap-6 sm:grid-cols-2">
        <AutoMatchPanel
          endpoint="/api/secretary/ambassador-auto-match"
          title="Ambassador Auto-Match"
          description="Evenly spreads every funded team without an ambassador yet across active ambassadors (max 2 each). Use the manual panels below for any specific pairing instead."
          buttonLabel="Run Ambassador Auto-Match"
          matchedExtraLabel="ambassador_name"
        />
        <AutoMatchPanel
          endpoint="/api/secretary/chief-ambassador-auto-match"
          title="Chief Ambassador Auto-Match"
          description="Evenly spreads every funded team without a chief ambassador yet across active chief ambassadors. Use the manual panels below for any specific pairing instead."
          buttonLabel="Run Chief Ambassador Auto-Match"
          matchedExtraLabel="chief_ambassador_name"
        />
      </div>

      <div className="mt-6">
        <AssignmentPanel unassignedTeams={unassignedTeams} />
      </div>

      <div className="mt-6">
        <ReassignmentPanel assignedTeams={assignedTeamsForReassignment} />
      </div>

      <div className="mt-6">
        <TimelineLockPanel teams={phase3Teams ?? []} />
      </div>

      <div className="mt-6">
        <h2 className="font-display text-lg font-bold text-ink">Full Meeting &amp; Scoring Records</h2>
        <p className="mt-1 text-sm text-muted">
          Every team in Phase 3, every week, both the Mentor&apos;s and the Ambassador&apos;s scoring —
          everything either of them has logged.
        </p>

        {(phase3Teams ?? []).length === 0 ? (
          <p className="mt-4 rounded-xl border border-dashed border-line bg-surface px-5 py-8 text-center text-sm text-muted">
            No teams in Phase 3 yet.
          </p>
        ) : (
          <div className="mt-4 space-y-6">
            {(phase3Teams ?? []).map((team) => {
              const teamMeetings = meetings.filter((m) => m.team_id === team.id);
              const assignment = assignmentByTeam.get(team.id);
              return (
                <TeamScoringRecords
                  key={team.id}
                  team={team}
                  teamMeetings={teamMeetings}
                  mentorName={assignment?.mentor?.full_name ?? null}
                  ambassadorName={assignment?.ambassador?.full_name ?? null}
                  chiefAmbassadorName={assignment?.chief_ambassador?.full_name ?? null}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
