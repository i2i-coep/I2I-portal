import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const HEADER_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFC9741B" } };

export async function GET() {
  try {
    const authed = await createClient();
    const {
      data: { user },
    } = await authed.auth.getUser();
    if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    const { data: staff } = await authed.from("staff_profiles").select("role").eq("id", user.id).maybeSingle();
    if (!staff || staff.role !== "secretary") {
      return NextResponse.json({ error: "Only the Secretary can export this" }, { status: 403 });
    }

    const admin = createAdminClient();

    // Deliberately NOT gated on Phase 2 funding_status (approved/partial) —
    // the Secretary can map a mentor ahead of the funding decision, same as
    // the Assignment panel / auto-match endpoints.
    const [{ data: eligibleTeamsRaw }, { data: assignmentsRaw }, { data: mentors }, { data: prefsRaw }] = await Promise.all([
      admin
        .from("teams")
        .select("id, project_code, project_name, college_name, sector_id")
        .in("status", ["shortlisted_phase2", "shortlisted_phase3", "funded", "completed"]),
      admin.from("project_assignments").select("team_id, assignment_role"),
      admin.from("staff_profiles").select("id, full_name, email").eq("role", "mentor").eq("is_active", true),
      admin.from("mentor_sector_preferences").select("staff_id, priority, sectors(prefix)").order("priority", { ascending: true }),
    ]);

    const { data: sectors } = await admin.from("sectors").select("id, display_name");
    const sectorById = new Map((sectors ?? []).map((s) => [s.id, s.display_name]));

    const eligibleTeamIds = (eligibleTeamsRaw ?? []).map((t) => t.id);
    const { data: mentorRequestedRaw } = eligibleTeamIds.length
      ? await admin.from("phase2_applications").select("team_id, mentor_requested").in("team_id", eligibleTeamIds)
      : { data: [] };
    const mentorRequestedByTeam = new Map((mentorRequestedRaw ?? []).map((r) => [r.team_id, r.mentor_requested]));

    const mentoredTeamIds = new Set(
      (assignmentsRaw ?? []).filter((a) => a.assignment_role === "mentor").map((a) => a.team_id)
    );

    const needsMentor = (eligibleTeamsRaw ?? [])
      .filter((t) => mentorRequestedByTeam.get(t.id) === true)
      .filter((t) => !mentoredTeamIds.has(t.id));

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "I2I Portal";
    workbook.created = new Date();

    const sheet = workbook.addWorksheet("Teams Needing a Mentor");
    sheet.columns = [
      { header: "Project Code", key: "project_code", width: 16 },
      { header: "Mentor Email", key: "mentor_email", width: 28 },
      { header: "Project Name", key: "project_name", width: 32 },
      { header: "Sector", key: "sector", width: 22 },
      { header: "College", key: "college", width: 30 },
    ];
    sheet.getRow(1).eachCell((cell) => {
      cell.fill = HEADER_FILL;
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    });
    sheet.views = [{ state: "frozen", ySplit: 1 }];

    for (const t of needsMentor) {
      sheet.addRow({
        project_code: t.project_code ?? "Pending",
        mentor_email: "",
        project_name: t.project_name,
        sector: sectorById.get(t.sector_id) ?? "—",
        college: t.college_name,
      });
    }

    const refSheet = workbook.addWorksheet("Mentors Reference");
    refSheet.columns = [
      { header: "Mentor Name", key: "name", width: 24 },
      { header: "Email", key: "email", width: 28 },
      { header: "Sector Preferences (1st → 6th)", key: "prefs", width: 50 },
    ];
    refSheet.getRow(1).eachCell((cell) => {
      cell.fill = HEADER_FILL;
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    });

    const prefsByMentor = new Map<string, string[]>();
    for (const p of prefsRaw ?? []) {
      const prefix = (p.sectors as unknown as { prefix: string } | null)?.prefix;
      if (!prefix) continue;
      const list = prefsByMentor.get(p.staff_id) ?? [];
      list.push(prefix);
      prefsByMentor.set(p.staff_id, list);
    }
    for (const m of mentors ?? []) {
      refSheet.addRow({ name: m.full_name, email: m.email, prefs: (prefsByMentor.get(m.id) ?? []).join(" → ") || "—" });
    }

    const buffer = await workbook.xlsx.writeBuffer();
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="i2i-mentor-mapping-template-${new Date().toISOString().slice(0, 10)}.xlsx"`,
      },
    });
  } catch (err) {
    console.error("Mentor mapping export failed:", err);
    return NextResponse.json({ error: "Export failed unexpectedly. Try again." }, { status: 500 });
  }
}
