import { createClient } from "@/lib/supabase/server";
import { YourProjectsList } from "@/components/ambassador/your-projects-list";
import { getAmbassadorTeams } from "@/lib/ambassador/teams";
import { getChiefAmbassadorTeams } from "@/lib/chief-ambassador/teams";

// Used to show every team this person had been delegated to review back in
// the Phase 1 screening round (phase1_reviewer_assignments), kept around
// "for the whole competition" as a review record. Once Phase 3 loop
// assignments exist, that old Phase 1 list is no longer what this person
// needs to see here -- it's stale and unrelated to their current, real
// workload. This now shows their CURRENT Phase 3 project_assignments
// instead (same source as Oversight / My Teams), via the same
// getAmbassadorTeams/getChiefAmbassadorTeams helpers those pages use.
export default async function YourProjectsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: staff } = await supabase
    .from("staff_profiles")
    .select("role")
    .eq("id", user?.id ?? "")
    .maybeSingle();

  const teams =
    staff?.role === "chief_ambassador"
      ? await getChiefAmbassadorTeams(supabase)
      : staff?.role === "ambassador"
        ? await getAmbassadorTeams(supabase)
        : [];

  const teamIds = teams.map((t) => t.id);
  const [{ data: sectors }, { data: phase2Apps }] = teamIds.length
    ? await Promise.all([
        supabase.from("sectors").select("id, display_name, prefix"),
        supabase.from("phase2_applications").select("team_id, pitch_deck_url").in("team_id", teamIds),
      ])
    : [{ data: [] as { id: string; display_name: string; prefix: string }[] }, { data: [] as { team_id: string; pitch_deck_url: string | null }[] }];

  const projects = teams.map((t) => {
    const sector = (sectors ?? []).find((s) => s.id === t.sector_id);
    const app = (phase2Apps ?? []).find((a) => a.team_id === t.id);
    return {
      team_id: t.id,
      project_code: t.project_code,
      project_name: t.project_name,
      team_name: t.team_name,
      college_name: t.college_name,
      state: t.state,
      city: t.city,
      leader_name: t.leader_name,
      leader_phone: t.leader_phone,
      leader_email: t.leader_email,
      problem_statement: t.problem_statement,
      proposed_solution: t.proposed_solution,
      sector_display: sector?.display_name ?? "—",
      sector_prefix: sector?.prefix ?? "—",
      pitch_deck_url: app?.pitch_deck_url ?? null,
      score: null,
    };
  });

  return (
    <div className="mx-auto w-full max-w-5xl">
      <p className="text-xs font-semibold uppercase tracking-widest text-marigold">Your Projects</p>
      <h1 className="mt-1 font-display text-2xl font-bold text-ink">
        Every project currently allotted to you
      </h1>
      <p className="mt-1 text-sm text-muted">
        Your current Phase 3 projects. Older Phase 1/2 review-round delegations no longer show here.
      </p>
      <div className="mt-6">
        <YourProjectsList projects={projects} />
      </div>
    </div>
  );
}
