import { createClient } from "@/lib/supabase/server";
import { getAmbassadorTeams } from "@/lib/ambassador/teams";
import { AmbassadorMyTeamsList, type TeamWithMentor } from "@/components/ambassador/my-teams-list";

export default async function AmbassadorMyTeamsPage() {
  const supabase = await createClient();
  const teams = await getAmbassadorTeams(supabase);
  const teamIds = teams.map((t) => t.id);

  const [{ data: sectors }, { data: mentorAssignments }, { data: chiefAmbassadorAssignments }] = await Promise.all([
    supabase.from("sectors").select("id, display_name"),
    teamIds.length
      ? supabase.from("project_assignments").select("team_id, staff_id").in("team_id", teamIds).eq("assignment_role", "mentor")
      : Promise.resolve({ data: [] as { team_id: string; staff_id: string }[] }),
    teamIds.length
      ? supabase.from("project_assignments").select("team_id, staff_id").in("team_id", teamIds).eq("assignment_role", "chief_ambassador")
      : Promise.resolve({ data: [] as { team_id: string; staff_id: string }[] }),
  ]);

  const staffIds = [...(mentorAssignments ?? []), ...(chiefAmbassadorAssignments ?? [])].map((a) => a.staff_id);
  const { data: staff } = staffIds.length
    ? await supabase.from("staff_profiles").select("id, full_name, email, phone, company_email").in("id", staffIds)
    : { data: [] };

  const teamsWithMentor: TeamWithMentor[] = teams.map((t) => {
    const mentorAssignment = (mentorAssignments ?? []).find((a) => a.team_id === t.id);
    const mentor = mentorAssignment ? (staff ?? []).find((m) => m.id === mentorAssignment.staff_id) : undefined;
    const caAssignment = (chiefAmbassadorAssignments ?? []).find((a) => a.team_id === t.id);
    const chiefAmbassador = caAssignment ? (staff ?? []).find((m) => m.id === caAssignment.staff_id) : undefined;
    const sectorName = (sectors ?? []).find((s) => s.id === t.sector_id)?.display_name ?? "—";
    return { ...t, sector_name: sectorName, mentor: mentor ?? null, chiefAmbassador: chiefAmbassador ?? null };
  });

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="font-display text-2xl font-bold text-ink">My Teams</h1>
      <p className="mt-1 text-sm text-muted">
        Teams allotted to you for mentorship coordination. Click a team to see its full details.
      </p>

      <AmbassadorMyTeamsList teams={teamsWithMentor} />
    </div>
  );
}
