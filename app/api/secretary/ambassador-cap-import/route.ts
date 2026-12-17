import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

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

export async function POST(request: Request) {
  try {
    const authed = await createClient();
    const {
      data: { user },
    } = await authed.auth.getUser();
    if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    const { data: staff } = await authed.from("staff_profiles").select("role").eq("id", user.id).maybeSingle();
    if (!staff || staff.role !== "secretary") {
      return NextResponse.json({ error: "Only the Secretary can set project caps" }, { status: 403 });
    }

    const formData = await request.formData().catch(() => null);
    const file = formData?.get("file");
    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "No file received. Attach the .xlsx file." }, { status: 400 });
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: "File is too large — is this the right spreadsheet?" }, { status: 400 });
    }

    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(await file.arrayBuffer());
    } catch (err) {
      console.error("Ambassador cap import: failed to parse workbook:", err);
      return NextResponse.json({ error: "Couldn't read this file as an Excel spreadsheet (.xlsx)." }, { status: 400 });
    }

    const sheet = workbook.worksheets.find((s) => {
      const headerRow = s.getRow(1);
      return findColumn(headerRow, "Ambassador Email", "Email") && findColumn(headerRow, "Project Limit", "Cap", "Project Cap");
    });
    if (!sheet) {
      return NextResponse.json(
        { error: 'Expected columns "Ambassador Email" (or "Email") and "Project Limit" (or "Cap") — one or both weren\'t found.' },
        { status: 400 }
      );
    }

    const headerRow = sheet.getRow(1);
    const emailCol = findColumn(headerRow, "Ambassador Email", "Email")!;
    const limitCol = findColumn(headerRow, "Project Limit", "Cap", "Project Cap")!;

    const rows: { email: string; limit: number }[] = [];
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return;
      const email = cellText(row, emailCol).toLowerCase();
      const limitText = cellText(row, limitCol);
      if (!email || !limitText) return;
      const limit = Number(limitText);
      if (!Number.isFinite(limit) || limit < 0) return;
      rows.push({ email, limit });
    });

    if (rows.length === 0) {
      return NextResponse.json({ updated: 0, notFound: [], message: "No valid rows found — nothing to apply." });
    }

    const admin = createAdminClient();
    const emails = Array.from(new Set(rows.map((r) => r.email)));
    const { data: staffRows } = await admin.from("staff_profiles").select("id, email, role").in("email", emails);
    const staffByEmail = new Map((staffRows ?? []).map((s) => [s.email.toLowerCase(), s]));

    let updated = 0;
    const notFound: string[] = [];
    const errors: string[] = [];

    for (const row of rows) {
      const match = staffByEmail.get(row.email);
      if (!match) {
        notFound.push(row.email);
        continue;
      }
      const { error } = await admin.from("staff_profiles").update({ project_cap: row.limit }).eq("id", match.id);
      if (error) {
        errors.push(`${row.email}: ${error.message}`);
        continue;
      }
      updated++;
    }

    await admin.from("audit_logs").insert({
      actor_id: user.id,
      actor_name: "Secretary",
      action: "ambassador_cap_import",
      target_type: "staff_profiles",
      details: { updated, not_found: notFound.length, errors: errors.length },
    });

    return NextResponse.json({
      updated,
      notFound,
      errors,
      message: `Updated project cap for ${updated} staff member${updated === 1 ? "" : "s"}.`,
    });
  } catch (err) {
    console.error("Ambassador cap import failed:", err);
    return NextResponse.json({ error: "Import failed partway through. Try re-uploading." }, { status: 500 });
  }
}
