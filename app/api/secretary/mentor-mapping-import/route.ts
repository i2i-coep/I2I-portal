import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

function findColumn(headerRow: ExcelJS.Row, ...names: string[]): number | null {
  let found: number | null = null;
  headerRow.eachCell((cell, colNumber) => {
    const text = String(cell.value ?? "").trim().toLowerCase();
    if (names.some((n) => n.toLowerCase() === text)) found = colNumber;
  });
  return found;
}

function cellText(row: ExcelJS.Row, col: number | null): string {
  if (!col) return "";
  const v = row.getCell(col).value;
  if (v == null) return "";
  if (typeof v === "object" && !(v instanceof Date)) {
    const obj = v as unknown as Record<string, unknown>;
    if (typeof obj.text === "string") return obj.text.trim();
    if (Array.isArray(obj.richText)) return (obj.richText as { text: string }[]).map((r) => r.text).join("").trim();
    if (obj.result != null) return String(obj.result).trim();
    return "";
  }
  return String(v).trim();
}

export async function POST(request: Request) {
  try {
    const authed = await createClient();
    const {
      data: { user },
    } = await authed.auth.getUser();
    if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    const { data: staff } = await authed.from("staff_profiles").select("role").eq("id", user.id).maybeSingle();
    if (!staff || staff.role !== "secretary") {
      return NextResponse.json({ error: "Only the Secretary can import mentor mappings" }, { status: 403 });
    }

    const formData = await request.formData().catch(() => null);
    const file = formData?.get("file");
    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "No file received. Attach the completed mapping .xlsx file." }, { status: 400 });
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: "File is too large — is this the right spreadsheet?" }, { status: 400 });
    }

    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(await file.arrayBuffer());
    } catch (err) {
      console.error("Mentor mapping import: failed to parse workbook:", err);
      return NextResponse.json({ error: "Couldn't read this file as an Excel spreadsheet (.xlsx)." }, { status: 400 });
    }

    const sheet = workbook.worksheets.find((s) => {
      const headerRow = s.getRow(1);
      return findColumn(headerRow, "Project Code") && findColumn(headerRow, "Mentor Email");
    });
    if (!sheet) {
      return NextResponse.json(
        { error: 'No sheet with "Project Code" and "Mentor Email" columns was found. Upload the spreadsheet as downloaded from this portal.' },
        { status: 400 }
      );
    }

    const headerRow = sheet.getRow(1);
    const codeCol = findColumn(headerRow, "Project Code")!;
    const emailCol = findColumn(headerRow, "Mentor Email")!;

    const rows: { code: string; email: string }[] = [];
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const code = cellText(row, codeCol).toUpperCase();
      const email = cellText(row, emailCol).toLowerCase();
      if (!code || !email) return; // blank mentor email — not mapped yet, skip silently
      rows.push({ code, email });
    });

    if (rows.length === 0) {
      return NextResponse.json({
        assigned: 0,
        teamNotFound: [],
        mentorNotFound: [],
        capExceeded: [],
        message: "No rows had both a Project Code and a Mentor Email filled in — nothing to apply.",
      });
    }

    const admin = createAdminClient();

    const codes = Array.from(new Set(rows.map((r) => r.code)));
    const emails = Array.from(new Set(rows.map((r) => r.email)));

    const [{ data: teams }, { data: mentorStaff }] = await Promise.all([
      admin.from("teams").select("id, project_code").in("project_code", codes),
      admin.from("staff_profiles").select("id, email, full_name").eq("role", "mentor").in("email", emails),
    ]);

    const teamByCode = new Map((teams ?? []).map((t) => [t.project_code, t.id]));
    const mentorByEmail = new Map((mentorStaff ?? []).map((m) => [m.email.toLowerCase(), m]));

    let assigned = 0;
    const teamNotFound: string[] = [];
    const mentorNotFound: string[] = [];
    const capExceeded: string[] = [];

    for (const row of rows) {
      const teamId = teamByCode.get(row.code);
      if (!teamId) {
        teamNotFound.push(row.code);
        continue;
      }
      const mentor = mentorByEmail.get(row.email);
      if (!mentor) {
        mentorNotFound.push(`${row.code} (${row.email})`);
        continue;
      }

      // No-op guard: re-uploading the same completed mapping sheet (people
      // do this routinely, just to be sure it's in sync) would otherwise
      // delete+reinsert every row every time, which re-fires the
      // "you've been assigned" email to every mentor, every time, even
      // though nothing changed. Skip entirely when already assigned as-is.
      const { data: existing } = await admin
        .from("project_assignments")
        .select("staff_id")
        .eq("team_id", teamId)
        .eq("assignment_role", "mentor")
        .maybeSingle();
      if (existing?.staff_id === mentor.id) {
        assigned++;
        continue;
      }

      // Reassignment-safe: the capacity/role-sanity trigger on
      // project_assignments only fires on INSERT, and (team_id,
      // assignment_role) is unique, so an existing mentor row has to be
      // removed first rather than updated in place.
      await admin.from("project_assignments").delete().eq("team_id", teamId).eq("assignment_role", "mentor");

      const { error: insertErr } = await admin
        .from("project_assignments")
        .insert({ team_id: teamId, staff_id: mentor.id, assignment_role: "mentor" });

      if (insertErr) {
        capExceeded.push(`${row.code} → ${mentor.full_name} (${insertErr.message})`);
        continue;
      }
      assigned++;
    }

    await admin.from("audit_logs").insert({
      actor_id: user.id,
      actor_name: "Secretary",
      action: "mentor_mapping_import",
      target_type: "project_assignments",
      details: { assigned, team_not_found: teamNotFound, mentor_not_found: mentorNotFound, cap_exceeded: capExceeded },
    });

    return NextResponse.json({
      assigned,
      teamNotFound,
      mentorNotFound,
      capExceeded,
      message: `Assigned mentors for ${assigned} team${assigned === 1 ? "" : "s"}.`,
    });
  } catch (err) {
    console.error("Mentor mapping import failed:", err);
    return NextResponse.json(
      { error: "Import failed partway through. Check the assignment list below to see what already landed before re-uploading." },
      { status: 500 }
    );
  }
}
