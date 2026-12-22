import { createClient } from "@/lib/supabase/server";
import { getMyTeam } from "@/lib/participant/team";
import { WeeklyTargets } from "@/components/weekly-targets";
import { fundingStatusLabel, fundingIsDecided } from "@/lib/participant/funding-status";

export default async function ParticipantPhase3Dashboard() {
  const supabase = await createClient();
  const team = await getMyTeam(supabase);
  if (!team) return null;

  const [{ data: assignRaw }, { data: p2 }, { data: teamRow }, { data: mentorshipPhase }] = await Promise.all([
    supabase
      .from("project_assignments")
      .select("assignment_role, staff_profiles(full_name)")
      .eq("team_id", team.id),
    supabase.from("phase2_applications").select("funding_status").eq("team_id", team.id).maybeSingle(),
    supabase.from("teams").select("timeline_locked").eq("id", team.id).single(),
    // Anchors the Week 1-8 date ranges — set by the Secretary from
    // Secretary → Phase Engine → "Phase 3.1 – Mentorship" → Scheduled open.
    // Same source components/ambassador/meets-by-week.tsx and
    // components/mentor/meets-by-week.tsx already use.
    supabase.from("phase_settings").select("opens_at").eq("phase_number", 3).maybeSingle(),
  ]);

  const toStaffName = (role: string) => {
    const row = (assignRaw ?? []).find((a) => a.assignment_role === role);
    return (row?.staff_profiles as unknown as { full_name: string } | null)?.full_name ?? "Not yet assigned";
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <h1 className="font-display text-2xl font-bold text-ink">Mentorship Dashboard</h1>

      {team.status === "shortlisted_phase3" && (
        <div className="rounded-2xl border border-marigold/30 bg-marigold/10 p-6">
          <p className="text-xs font-semibold uppercase tracking-widest text-marigold">🎉 Congratulations</p>
          <h2 className="mt-1 font-display text-lg font-semibold text-ink">
            Your project has moved into Phase 3.1 — Mentorship!
          </h2>
          <p className="mt-1.5 max-w-2xl text-sm text-ink-light">
            {fundingIsDecided(p2?.funding_status)
              ? "Your funding has been approved and your mentor, ambassador and chief ambassador are assigned below."
              : "Your mentor, ambassador and chief ambassador are assigned below."}{" "}
            Download the timeline template, fill in your weekly plan, and upload it to get started.
          </p>
        </div>
      )}

      <div className="grid gap-4 rounded-2xl border border-line bg-surface p-6 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="text-xs uppercase text-muted">Funding Status</p>
          <p className="mt-1 font-display text-lg font-bold text-marigold">
            {fundingStatusLabel(p2?.funding_status)}
          </p>
          {fundingIsDecided(p2?.funding_status) && (
            <p className="mt-0.5 text-[11px] text-muted">Amount visible end of January</p>
          )}
        </div>
        <div>
          <p className="text-xs uppercase text-muted">Assigned Mentor</p>
          <p className="mt-1 text-sm font-medium text-ink">{toStaffName("mentor")}</p>
        </div>
        <div>
          <p className="text-xs uppercase text-muted">Assigned Ambassador</p>
          <p className="mt-1 text-sm font-medium text-ink">{toStaffName("ambassador")}</p>
        </div>
        <div>
          <p className="text-xs uppercase text-muted">Assigned Chief Ambassador</p>
          <p className="mt-1 text-sm font-medium text-ink">{toStaffName("chief_ambassador")}</p>
        </div>
      </div>

      <WeeklyTargets
        teamId={team.id}
        readOnly={false}
        locked={teamRow?.timeline_locked ?? false}
        mentorshipStartsAt={mentorshipPhase?.opens_at ?? null}
      />
    </div>
  );
}
