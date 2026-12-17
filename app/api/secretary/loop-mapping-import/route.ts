import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

type SupabaseAdminClient = ReturnType<typeof createAdminClient>;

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
    if (typeof obj.hyperlink === "string") return obj.hyperlink.replace(/^mailto:/i, "").trim();
    return "";
  }
  return String(v).trim();
}

// Same password scheme as every other staff-import route: lastname_<first 4
// chars of email local-part>, lowercased.
function makePassword(lastName: string, email: string): string {
  const cleanLast = lastName.toLowerCase().replace(/[^a-z0-9]/g, "");
  const localPart = email.split("@")[0] ?? "";
  const cleanLocal = localPart.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 4);
  return `${cleanLast}_${cleanLocal}`;
}

type ParsedRow = {
  rowNumber: number;
  code: string;
  mentorFirst: string;
  mentorLast: string;
  mentorEmail: string;
  ambFirst: string;
  ambLast: string;
  ambEmail: string;
};

type StaffRecord = { id: string; email: string; full_name: string; role: string };
type EnsureResult = { id: string; fullName: string; created: boolean } | { error: string };

async function ensureStaff(
  admin: SupabaseAdminClient,
  staffByEmail: Map<string, StaffRecord>,
  email: string,
  firstName: string,
  lastName: string,
  role: "mentor" | "ambassador",
  roleLabel: string,
  accountsCreated: { email: string; role: string; password: string; fullName: string }[]
): Promise<EnsureResult> {
  if (!email) return { error: `No ${roleLabel} email given` };
  const existing = staffByEmail.get(email);
  if (existing) {
    if (existing.role !== role) {
      return { error: `${email} already exists as role "${existing.role}", not ${role}` };
    }
    return { id: existing.id, fullName: existing.full_name, created: false };
  }
  if (!firstName || !lastName) {
    return { error: `${email} has no account yet — ${roleLabel} First Name and Last Name are required to create one` };
  }

  const fullName = `${firstName} ${lastName}`;
  const password = makePassword(lastName, email);

  const { data: authData, error: authErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (authErr || !authData?.user) {
    return { error: `${email}: ${authErr?.message ?? "account creation failed"}` };
  }

  const { error: profileErr } = await admin.from("staff_profiles").insert({
    id: authData.user.id,
    full_name: fullName,
    email,
    role,
  });
  if (profileErr) {
    return { error: `${email}: account created but profile failed: ${profileErr.message}` };
  }

  await admin.from("notification_queue").insert({
    type: "staff_account_created",
    channel: "email",
    staff_id: authData.user.id,
    recipient_email: email,
    payload: { full_name: fullName, role_label: roleLabel, login_email: email, login_password: password },
    status: "pending",
  });

  staffByEmail.set(email, { id: authData.user.id, email, full_name: fullName, role });
  accountsCreated.push({ email, role, password, fullName });
  return { id: authData.user.id, fullName, created: true };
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
      return NextResponse.json({ error: "Only the Secretary can import the loop mapping" }, { status: 403 });
    }

    const formData = await request.formData().catch(() => null);
    const file = formData?.get("file");
    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "No file received. Attach the completed loop mapping .xlsx file." }, { status: 400 });
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: "File is too large — is this the right spreadsheet?" }, { status: 400 });
    }

    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(await file.arrayBuffer());
    } catch (err) {
      console.error("Loop mapping import: failed to parse workbook:", err);
      return NextResponse.json({ error: "Couldn't read this file as an Excel spreadsheet (.xlsx)." }, { status: 400 });
    }

    const sheet = workbook.worksheets.find((s) => {
      const headerRow = s.getRow(1);
      return findColumn(headerRow, "Project Code") && findColumn(headerRow, "Mentor Email") && findColumn(headerRow, "Ambassador Email");
    });
    if (!sheet) {
      return NextResponse.json(
        {
          error:
            'No sheet with "Project Code", "Mentor Email" and "Ambassador Email" columns was found. Upload the spreadsheet in the format downloaded from this portal.',
        },
        { status: 400 }
      );
    }

    const headerRow = sheet.getRow(1);
    const codeCol = findColumn(headerRow, "Project Code")!;
    const mentorFirstCol = findColumn(headerRow, "Mentor First Name");
    const mentorLastCol = findColumn(headerRow, "Mentor Last Name");
    const mentorEmailCol = findColumn(headerRow, "Mentor Email")!;
    const ambFirstCol = findColumn(headerRow, "Ambassador First Name");
    const ambLastCol = findColumn(headerRow, "Ambassador Last Name");
    const ambEmailCol = findColumn(headerRow, "Ambassador Email")!;

    const rows: ParsedRow[] = [];
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const code = cellText(row, codeCol).toUpperCase();
      const mentorEmail = cellText(row, mentorEmailCol).toLowerCase();
      const ambEmail = cellText(row, ambEmailCol).toLowerCase();
      if (!code && !mentorEmail && !ambEmail) return; // blank row
      if (!code) return; // no project code — nothing to map
      rows.push({
        rowNumber,
        code,
        mentorFirst: cellText(row, mentorFirstCol),
        mentorLast: cellText(row, mentorLastCol),
        mentorEmail,
        ambFirst: cellText(row, ambFirstCol),
        ambLast: cellText(row, ambLastCol),
        ambEmail,
      });
    });

    if (rows.length === 0) {
      return NextResponse.json({
        results: [],
        accountsCreated: [],
        message: "No rows had a Project Code filled in — nothing to apply.",
      });
    }

    const admin = createAdminClient();

    const codes = Array.from(new Set(rows.map((r) => r.code)));
    const { data: teams } = await admin.from("teams").select("id, project_code").in("project_code", codes);
    const teamByCode = new Map((teams ?? []).map((t) => [t.project_code, t.id]));

    const emails = Array.from(
      new Set(rows.flatMap((r) => [r.mentorEmail, r.ambEmail]).filter((e): e is string => !!e))
    );
    const { data: existingStaffRaw } = await admin
      .from("staff_profiles")
      .select("id, email, full_name, role")
      .in("email", emails);
    const staffByEmail = new Map<string, StaffRecord>(
      (existingStaffRaw ?? []).map((s) => [s.email.toLowerCase(), s as StaffRecord])
    );

    const accountsCreated: { email: string; role: string; password: string; fullName: string }[] = [];
    const results: { code: string; mentor: string; ambassador: string; status: "assigned" | "error"; detail: string }[] = [];

    for (const row of rows) {
      const teamId = teamByCode.get(row.code);
      if (!teamId) {
        results.push({ code: row.code, mentor: row.mentorEmail, ambassador: row.ambEmail, status: "error", detail: "Project code not found." });
        continue;
      }

      const mentorResult = await ensureStaff(
        admin,
        staffByEmail,
        row.mentorEmail,
        row.mentorFirst,
        row.mentorLast,
        "mentor",
        "Mentor",
        accountsCreated
      );
      const ambResult = await ensureStaff(
        admin,
        staffByEmail,
        row.ambEmail,
        row.ambFirst,
        row.ambLast,
        "ambassador",
        "Ambassador",
        accountsCreated
      );

      const prereqErrors: string[] = [];
      if ("error" in mentorResult) prereqErrors.push(`Mentor: ${mentorResult.error}`);
      if ("error" in ambResult) prereqErrors.push(`Ambassador: ${ambResult.error}`);
      if (prereqErrors.length > 0) {
        results.push({ code: row.code, mentor: row.mentorEmail, ambassador: row.ambEmail, status: "error", detail: prereqErrors.join(" / ") });
        continue;
      }
      const mentor = mentorResult as { id: string; fullName: string; created: boolean };
      const ambassador = ambResult as { id: string; fullName: string; created: boolean };

      // Reassignment-safe: the capacity/role-sanity trigger on
      // project_assignments only fires on INSERT, and (team_id,
      // assignment_role) is unique, so an existing row has to be removed
      // first rather than updated in place.
      await admin.from("project_assignments").delete().eq("team_id", teamId).eq("assignment_role", "mentor");
      const { error: mentorInsertErr } = await admin
        .from("project_assignments")
        .insert({ team_id: teamId, staff_id: mentor.id, assignment_role: "mentor" });

      await admin.from("project_assignments").delete().eq("team_id", teamId).eq("assignment_role", "ambassador");
      const { error: ambInsertErr } = await admin
        .from("project_assignments")
        .insert({ team_id: teamId, staff_id: ambassador.id, assignment_role: "ambassador" });

      const insertErrors: string[] = [];
      if (mentorInsertErr) insertErrors.push(`Mentor assignment: ${mentorInsertErr.message}`);
      if (ambInsertErr) insertErrors.push(`Ambassador assignment: ${ambInsertErr.message}`);

      results.push({
        code: row.code,
        mentor: mentor.fullName,
        ambassador: ambassador.fullName,
        status: insertErrors.length > 0 ? "error" : "assigned",
        detail: insertErrors.length > 0 ? insertErrors.join(" / ") : "Loop created.",
      });
    }

    await admin.from("audit_logs").insert({
      actor_id: user.id,
      actor_name: "Secretary",
      action: "loop_mapping_import",
      target_type: "project_assignments",
      details: {
        assigned: results.filter((r) => r.status === "assigned").length,
        errors: results.filter((r) => r.status === "error").length,
        accounts_created: accountsCreated.length,
      },
    });

    return NextResponse.json({
      results,
      accountsCreated,
      message: `Created ${results.filter((r) => r.status === "assigned").length} loop${
        results.filter((r) => r.status === "assigned").length === 1 ? "" : "s"
      } (mentor + ambassador), ${accountsCreated.length} new account${accountsCreated.length === 1 ? "" : "s"} created.`,
    });
  } catch (err) {
    console.error("Loop mapping import failed:", err);
    return NextResponse.json(
      { error: "Import failed partway through. Check Users & Access and the assignment list below to see what already landed before re-uploading." },
      { status: 500 }
    );
  }
}
