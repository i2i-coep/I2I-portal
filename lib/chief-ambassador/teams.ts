import type { SupabaseClient } from "@supabase/supabase-js";

// Same safety pattern as lib/ambassador/teams.ts, for the same reason: a
// bare `select * from teams` is NOT safely scoped by RLS for this role —
// teams_scoped_staff grants chief_ambassador/head visibility into every
// team with no access_scopes restriction, which exists for Phase 2
// delegation purposes and has nothing to do with this role's actual Phase 3
// loop assignments. project_assignments (assignment_role = 'chief_ambassador')
// must be queried first to get the real, scoped set.
export type ChiefAmbassadorTeam = {
  id: string;
  project_code: string | null;
  team_name: string;
  college_name: string;
  city: string;
  state: string;
  status: string;
  leader_name: string;
  leader_phone: string;
  leader_email: string;
  sector_id: string;
  project_name: string;
  problem_statement: string;
  proposed_solution: string;
  team_size: number;
  amount_approved: number | null;
  mentor: { full_name: string; email: string; phone: string; company_email: string | null } | null;
  ambassador: { full_name: string; email: string; phone: string; company_email: string | null } | null;
};

const TEAM_COLUMNS =
  "id, project_code, team_name, college_name, city, state, status, leader_name, leader_phone, leader_email, sector_id, project_name, problem_statement, proposed_solution, team_size";

export async function getChiefAmbassadorTeams(supabase: SupabaseClient): Promise<ChiefAmbassadorTeam[]> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data: assignments } = await supabase
    .from("project_assignments")
    .select("team_id")
    .eq("staff_id", user.id)
    .eq("assignment_role", "chief_ambassador");
  const assignedTeamIds = (assignments ?? []).map((a) => a.team_id);
  if (assignedTeamIds.length === 0) return [];

  const { data: teams } = await supabase
    .from("teams")
    .select(TEAM_COLUMNS)
    .in("id", assignedTeamIds)
    .order("created_at", { ascending: false });

  const teamIds = (teams ?? []).map((t) => t.id);
  const [{ data: phase2 }, { data: loopAssignments }] = teamIds.length
    ? await Promise.all([
        supabase.from("phase2_applications").select("team_id, amount_approved").in("team_id", teamIds),
        supabase
          .from("project_assignments")
          .select("team_id, assignment_role, staff_profiles(full_name, email, phone, company_email)")
          .in("team_id", teamIds)
          .in("assignment_role", ["mentor", "ambassador"]),
      ])
    : [{ data: [] }, { data: [] }];

  return (teams ?? []).map((t) => {
    const toContact = (role: string) => {
      const row = (loopAssignments ?? []).find((a) => a.team_id === t.id && a.assignment_role === role);
      const staff = row?.staff_profiles as unknown as
        | { full_name: string; email: string; phone: string; company_email: string | null }
        | null;
      return staff
        ? { full_name: staff.full_name, email: staff.email, phone: staff.phone, company_email: staff.company_email }
        : null;
    };
    return {
      ...t,
      amount_approved: (phase2 ?? []).find((p) => p.team_id === t.id)?.amount_approved ?? null,
      mentor: toContact("mentor"),
      ambassador: toContact("ambassador"),
    };
  });
}
