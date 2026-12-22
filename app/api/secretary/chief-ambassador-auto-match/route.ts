import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

type Team = { id: string; project_code: string | null; team_name: string };
type ChiefAmbassador = { id: string; full_name: string; current_projects: number; cap: number };

const DEFAULT_CAP = 30;

// Chief Ambassador oversees every team in Phase 3.0+ regardless of its
// mentor/ambassador status or funding decision — no sector or preference
// logic, just an even round-robin spread across however many active Chief
// Ambassadors exist this cycle (10-11, per the Secretary, but not
// hardcoded — it reads staff_profiles directly).
export async function POST() {
  try {
    const authed = await createClient();
    const {
      data: { user },
    } = await authed.auth.getUser();
    if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    const { data: staff } = await authed.from("staff_profiles").select("role").eq("id", user.id).maybeSingle();
    if (!staff || staff.role !== "secretary") {
      return NextResponse.json({ error: "Only the Secretary can run auto-match" }, { status: 403 });
    }

    const admin = createAdminClient();

    const [{ data: eligibleTeamsRaw }, { data: assignmentsRaw }, { data: chiefAmbassadorsRaw }] = await Promise.all([
      admin
        .from("teams")
        .select("id, project_code, team_name")
        .in("status", ["shortlisted_phase2", "shortlisted_phase3", "funded", "completed"]),
      admin.from("project_assignments").select("team_id, staff_id, assignment_role"),
      admin.from("staff_profiles").select("id, full_name, project_cap").eq("role", "chief_ambassador").eq("is_active", true),
    ]);

    const assignedTeamIds = new Set(
      (assignmentsRaw ?? []).filter((a) => a.assignment_role === "chief_ambassador").map((a) => a.team_id)
    );
    const currentCount = new Map<string, number>();
    for (const a of assignmentsRaw ?? []) {
      if (a.assignment_role !== "chief_ambassador") continue;
      currentCount.set(a.staff_id, (currentCount.get(a.staff_id) ?? 0) + 1);
    }

    const candidateTeams: Team[] = (eligibleTeamsRaw ?? []).filter((t) => !assignedTeamIds.has(t.id));

    if (candidateTeams.length === 0) {
      return NextResponse.json({ matched: [], unmatched: [], message: "Every eligible team already has a chief ambassador." });
    }

    const chiefAmbassadors: ChiefAmbassador[] = (chiefAmbassadorsRaw ?? []).map((c) => ({
      id: c.id,
      full_name: c.full_name,
      current_projects: currentCount.get(c.id) ?? 0,
      cap: (c as unknown as { project_cap: number | null }).project_cap ?? DEFAULT_CAP,
    }));

    if (chiefAmbassadors.length === 0) {
      return NextResponse.json({
        matched: [],
        unmatched: candidateTeams.map((t) => ({ project_code: t.project_code, team_name: t.team_name })),
        message: "No active chief ambassadors to match against.",
      });
    }

    // Inserted one row at a time (not one bulk insert) -- a single bad match
    // (eg our in-memory capacity tracking disagreeing with the database's,
    // such as a lower per-staff project_cap override) would otherwise roll
    // back every other valid match in the same transaction. On a rejection
    // we zero that chief ambassador's remaining capacity for this run and
    // retry the same team against the next-best candidate instead of
    // aborting.
    const matches: { team: Team; chiefAmbassador: ChiefAmbassador }[] = [];
    const unmatchedTeams: Team[] = [];
    const remaining = new Map(chiefAmbassadors.map((c) => [c.id, c.cap - c.current_projects]));

    for (const team of candidateTeams) {
      let assignedTo: ChiefAmbassador | null = null;
      for (;;) {
        const pick = chiefAmbassadors
          .filter((c) => (remaining.get(c.id) ?? 0) > 0)
          .sort((a, b) => (remaining.get(b.id) ?? 0) - (remaining.get(a.id) ?? 0))[0];
        if (!pick) break;

        const { error: insertErr } = await admin
          .from("project_assignments")
          .insert({ team_id: team.id, staff_id: pick.id, assignment_role: "chief_ambassador" });

        if (insertErr) {
          console.error(`Chief ambassador auto-match: ${pick.full_name} rejected for ${team.project_code}:`, insertErr.message);
          remaining.set(pick.id, 0);
          continue;
        }

        remaining.set(pick.id, (remaining.get(pick.id) ?? 0) - 1);
        assignedTo = pick;
        break;
      }
      if (assignedTo) matches.push({ team, chiefAmbassador: assignedTo });
      else unmatchedTeams.push(team);
    }

    await admin.from("audit_logs").insert({
      actor_id: user.id,
      actor_name: "Secretary",
      action: "chief_ambassador_auto_match",
      target_type: "project_assignments",
      details: { matched: matches.length, unmatched: unmatchedTeams.length },
    });

    return NextResponse.json({
      matched: matches.map((m) => ({
        project_code: m.team.project_code,
        team_name: m.team.team_name,
        chief_ambassador_name: m.chiefAmbassador.full_name,
      })),
      unmatched: unmatchedTeams.map((t) => ({ project_code: t.project_code, team_name: t.team_name })),
      message:
        matches.length === 0
          ? "No matches could be made — every active chief ambassador is already at capacity."
          : `Matched ${matches.length} project${matches.length === 1 ? "" : "s"} to a chief ambassador.${
              unmatchedTeams.length > 0 ? ` ${unmatchedTeams.length} still need a manual assignment above.` : ""
            }`,
    });
  } catch (err) {
    console.error("Chief ambassador auto-match failed:", err);
    return NextResponse.json({ error: "Auto-match failed unexpectedly. Try again." }, { status: 500 });
  }
}
