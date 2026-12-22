import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

type Team = { id: string; project_code: string | null; team_name: string };
type Ambassador = { id: string; full_name: string; current_projects: number; cap: number };

const DEFAULT_CAP = 2;

// Unlike the mentor mapping (which needs a human's domain-fit judgment, so
// it's spreadsheet-driven only), there's no such per-team preference signal
// for ambassadors — every team in Phase 3.0+ needs exactly one, regardless
// of whether it also wants a mentor or has a funding decision yet, so a
// simple round-robin fill (least-loaded ambassador first) is enough. Manual
// per-team assignment/reassignment from the panels above still covers any
// specific pairing the Secretary wants to make by hand.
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

    const [{ data: eligibleTeamsRaw }, { data: assignmentsRaw }, { data: ambassadorsRaw }] = await Promise.all([
      admin
        .from("teams")
        .select("id, project_code, team_name")
        .in("status", ["shortlisted_phase2", "shortlisted_phase3", "funded", "completed"]),
      admin.from("project_assignments").select("team_id, staff_id, assignment_role"),
      admin.from("staff_profiles").select("id, full_name, project_cap").eq("role", "ambassador").eq("is_active", true),
    ]);

    const ambassadoredTeamIds = new Set(
      (assignmentsRaw ?? []).filter((a) => a.assignment_role === "ambassador").map((a) => a.team_id)
    );
    const currentCount = new Map<string, number>();
    for (const a of assignmentsRaw ?? []) {
      if (a.assignment_role !== "ambassador") continue;
      currentCount.set(a.staff_id, (currentCount.get(a.staff_id) ?? 0) + 1);
    }

    const candidateTeams: Team[] = (eligibleTeamsRaw ?? []).filter((t) => !ambassadoredTeamIds.has(t.id));

    if (candidateTeams.length === 0) {
      return NextResponse.json({ matched: [], unmatched: [], message: "Every eligible team already has an ambassador." });
    }

    const ambassadors: Ambassador[] = (ambassadorsRaw ?? []).map((a) => ({
      id: a.id,
      full_name: a.full_name,
      current_projects: currentCount.get(a.id) ?? 0,
      cap: (a as unknown as { project_cap: number | null }).project_cap ?? DEFAULT_CAP,
    }));

    if (ambassadors.length === 0) {
      return NextResponse.json({
        matched: [],
        unmatched: candidateTeams.map((t) => ({ project_code: t.project_code, team_name: t.team_name })),
        message: "No active ambassadors to match against.",
      });
    }

    // Inserted one row at a time (not one bulk insert) -- a single bad match
    // (eg our in-memory capacity tracking disagreeing with the database's,
    // such as a lower per-staff project_cap override) would otherwise roll
    // back every other valid match in the same transaction. On a rejection
    // we zero that ambassador's remaining capacity for this run and retry
    // the same team against the next-best candidate instead of aborting.
    const matches: { team: Team; ambassador: Ambassador }[] = [];
    const unmatchedTeams: Team[] = [];
    const remaining = new Map(ambassadors.map((a) => [a.id, a.cap - a.current_projects]));

    for (const team of candidateTeams) {
      let assignedTo: Ambassador | null = null;
      for (;;) {
        // Least-loaded ambassador with capacity left, re-picked each time so
        // load stays balanced rather than filling one ambassador to the cap
        // before moving to the next.
        const pick = ambassadors
          .filter((a) => (remaining.get(a.id) ?? 0) > 0)
          .sort((a, b) => (remaining.get(b.id) ?? 0) - (remaining.get(a.id) ?? 0))[0];
        if (!pick) break;

        const { error: insertErr } = await admin
          .from("project_assignments")
          .insert({ team_id: team.id, staff_id: pick.id, assignment_role: "ambassador" });

        if (insertErr) {
          console.error(`Ambassador auto-match: ${pick.full_name} rejected for ${team.project_code}:`, insertErr.message);
          remaining.set(pick.id, 0);
          continue;
        }

        remaining.set(pick.id, (remaining.get(pick.id) ?? 0) - 1);
        assignedTo = pick;
        break;
      }
      if (assignedTo) matches.push({ team, ambassador: assignedTo });
      else unmatchedTeams.push(team);
    }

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
