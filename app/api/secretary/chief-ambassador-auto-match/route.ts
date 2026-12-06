import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

type Team = { id: string; project_code: string | null; team_name: string };
type ChiefAmbassador = { id: string; full_name: string; current_projects: number };

const CAP = 30;

// Chief Ambassador oversees every funded team regardless of its
// mentor/ambassador status — no sector or preference logic, just an even
// round-robin spread across however many active Chief Ambassadors exist
// this cycle (10-11, per the Secretary, but not hardcoded — it reads
// staff_profiles directly).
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

    const [{ data: fundedRaw }, { data: assignmentsRaw }, { data: chiefAmbassadorsRaw }] = await Promise.all([
      admin
        .from("phase2_applications")
        .select("team_id, funding_status, teams(id, project_code, team_name)")
        .in("funding_status", ["approved", "partial"]),
      admin.from("project_assignments").select("team_id, staff_id, assignment_role"),
      admin.from("staff_profiles").select("id, full_name").eq("role", "chief_ambassador").eq("is_active", true),
    ]);

    const assignedTeamIds = new Set(
      (assignmentsRaw ?? []).filter((a) => a.assignment_role === "chief_ambassador").map((a) => a.team_id)
    );
    const currentCount = new Map<string, number>();
    for (const a of assignmentsRaw ?? []) {
      if (a.assignment_role !== "chief_ambassador") continue;
      currentCount.set(a.staff_id, (currentCount.get(a.staff_id) ?? 0) + 1);
    }

    const candidateTeams: Team[] = (fundedRaw ?? [])
      .map((f) => f.teams as unknown as Team | null)
      .filter((t): t is Team => !!t)
      .filter((t) => !assignedTeamIds.has(t.id));

    if (candidateTeams.length === 0) {
      return NextResponse.json({ matched: [], unmatched: [], message: "Every funded team already has a chief ambassador." });
    }

    const chiefAmbassadors: ChiefAmbassador[] = (chiefAmbassadorsRaw ?? []).map((c) => ({
      id: c.id,
      full_name: c.full_name,
      current_projects: currentCount.get(c.id) ?? 0,
    }));

    if (chiefAmbassadors.length === 0) {
      return NextResponse.json({
        matched: [],
        unmatched: candidateTeams.map((t) => ({ project_code: t.project_code, team_name: t.team_name })),
        message: "No active chief ambassadors to match against.",
      });
    }

    const matches: { team: Team; chiefAmbassador: ChiefAmbassador }[] = [];
    const remaining = new Map(chiefAmbassadors.map((c) => [c.id, CAP - c.current_projects]));

    for (const team of candidateTeams) {
      const pick = chiefAmbassadors
        .filter((c) => (remaining.get(c.id) ?? 0) > 0)
        .sort((a, b) => (remaining.get(b.id) ?? 0) - (remaining.get(a.id) ?? 0))[0];
      if (!pick) break;
      matches.push({ team, chiefAmbassador: pick });
      remaining.set(pick.id, (remaining.get(pick.id) ?? 0) - 1);
    }

    if (matches.length > 0) {
      const { error: insertErr } = await admin.from("project_assignments").insert(
        matches.map((m) => ({ team_id: m.team.id, staff_id: m.chiefAmbassador.id, assignment_role: "chief_ambassador" }))
      );
      if (insertErr) {
        console.error("Chief ambassador auto-match: insert failed:", insertErr);
        return NextResponse.json({ error: `Matching computed but saving failed: ${insertErr.message}` }, { status: 500 });
      }
    }

    const matchedTeamIds = new Set(matches.map((m) => m.team.id));
    const unmatchedTeams = candidateTeams.filter((t) => !matchedTeamIds.has(t.id));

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
