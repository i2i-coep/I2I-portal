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

    const [{ data: fundedRaw }, { data: mentors }, { data: ambassadors }] = await Promise.all([
      admin
        .from("phase2_applications")
        .select("team_id, funding_status, teams(id, project_code, project_name, college_name, sector_id)")
        .in("funding_status", ["approved", "partial"]),
      admin.from("staff_profiles").select("full_name, email").eq("role", "mentor").eq("is_active", true).order("full_name"),
      admin.from("staff_profiles").select("full_name, email").eq("role", "ambassador").eq("is_active", true).order("full_name"),
    ]);

    const { data: sectors } = await admin.from("sectors").select("id, display_name");
    const sectorById = new Map((sectors ?? []).map((s) => [s.id, s.display_name]));

    const funded = (fundedRaw ?? [])
      .map((f) => f.teams as unknown as { id: string; project_code: string | null; project_name: string; college_name: string; sector_id: string } | null)
      .filter((t): t is { id: string; project_code: string | null; project_name: string; college_name: string; sector_id: string } => !!t);

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "I2I Portal";
    workbook.created = new Date();

    const sheet = workbook.addWorksheet("Loop Mapping");
    sheet.columns = [
      { header: "Project Code", key: "project_code", width: 16 },
      { header: "Project Name", key: "project_name", width: 32 },
      { header: "Sector", key: "sector", width: 20 },
      { header: "College", key: "college", width: 28 },
      { header: "Mentor First Name", key: "mentor_first", width: 18 },
      { header: "Mentor Last Name", key: "mentor_last", width: 18 },
      { header: "Mentor Email", key: "mentor_email", width: 28 },
      { header: "Ambassador First Name", key: "amb_first", width: 18 },
      { header: "Ambassador Last Name", key: "amb_last", width: 18 },
      { header: "Ambassador Email", key: "amb_email", width: 28 },
    ];
    sheet.getRow(1).eachCell((cell) => {
      cell.fill = HEADER_FILL;
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    });
    sheet.views = [{ state: "frozen", ySplit: 1 }];

    for (const t of funded) {
      sheet.addRow({
        project_code: t.project_code ?? "Pending",
        project_name: t.project_name,
        sector: sectorById.get(t.sector_id) ?? "—",
        college: t.college_name,
        mentor_first: "",
        mentor_last: "",
        mentor_email: "",
        amb_first: "",
        amb_last: "",
        amb_email: "",
      });
    }

    const mentorRefSheet = workbook.addWorksheet("Existing Mentors");
    mentorRefSheet.columns = [
      { header: "Mentor Name", key: "name", width: 24 },
      { header: "Email", key: "email", width: 28 },
    ];
    mentorRefSheet.getRow(1).eachCell((cell) => {
      cell.fill = HEADER_FILL;
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    });
    for (const m of mentors ?? []) mentorRefSheet.addRow({ name: m.full_name, email: m.email });

    const ambRefSheet = workbook.addWorksheet("Existing Ambassadors");
    ambRefSheet.columns = [
      { header: "Ambassador Name", key: "name", width: 24 },
      { header: "Email", key: "email", width: 28 },
    ];
    ambRefSheet.getRow(1).eachCell((cell) => {
      cell.fill = HEADER_FILL;
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    });
    for (const a of ambassadors ?? []) ambRefSheet.addRow({ name: a.full_name, email: a.email });

    const buffer = await workbook.xlsx.writeBuffer();
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="i2i-loop-mapping-template-${new Date().toISOString().slice(0, 10)}.xlsx"`,
      },
    });
  } catch (err) {
    console.error("Loop mapping export failed:", err);
    return NextResponse.json({ error: "Export failed unexpectedly. Try again." }, { status: 500 });
  }
}
