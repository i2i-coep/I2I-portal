import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

type Team = { id: string; project_code: string | null; team_name: string };
type Ambassador = { id: string; full_name: string; current_projects: number };

const CAP = 2;

// Unlike the mentor mapping (which needs a human's domain-fit judgment, so
// it's spreadsheet-driven only), there's no such per-team preference signal
// for ambassadors — every funded team needs exactly one, regardless of
// whether it also wants a mentor, so a simple round-robin fill (least-loaded
// ambassador first) is enough. Manual per-team assignment/reassignment from
// the panels above still covers any specific pairing the Secretary wants to
// make by hand.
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

    const [{ data: fundedRaw }, { data: assignmentsRaw }, { data: ambassadorsRaw }] = await Promise.all([
      admin
        .from("phase2_applications")
        .select("team_id, funding_status, teams(id, project_code, team_name)")
        .in("funding_status", ["approved", "partial"]),
      admin.from("project_assignments").select("team_id, staff_id, assignment_role"),
      admin.from("staff_profiles").select("id, full_name").eq("role", "ambassador").eq("is_active", true),
    ]);

    const ambassadoredTeamIds = new Set(
      (assignmentsRaw ?? []).filter((a) => a.assignment_role === "ambassador").map((a) => a.team_id)
    );
    const currentCount = new Map<string, number>();
    for (const a of assignmentsRaw ?? []) {
      if (a.assignment_role !== "ambassador") continue;
      currentCount.set(a.staff_id, (currentCount.get(a.staff_id) ?? 0) + 1);
    }

    const candidateTeams: Team[] = (fundedRaw ?? [])
      .map((f) => f.teams as unknown as Team | null)
      .filter((t): t is Team => !!t)
      .filter((t) => !ambassadoredTeamIds.has(t.id));

    if (candidateTeams.length === 0) {
      return NextResponse.json({ matched: [], unmatched: [], message: "Every funded team already has an ambassador." });
    }

    const ambassadors: Ambassador[] = (ambassadorsRaw ?? []).map((a) => ({
      id: a.id,
      full_name: a.full_name,
      current_projects: currentCount.get(a.id) ?? 0,
    }));

    if (ambassadors.length === 0) {
      return NextResponse.json({
        matched: [],
        unmatched: candidateTeams.map((t) => ({ project_code: t.project_code, team_name: t.team_name })),
        message: "No active ambassadors to match against.",
      });
    }

    const matches: { team: Team; ambassador: Ambassador }[] = [];
    const remaining = new Map(ambassadors.map((a) => [a.id, CAP - a.current_projects]));

    for (const team of candidateTeams) {
      // Least-loaded ambassador with capacity left, re-picked each time so
      // load stays balanced rather than filling one ambassador to the cap
      // before moving to the next.
      const pick = ambassadors
        .filter((a) => (remaining.get(a.id) ?? 0) > 0)
        .sort((a, b) => (remaining.get(b.id) ?? 0) - (remaining.get(a.id) ?? 0))[0];
      if (!pick) break;
      matches.push({ team, ambassador: pick });
      remaining.set(pick.id, (remaining.get(pick.id) ?? 0) - 1);
    }

    if (matches.length > 0) {
      const { error: insertErr } = await admin.from("project_assignments").insert(
        matches.map((m) => ({ team_id: m.team.id, staff_id: m.ambassador.id, assignment_role: "ambassador" }))
      );
      if (insertErr) {
        console.error("Ambassador auto-match: insert failed:", insertErr);
        return NextResponse.json({ error: `Matching computed but saving failed: ${insertErr.message}` }, { status: 500 });
      }
    }

    const matchedTeamIds = new Set(matches.map((m) => m.team.id));
    const unmatchedTeams = candidateTeams.filter((t) => !matchedTeamIds.has(t.id));

    await admin.from("audit_logs").insert({
      actor_id: user.id,
      actor_name: "Secretary",
      action: "ambassador_auto_match",
      target_type: "project_assignments",
      details: { matched: matches.length, unmatched: unmatchedTeams.length },
    });

    return NextResponse.json({
      matched: matches.map((m) => ({
        project_code: m.team.project_code,
        team_name: m.team.team_name,
        ambassador_name: m.ambassador.full_name,
      })),
      unmatched: unmatchedTeams.map((t) => ({ project_code: t.project_code, team_name: t.team_name })),
      message:
        matches.length === 0
          ? "No matches could be made — every active ambassador is already at capacity."
          : `Matched ${matches.length} project${matches.length === 1 ? "" : "s"} to an ambassador.${
              unmatchedTeams.length > 0 ? ` ${unmatchedTeams.length} still need a manual assignment above.` : ""
            }`,
    });
  } catch (err) {
    console.error("Ambassador auto-match failed:", err);
    return NextResponse.json({ error: "Auto-match failed unexpectedly. Try again." }, { status: 500 });
  }
}
